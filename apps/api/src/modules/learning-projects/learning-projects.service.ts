import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AiEnqueueStatus,
  AiJobStatus,
  AiJobType,
  CourseLevel,
  CourseOrigin,
  CourseStatus,
  CourseType,
  CourseVisibility,
  CostType,
  LessonContentStatus,
  LearningProjectStatus,
  Prisma,
} from '@prisma/client';
import { createHash } from 'crypto';
import { isUUID } from 'class-validator';
import {
  DEFAULT_LEARNING_PREFERENCES,
  LEARNING_DEPTHS,
  LEARNING_EXPLANATION_STYLES,
  LEARNING_GOAL_TYPES,
  LEARNING_LANGUAGES,
} from '@secondplanet/shared-types';
import {
  ProjectAccessPolicyService,
  ProjectPrincipal,
} from '../../common/project-access/project-access-policy.service';
import { PrismaService } from '../prisma/prisma.service';
import { ContentSafetyPolicyService } from '../../common/content-safety/content-safety-policy.service';
import { EnrollmentGrantsService } from '../../common/enrollment-grants/enrollment-grants.service';
import { recordPersonalLearningEvent } from '../../common/personal-learning-telemetry';
import { AiJobQueue } from '../ai-jobs/ai-job-queue';
import { AiBudgetService } from '../ai-budget/ai-budget.service';
import { AiBudgetExceededException } from '../ai-budget/ai-budget.types';
import {
  CreateLearningProjectDto,
  ListLearningProjectsDto,
  UpdateProjectActivityDto,
} from './learning-projects.dto';
import {
  EditableCoursePlan,
  EditableCoursePlanSchema,
  NormalizedLearningPreferences,
  ProjectCursor,
} from './learning-projects.schemas';

const PROJECT_LIST_SELECT = {
  id: true,
  userId: true,
  courseId: true,
  seedText: true,
  learningGoal: true,
  targetLevel: true,
  availableMinutes: true,
  preferences: true,
  planSnapshot: true,
  status: true,
  progressPercent: true,
  activeBlockId: true,
  activeBlockOffset: true,
  lastAccessedAt: true,
  planVersion: true,
  planApprovedAt: true,
  lastErrorCode: true,
  lastErrorMessage: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.LearningProjectSelect;

@Injectable()
export class LearningProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessPolicyService,
    private readonly jobQueue: AiJobQueue,
    private readonly budget: AiBudgetService,
    private readonly config: ConfigService,
    private readonly contentSafety: ContentSafetyPolicyService,
    private readonly enrollmentGrants: EnrollmentGrantsService,
  ) {}

  async create(
    userId: string,
    idempotencyKey: string | undefined,
    dto: CreateLearningProjectDto,
  ) {
    if (!idempotencyKey || !isUUID(idempotencyKey, '4')) {
      throw new BadRequestException('Idempotency-Key must be a UUID v4');
    }
    const preferences = this.normalizePreferences(dto);
    const question = dto.question.trim();
    await this.contentSafety.assertAllowed(question);
    const inputHash = this.hashInput({
      question,
      targetLevel: dto.targetLevel ?? null,
      availableMinutes: dto.availableMinutes ?? null,
      preferences,
    });
    const replay = await this.findCreateReplay(userId, idempotencyKey, inputHash);
    if (replay) return replay;
    const requestKey = `${userId}:course_plan:${idempotencyKey}`;

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const course = await tx.course.create({
          data: {
            title: `正在创建：${question.slice(0, 48)}`,
            description: question,
            learningPoints: '课程蓝图生成中',
            instructor: 'AI 学习导师',
            level: dto.targetLevel ?? CourseLevel.Beginner,
            duration: dto.availableMinutes ? `${dto.availableMinutes} 分钟` : '待生成',
            thumbnail: '',
            tags: 'AI自建课程',
            costType: CostType.free,
            price: 0,
            status: CourseStatus.draft,
            courseType: CourseType.own,
            origin: CourseOrigin.ai_personal,
            visibility: CourseVisibility.private,
            ownerUserId: userId,
          },
          select: { id: true },
        });

        const project = await tx.learningProject.create({
          data: {
            userId,
            courseId: course.id,
            createRequestKey: idempotencyKey,
            seedText: question,
            targetLevel: dto.targetLevel,
            availableMinutes: dto.availableMinutes,
            preferences: preferences as unknown as Prisma.InputJsonValue,
            status: LearningProjectStatus.planning,
            currentStep: '正在规划课程',
          },
          select: { id: true },
        });

        await tx.enrollment.create({
          data: {
            userId,
            courseId: course.id,
            source: 'direct',
          },
        });

        // P0-1: AI 自建课的报名同样记一条 direct 授权, 保持授权账本完整
        await this.enrollmentGrants.grant(tx, {
          userId,
          targetType: 'course',
          targetId: course.id,
          source: 'direct',
        });

        const job = await tx.aiGenerationJob.create({
          data: {
            userId,
            projectId: project.id,
            type: AiJobType.course_plan,
            status: AiJobStatus.queued,
            enqueueStatus: AiEnqueueStatus.pending,
            requestKey,
            executionNo: 1,
            inputHash,
            progress: 0,
            currentStep: '正在规划课程',
          },
          select: { id: true },
        });

        const byok = await tx.userAiProviderConfig.findFirst({
          where: { userId, isActive: true, verifiedAt: { not: null } },
          select: { id: true },
        });
        const reservation = await this.budget.reserveInTransaction(tx, {
          userId,
          projectId: project.id,
          jobId: job.id,
          requestKey,
          executionNo: 1,
          feature: 'course_plan',
          providerSource: byok ? 'byok' : 'platform',
          reservedTokens: this.numberConfig('AI_COURSE_PLAN_RESERVED_TOKENS', 12_000),
          reservedCost: byok ? 0 : this.numberConfig('AI_COURSE_PLAN_RESERVED_COST_USD', 0.12),
          expiresAt: new Date(
            Date.now() + this.numberConfig('AI_BUDGET_RESERVATION_TTL_MS', 86_400_000),
          ),
        });
        if (!reservation.allowed) {
          // Keep budget kill-switch changes committed while removing every
          // just-created aggregate through the Course cascade.
          await tx.course.delete({ where: { id: course.id } });
          return {
            budgetDenied: true as const,
            reason: reservation.reason,
            retryAfter: reservation.retryAfter,
          };
        }

        await recordPersonalLearningEvent(tx, {
          userId,
          eventType: 'personal_course_created',
          projectId: project.id,
          jobId: job.id,
        });

        return {
          budgetDenied: false as const,
          projectId: project.id,
          courseId: course.id,
          jobId: job.id,
          status: 'planning' as const,
        };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      if (created.budgetDenied) {
        throw new AiBudgetExceededException(created.reason, created.retryAfter);
      }
      const { budgetDenied: _budgetDenied, ...response } = created;
      return response;
    } catch (error) {
      if (!this.isUniqueConflict(error)) throw error;
      const concurrentReplay = await this.findCreateReplay(userId, idempotencyKey, inputHash);
      if (concurrentReplay) return concurrentReplay;
      throw error;
    }
  }

  private numberConfig(key: string, fallback: number): number {
    return Number(this.config.get<number>(key)) || fallback;
  }

  async listMine(userId: string, query: ListLearningProjectsDto) {
    const cursor = query.cursor ? this.decodeCursor(query.cursor) : null;
    const limit = query.limit ?? 20;
    const projects = await this.prisma.learningProject.findMany({
      where: {
        userId,
        status: query.archived
          ? LearningProjectStatus.archived
          : { not: LearningProjectStatus.archived },
        ...(cursor
          ? {
              OR: [
                { updatedAt: { lt: new Date(cursor.updatedAt) } },
                {
                  updatedAt: new Date(cursor.updatedAt),
                  id: { lt: cursor.id },
                },
              ],
            }
          : {}),
      },
      select: this.projectViewSelect(userId),
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });

    const hasMore = projects.length > limit;
    const page = hasMore ? projects.slice(0, limit) : projects;
    const last = page.at(-1);
    return {
      items: page.map((project) => this.toListItem(project)),
      nextCursor: hasMore && last
        ? this.encodeCursor({ updatedAt: last.updatedAt.toISOString(), id: last.id })
        : null,
    };
  }

  async getProject(id: string, principal: ProjectPrincipal) {
    const subject = await this.findProjectSubject(id);
    this.projectAccess.assertCanAccess(subject, principal);
    const project = await this.prisma.learningProject.findUnique({
      where: { id },
      select: this.projectViewSelect(subject.userId),
    });
    if (!project) throw new NotFoundException('Learning project not found');
    return this.toDetail(project);
  }

  async patchPlan(id: string, principal: ProjectPrincipal, input: unknown) {
    await this.prisma.$transaction(async (tx) => {
      const project = await tx.learningProject.findUnique({
        where: { id },
        select: {
          id: true,
          userId: true,
          courseId: true,
          status: true,
          planVersion: true,
          planApprovedAt: true,
        },
      });
      if (!project) throw new NotFoundException('Learning project not found');
      this.projectAccess.assertCanAccess(project, principal);
      const plan = this.parseEditablePlan(input);

      const updated = await tx.learningProject.updateMany({
        where: {
          id,
          status: LearningProjectStatus.plan_ready,
          planVersion: plan.planVersion,
          planApprovedAt: null,
        },
        data: {
          planSnapshot: this.planSnapshot(plan) as unknown as Prisma.InputJsonValue,
          preferences: plan.preferences as unknown as Prisma.InputJsonValue,
          targetLevel: plan.level,
          planVersion: { increment: 1 },
          lastErrorCode: null,
          lastErrorMessage: null,
        },
      });
      if (updated.count !== 1) {
        throw new ConflictException('Course plan version or state changed');
      }
      await tx.course.update({
        where: { id: project.courseId },
        data: this.courseMetadata(plan),
      });
    });
    return this.getProject(id, principal);
  }

  async approvePlan(id: string, principal: ProjectPrincipal, planVersion: number) {
    const result = await this.prisma.$transaction(async (tx) => {
      const project = await tx.learningProject.findUnique({
        where: { id },
        select: {
          id: true,
          userId: true,
          courseId: true,
          status: true,
          planVersion: true,
          planSnapshot: true,
          preferences: true,
          planApprovedAt: true,
          activeLessonId: true,
        },
      });
      if (!project) throw new NotFoundException('Learning project not found');
      this.projectAccess.assertCanAccess(project, principal);
      if (project.planVersion !== planVersion) {
        throw new ConflictException('Course plan version changed');
      }
      if (project.planApprovedAt) {
        return { budgetDenied: false as const, response: await this.approvedResponse(tx, project) };
      }
      if (project.status !== LearningProjectStatus.plan_ready) {
        throw new ConflictException('Course plan is not ready for approval');
      }

      const plan = this.parseStoredPlan(
        project.planSnapshot,
        project.preferences,
        project.planVersion,
      );
      const claimed = await tx.learningProject.updateMany({
        where: {
          id,
          status: LearningProjectStatus.plan_ready,
          planVersion,
          planApprovedAt: null,
        },
        data: {
          status: LearningProjectStatus.generating_first_lesson,
          planApprovedAt: new Date(),
          activeLessonId: null,
          currentStep: '正在生成第一课教材',
          progressPercent: 0,
        },
      });
      if (claimed.count !== 1) {
        throw new ConflictException('Course plan was already approved');
      }

      const existingProgress = await tx.progressRecord.count({
        where: { courseId: project.courseId },
      });
      if (existingProgress > 0) {
        throw new ConflictException('A course with learning progress cannot be rematerialized');
      }

      await tx.course.update({
        where: { id: project.courseId },
        data: this.courseMetadata(plan),
      });
      const firstLessonId = await this.materializePlan(tx, project.courseId, plan);
      await tx.lessonContent.update({
        where: { lessonId: firstLessonId },
        data: { status: LessonContentStatus.queued },
      });

      const requestKey = `${project.userId}:lesson_content:${project.id}:${firstLessonId}:v1`;
      const job = await tx.aiGenerationJob.create({
        data: {
          userId: project.userId,
          projectId: project.id,
          lessonId: firstLessonId,
          type: AiJobType.lesson_content,
          status: AiJobStatus.queued,
          enqueueStatus: AiEnqueueStatus.pending,
          requestKey,
          executionNo: 1,
          inputHash: this.hashInput({
            projectId: project.id,
            lessonId: firstLessonId,
            planVersion,
            plan: this.planSnapshot(plan),
          }),
          targetVersion: 1,
          progress: 0,
          currentStep: '正在生成第一课教材',
        },
        select: { id: true },
      });
      const byok = await tx.userAiProviderConfig.findFirst({
        where: { userId: project.userId, isActive: true, verifiedAt: { not: null } },
        select: { id: true },
      });
      const reservation = await this.budget.reserveInTransaction(tx, {
        userId: project.userId,
        projectId: project.id,
        jobId: job.id,
        requestKey,
        executionNo: 1,
        feature: 'lesson_content',
        providerSource: byok ? 'byok' : 'platform',
        reservedTokens: this.numberConfig('AI_LESSON_CONTENT_RESERVED_TOKENS', 16_000),
        reservedCost: byok
          ? 0
          : this.numberConfig('AI_LESSON_CONTENT_RESERVED_COST_USD', 0.16),
        expiresAt: new Date(
          Date.now() + this.numberConfig('AI_BUDGET_RESERVATION_TTL_MS', 86_400_000),
        ),
      });
      if (!reservation.allowed) {
        await tx.aiGenerationJob.delete({ where: { id: job.id } });
        await tx.chapter.deleteMany({ where: { courseId: project.courseId } });
        await tx.courseConcept.deleteMany({ where: { courseId: project.courseId } });
        await tx.learningProject.update({
          where: { id },
          data: {
            status: LearningProjectStatus.plan_ready,
            planApprovedAt: null,
            activeLessonId: null,
            currentStep: '等待你确认课程蓝图',
            progressPercent: 100,
          },
        });
        return { budgetDenied: true as const, reason: reservation.reason, retryAfter: reservation.retryAfter };
      }
      await tx.learningProject.update({
        where: { id },
        data: { activeLessonId: firstLessonId },
      });
      await recordPersonalLearningEvent(tx, {
        userId: project.userId,
        eventType: 'personal_course_plan_approved',
        lessonId: firstLessonId,
        projectId: project.id,
        jobId: job.id,
        planVersion,
      });
      await recordPersonalLearningEvent(tx, {
        userId: project.userId,
        eventType: 'personal_lesson_generation_started',
        lessonId: firstLessonId,
        projectId: project.id,
        jobId: job.id,
        planVersion,
      });

      return { budgetDenied: false as const, response: this.approveResponse(project.id, project.courseId, firstLessonId, job.id) };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (result.budgetDenied) throw new AiBudgetExceededException(result.reason, result.retryAfter);
    return result.response;
  }

  async getJob(projectId: string, jobId: string, principal: ProjectPrincipal) {
    const job = await this.prisma.aiGenerationJob.findFirst({
      where: { id: jobId, projectId },
      include: { project: { select: { id: true, userId: true } } },
    });
    if (!job) throw new NotFoundException('AI generation job not found');
    this.projectAccess.assertCanAccess(job.project, principal);

    if (job.status === AiJobStatus.queued || job.status === AiJobStatus.running) {
      return {
        id: job.id,
        type: job.type,
        status: job.status,
        progress: job.progress,
        currentStep: job.currentStep,
        retryable: false as const,
        errorCode: null,
      };
    }
    if (job.status === AiJobStatus.succeeded) {
      return {
        id: job.id,
        type: job.type,
        status: AiJobStatus.succeeded,
        resultRef: this.resultRef(job.resultRef, projectId),
      };
    }
    if (job.status === AiJobStatus.failed) {
      return {
        id: job.id,
        type: job.type,
        status: AiJobStatus.failed,
        errorCode: job.errorCode ?? 'AI_JOB_FAILED',
        errorMessage: job.errorMessage ?? 'AI generation failed',
        retryable: this.isJobRetryable(job.errorCode, job.manualRetries),
        manualRetries: job.manualRetries,
      };
    }
    return {
      id: job.id,
      type: job.type,
      status: AiJobStatus.cancelled,
    };
  }

  async retryJob(
    projectId: string,
    jobId: string,
    principal: ProjectPrincipal,
    contentionAttempt = 0,
  ): Promise<Awaited<ReturnType<LearningProjectsService['getJob']>>> {
    const original = await this.prisma.aiGenerationJob.findFirst({
      where: { id: jobId, projectId },
      include: { project: { select: { id: true, userId: true, status: true } } },
    });
    if (!original) throw new NotFoundException('AI generation job not found');
    this.projectAccess.assertCanAccess(original.project, principal);
    if (original.status !== AiJobStatus.failed || !this.isJobRetryable(original.errorCode, original.manualRetries)) {
      throw new ConflictException('AI generation job is not retryable');
    }
    if (original.project.status === LearningProjectStatus.archived) {
      throw new ConflictException('Archived learning projects are read-only');
    }
    const executionNo = original.executionNo + 1;
    const existing = await this.prisma.aiGenerationJob.findUnique({
      where: { requestKey_executionNo: { requestKey: original.requestKey, executionNo } },
    });
    if (existing) return this.getJob(projectId, existing.id, principal);

    const runRetryTransaction = () => this.prisma.$transaction(async (tx) => {
      const current = await tx.aiGenerationJob.findUnique({ where: { id: original.id } });
      if (!current || current.status !== AiJobStatus.failed || current.manualRetries !== original.manualRetries) {
        throw new ConflictException('AI generation job retry state changed');
      }
      const job = await tx.aiGenerationJob.create({
        data: {
          userId: original.userId,
          projectId,
          lessonId: original.lessonId,
          attemptId: original.attemptId,
          parentJobId: original.id,
          type: original.type,
          status: AiJobStatus.queued,
          enqueueStatus: AiEnqueueStatus.pending,
          requestKey: original.requestKey,
          executionNo,
          inputHash: original.inputHash,
          targetVersion: original.targetVersion,
          manualRetries: original.manualRetries + 1,
          currentStep: '正在重新尝试',
        },
      });
      const byok = await tx.userAiProviderConfig.findFirst({
        where: { userId: original.userId, isActive: true, verifiedAt: { not: null } },
        select: { id: true },
      });
      const allowance = this.jobAllowance(original.type);
      const reservation = await this.budget.reserveInTransaction(tx, {
        userId: original.userId,
        projectId,
        jobId: job.id,
        requestKey: original.requestKey,
        executionNo,
        feature: allowance.feature,
        providerSource: byok ? 'byok' : 'platform',
        reservedTokens: allowance.tokens,
        reservedCost: byok ? 0 : allowance.cost,
        expiresAt: new Date(Date.now() + this.numberConfig('AI_BUDGET_RESERVATION_TTL_MS', 86_400_000)),
      });
      if (!reservation.allowed) {
        await tx.aiGenerationJob.delete({ where: { id: job.id } });
        return { denied: true as const, reason: reservation.reason, retryAfter: reservation.retryAfter };
      }
      if (original.type === AiJobType.lesson_variant) {
        const relinked = await tx.lessonVariant.updateMany({
          where: { jobId: original.id, content: { equals: Prisma.DbNull } },
          data: { jobId: job.id },
        });
        if (relinked.count !== 1) {
          throw new ConflictException('Lesson variant retry target changed');
        }
      }
      if (original.type === AiJobType.course_plan) {
        await tx.learningProject.updateMany({
          where: { id: projectId, status: LearningProjectStatus.failed },
          data: { status: LearningProjectStatus.planning, currentStep: '正在重新规划课程', lastErrorCode: null, lastErrorMessage: null },
        });
      } else if (original.type === AiJobType.lesson_content && original.project.status === LearningProjectStatus.failed) {
        await tx.learningProject.updateMany({
          where: { id: projectId, status: LearningProjectStatus.failed },
          data: { status: LearningProjectStatus.generating_first_lesson, currentStep: '正在重新生成第一节', lastErrorCode: null, lastErrorMessage: null },
        });
      }
      return { denied: false as const, jobId: job.id };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    let created: Awaited<ReturnType<typeof runRetryTransaction>>;
    try {
      created = await runRetryTransaction();
    } catch (error) {
      const isContention = error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2002' || error.code === 'P2034');
      if (!isContention) throw error;
      const replay = await this.prisma.aiGenerationJob.findUnique({
        where: { requestKey_executionNo: { requestKey: original.requestKey, executionNo } },
      });
      if (replay) return this.getJob(projectId, replay.id, principal);
      if (contentionAttempt < 2) {
        return this.retryJob(projectId, jobId, principal, contentionAttempt + 1);
      }
      throw new ConflictException('AI generation job retry is busy; retry the request');
    }
    if (created.denied) throw new AiBudgetExceededException(created.reason, created.retryAfter);
    return this.getJob(projectId, created.jobId, principal);
  }

  async archive(id: string, principal: ProjectPrincipal): Promise<void> {
    const now = new Date();
    const removableJobIds = await this.prisma.$transaction(async (tx) => {
      const project = await tx.learningProject.findUnique({
        where: { id },
        select: { id: true, userId: true, status: true },
      });
      if (!project) throw new NotFoundException('Learning project not found');
      this.projectAccess.assertCanAccess(project, principal);
      if (project.status === LearningProjectStatus.completed) {
        throw new ConflictException('Completed projects cannot be archived');
      }
      if (project.status === LearningProjectStatus.archived) return [] as string[];

      await tx.learningProject.update({
        where: { id },
        data: {
          status: LearningProjectStatus.archived,
          archivedAt: now,
          currentStep: null,
        },
      });

      const removableJobs = await tx.aiGenerationJob.findMany({
        where: {
          projectId: id,
          OR: [
            { status: AiJobStatus.queued },
            { status: AiJobStatus.running, providerRequestStartedAt: null },
          ],
        },
        select: { id: true },
      });
      const cancelImmediately = {
        status: AiJobStatus.cancelled,
        enqueueStatus: AiEnqueueStatus.cancelled,
        cancelRequestedAt: now,
        finishedAt: now,
        enqueueLeaseOwner: null,
        enqueueLeaseExpiresAt: null,
        executionLeaseOwner: null,
        executionLeaseExpiresAt: null,
        heartbeatAt: null,
      } as const;
      await tx.aiGenerationJob.updateMany({
        where: {
          projectId: id,
          OR: [
            { status: AiJobStatus.queued },
            {
              status: AiJobStatus.running,
              providerRequestStartedAt: null,
            },
          ],
        },
        data: cancelImmediately,
      });
      await tx.aiGenerationJob.updateMany({
        where: {
          projectId: id,
          status: AiJobStatus.running,
          providerRequestStartedAt: { not: null },
        },
        data: {
          enqueueStatus: AiEnqueueStatus.cancelled,
          cancelRequestedAt: now,
          // Keep the execution running until the provider boundary checkpoints
          // and settles the real usage. The runner sees cancelRequestedAt,
          // discards the generated content, and then makes the job terminal.
        },
      });
      return removableJobs.map((job) => job.id);
    });
    await Promise.allSettled(removableJobIds.map((jobId) => this.jobQueue.remove(jobId)));
  }

  async restore(id: string, principal: ProjectPrincipal) {
    await this.prisma.$transaction(async (tx) => {
      const project = await tx.learningProject.findUnique({
        where: { id },
        select: {
          id: true,
          userId: true,
          status: true,
          planSnapshot: true,
          planApprovedAt: true,
          activeLessonId: true,
          progressPercent: true,
        },
      });
      if (!project) throw new NotFoundException('Learning project not found');
      this.projectAccess.assertCanAccess(project, principal);
      if (project.status !== LearningProjectStatus.archived) {
        throw new ConflictException('Learning project is not archived');
      }
      await tx.learningProject.update({
        where: { id },
        data: {
          status: this.restoreStatus(project),
          archivedAt: null,
          currentStep: null,
        },
      });
    });
    return this.getProject(id, principal);
  }

  async updateActivity(
    id: string,
    principal: ProjectPrincipal,
    dto: UpdateProjectActivityDto,
  ): Promise<void> {
    const project = await this.findProjectSubject(id);
    this.projectAccess.assertCanAccess(project, principal);
    if (project.status === LearningProjectStatus.archived) {
      throw new ConflictException('Archived projects cannot accept activity');
    }

    const lesson = await this.prisma.lesson.findFirst({
      where: {
        id: dto.lessonId,
        deletedAt: null,
        chapter: { courseId: project.courseId, deletedAt: null },
      },
      select: {
        id: true,
        content: { select: { blocks: true } },
      },
    });
    if (!lesson) throw new NotFoundException('Lesson not found');

    const blockExists = dto.blockId
      ? this.hasBlock(lesson.content?.blocks, dto.blockId)
      : false;
    const occurredAt = new Date(dto.occurredAt);
    await this.prisma.learningProject.updateMany({
      where: {
        id,
        OR: [
          { lastAccessedAt: null },
          { lastAccessedAt: { lt: occurredAt } },
        ],
      },
      data: {
        activeLessonId: lesson.id,
        activeBlockId: blockExists ? dto.blockId ?? null : null,
        activeBlockOffset: blockExists ? dto.blockOffset ?? null : null,
        lastAccessedAt: occurredAt,
      },
    });
  }

  private async findCreateReplay(userId: string, createRequestKey: string, expectedInputHash: string) {
    const project = await this.prisma.learningProject.findUnique({
      where: { userId_createRequestKey: { userId, createRequestKey } },
      select: {
        id: true,
        courseId: true,
        jobs: {
          where: { type: AiJobType.course_plan, executionNo: 1 },
          select: { id: true, inputHash: true },
          take: 1,
        },
      },
    });
    if (!project) return null;
    const job = project.jobs[0];
    if (!job) throw new ConflictException('Idempotent project is missing its initial job');
    if (job.inputHash !== expectedInputHash) {
      throw new ConflictException({
        code: 'IDEMPOTENCY_KEY_REUSED',
        message: 'Idempotency-Key was already used with a different request',
      });
    }
    return {
      projectId: project.id,
      courseId: project.courseId,
      jobId: job.id,
      status: 'planning' as const,
    };
  }

  private async approvedResponse(
    tx: Prisma.TransactionClient,
    project: {
      id: string;
      courseId: string;
      activeLessonId: string | null;
    },
  ) {
    if (!project.activeLessonId) {
      throw new ConflictException('Approved course is missing its first lesson');
    }
    const job = await tx.aiGenerationJob.findFirst({
      where: {
        projectId: project.id,
        lessonId: project.activeLessonId,
        type: AiJobType.lesson_content,
      },
      orderBy: [{ executionNo: 'desc' }, { createdAt: 'desc' }],
      select: { id: true },
    });
    if (!job) throw new ConflictException('Approved course is missing its lesson job');
    return this.approveResponse(
      project.id,
      project.courseId,
      project.activeLessonId,
      job.id,
    );
  }

  private approveResponse(
    projectId: string,
    courseId: string,
    firstLessonId: string,
    jobId: string,
  ) {
    return {
      projectId,
      courseId,
      firstLessonId,
      jobId,
      status: 'generating_first_lesson' as const,
      continueHref: `/ai-courses/${projectId}/learn/${firstLessonId}`,
    };
  }

  private async materializePlan(
    tx: Prisma.TransactionClient,
    courseId: string,
    plan: EditableCoursePlan,
  ) {
    await tx.courseConcept.deleteMany({ where: { courseId } });
    await tx.chapter.deleteMany({ where: { courseId } });

    const conceptIds = new Map<string, string>();
    for (const [orderIndex, concept] of plan.concepts.entries()) {
      const created = await tx.courseConcept.create({
        data: { courseId, ...concept, orderIndex },
        select: { id: true },
      });
      conceptIds.set(concept.key, created.id);
    }

    let firstVisibleLessonId: string | null = null;
    for (const [chapterIndex, chapter] of plan.chapters.entries()) {
      const createdChapter = await tx.chapter.create({
        data: {
          courseId,
          title: chapter.title,
          description: chapter.objective,
          orderIndex: chapterIndex,
        },
        select: { id: true },
      });
      for (const [lessonIndex, lesson] of chapter.lessons.entries()) {
        const createdLesson = await tx.lesson.create({
          data: {
            chapterId: createdChapter.id,
            title: lesson.title,
            description: lesson.objective,
            orderIndex: lessonIndex,
            estimatedMinutes: lesson.estimatedMinutes,
            isHidden: lesson.isHidden,
          },
          select: { id: true },
        });
        await tx.lessonContent.create({
          data: {
            lessonId: createdLesson.id,
            status: LessonContentStatus.empty,
            schemaVersion: 1,
            version: 1,
          },
        });
        await tx.lessonConcept.createMany({
          data: lesson.conceptKeys.map((conceptKey, orderIndex) => ({
            lessonId: createdLesson.id,
            conceptId: conceptIds.get(conceptKey) as string,
            orderIndex,
          })),
        });
        if (!lesson.isHidden && !firstVisibleLessonId) {
          firstVisibleLessonId = createdLesson.id;
        }
      }
    }
    if (!firstVisibleLessonId) {
      throw new BadRequestException('At least one lesson must be visible');
    }
    return firstVisibleLessonId;
  }

  private async findProjectSubject(id: string) {
    const project = await this.prisma.learningProject.findUnique({
      where: { id },
      select: {
        id: true,
        userId: true,
        courseId: true,
        status: true,
        planSnapshot: true,
        planApprovedAt: true,
        activeLessonId: true,
        progressPercent: true,
      },
    });
    if (!project) throw new NotFoundException('Learning project not found');
    return project;
  }

  private projectViewSelect(userId?: string) {
    return {
      ...PROJECT_LIST_SELECT,
      activeLesson: { select: { id: true, title: true } },
      course: {
        select: {
          id: true,
          title: true,
          description: true,
          learningPoints: true,
          instructor: true,
          level: true,
          duration: true,
          thumbnail: true,
          tags: true,
          costType: true,
          price: true,
          status: true,
          courseType: true,
          externalUrl: true,
          sourceVideoUrl: true,
          sourcePlatform: true,
          ownerUserId: true,
          origin: true,
          visibility: true,
          createdAt: true,
          updatedAt: true,
          chapters: {
            where: { deletedAt: null },
            orderBy: { orderIndex: 'asc' as const },
            include: {
              lessons: {
                where: { deletedAt: null },
                orderBy: { orderIndex: 'asc' as const },
                include: {
                  progress: userId
                    ? {
                        where: { userId, status: 'completed' as const },
                        select: { id: true },
                      }
                    : false,
                },
              },
            },
          },
          concepts: {
            orderBy: { orderIndex: 'asc' as const },
            include: {
              masteryStates: userId
                ? { where: { userId }, select: { stage: true } }
                : false,
            },
          },
        },
      },
      jobs: {
        orderBy: { createdAt: 'desc' as const },
        take: 1,
        select: { id: true, type: true, status: true },
      },
    } satisfies Prisma.LearningProjectSelect;
  }

  private toListItem(project: ProjectView) {
    const visibleLessons = project.course.chapters.flatMap((chapter) =>
      chapter.lessons.filter((lesson) => !lesson.isHidden),
    );
    const completedLessons = visibleLessons.filter(
      (lesson) => lesson.progress.length > 0,
    ).length;
    const mastered = project.course.concepts.filter(
      (concept) => concept.masteryStates[0]?.stage === 'mastered',
    ).length;
    return {
      id: project.id,
      course: {
        id: project.course.id,
        title: project.course.title,
        description: project.course.description,
        level: project.course.level,
      },
      seedText: project.seedText,
      status: project.status,
      errorStage: this.errorStage(project.status, project.jobs[0]?.type),
      activeLesson: project.activeLesson,
      completedLessons,
      totalLessons: visibleLessons.length,
      masteryLabel: project.course.concepts.length
        ? `${mastered}/${project.course.concepts.length} 个概念已掌握`
        : null,
      continueHref: this.continueHref(project.id, project.activeLesson?.id),
      lastAccessedAt: project.lastAccessedAt?.toISOString() ?? null,
      updatedAt: project.updatedAt.toISOString(),
    };
  }

  private toDetail(project: ProjectView) {
    const listItem = this.toListItem(project);
    const preferences = this.normalizeStoredPreferences(project.preferences);
    const plan = this.planView(project.planSnapshot, project.planVersion, preferences);
    return {
      ...listItem,
      courseId: project.courseId,
      learningGoal: project.learningGoal,
      targetLevel: project.targetLevel,
      availableMinutes: project.availableMinutes,
      preferences,
      plan,
      chapters: project.course.chapters.map((chapter) => ({
        ...chapter,
        lessons: chapter.lessons.map(({ progress: _progress, ...lesson }) => lesson),
      })),
      activeBlockId: project.activeBlockId,
      activeBlockOffset: project.activeBlockOffset,
      currentJobId: project.jobs[0]?.id ?? null,
      lastErrorCode: project.lastErrorCode,
      lastErrorMessage: project.lastErrorMessage,
    };
  }

  private parseEditablePlan(input: unknown): EditableCoursePlan {
    const parsed = EditableCoursePlanSchema.safeParse(input);
    if (!parsed.success) {
      const details = parsed.error.issues
        .slice(0, 5)
        .map((issue) => `${issue.path.join('.') || 'plan'}: ${issue.message}`)
        .join('; ');
      throw new BadRequestException(`Invalid editable course plan: ${details}`);
    }
    return parsed.data;
  }

  private parseStoredPlan(
    snapshot: Prisma.JsonValue | null,
    preferences: Prisma.JsonValue | null,
    planVersion: number,
  ): EditableCoursePlan {
    const record = this.jsonRecord(snapshot);
    if (!record) throw new ConflictException('Course plan snapshot is missing');
    const parsed = EditableCoursePlanSchema.safeParse({
      ...record,
      planVersion,
      preferences: record.preferences ?? preferences,
    });
    if (!parsed.success) {
      throw new ConflictException('Stored course plan is invalid');
    }
    return parsed.data;
  }

  private planSnapshot(plan: EditableCoursePlan) {
    return {
      title: plan.title,
      description: plan.description,
      learningOutcome: plan.learningOutcome,
      level: plan.level,
      estimatedMinutes: plan.estimatedMinutes,
      prerequisites: plan.prerequisites,
      concepts: plan.concepts,
      chapters: plan.chapters,
      preferences: plan.preferences,
    };
  }

  private courseMetadata(plan: EditableCoursePlan) {
    const prerequisites = plan.prerequisites.length
      ? `\n前置要求：${plan.prerequisites.join('；')}`
      : '';
    return {
      title: plan.title,
      description: plan.description,
      learningPoints: `${plan.learningOutcome}${prerequisites}`,
      level: plan.level,
      duration: `${plan.estimatedMinutes} 分钟`,
      tags: plan.concepts.map((concept) => concept.title).join(','),
    };
  }

  /**
   * 入参 preferences → 归一化。缺省值来自 @secondplanet/shared-types 的
   * DEFAULT_LEARNING_PREFERENCES (唯一事实源), 本文件不再硬编码第三份。
   */
  private normalizePreferences(dto: CreateLearningProjectDto): NormalizedLearningPreferences {
    return {
      explanationStyle: dto.preferences?.explanationStyle ?? DEFAULT_LEARNING_PREFERENCES.explanationStyle,
      depth: dto.preferences?.depth ?? DEFAULT_LEARNING_PREFERENCES.depth,
      goalType: dto.goalType ?? dto.preferences?.goalType ?? DEFAULT_LEARNING_PREFERENCES.goalType,
      language: dto.preferences?.language ?? DEFAULT_LEARNING_PREFERENCES.language,
      includeMath: dto.preferences?.includeMath ?? DEFAULT_LEARNING_PREFERENCES.includeMath,
      includeCode: dto.preferences?.includeCode ?? DEFAULT_LEARNING_PREFERENCES.includeCode,
    };
  }

  /**
   * 库里已存的 preferences JSON → 归一化。枚举取值同样来自 shared-types,
   * 非法值回落到缺省值 (与写入路径一致)。
   */
  private normalizeStoredPreferences(value: Prisma.JsonValue | null): NormalizedLearningPreferences {
    const record = this.jsonRecord(value);
    return {
      explanationStyle: this.oneOf(record?.explanationStyle, LEARNING_EXPLANATION_STYLES)
        ?? DEFAULT_LEARNING_PREFERENCES.explanationStyle,
      depth: this.oneOf(record?.depth, LEARNING_DEPTHS)
        ?? DEFAULT_LEARNING_PREFERENCES.depth,
      goalType: this.oneOf(record?.goalType, LEARNING_GOAL_TYPES)
        ?? DEFAULT_LEARNING_PREFERENCES.goalType,
      language: this.oneOf(record?.language, LEARNING_LANGUAGES)
        ?? DEFAULT_LEARNING_PREFERENCES.language,
      includeMath: typeof record?.includeMath === 'boolean'
        ? record.includeMath
        : DEFAULT_LEARNING_PREFERENCES.includeMath,
      includeCode: typeof record?.includeCode === 'boolean'
        ? record.includeCode
        : DEFAULT_LEARNING_PREFERENCES.includeCode,
    };
  }

  private planView(
    snapshot: Prisma.JsonValue | null,
    planVersion: number,
    preferences: NormalizedLearningPreferences,
  ) {
    const record = this.jsonRecord(snapshot);
    return record ? { ...record, planVersion, preferences } : null;
  }

  private resultRef(value: Prisma.JsonValue | null, projectId: string) {
    return { ...(this.jsonRecord(value) ?? {}), projectId };
  }

  private restoreStatus(project: {
    planSnapshot: Prisma.JsonValue | null;
    planApprovedAt: Date | null;
    activeLessonId: string | null;
    progressPercent: number;
  }): LearningProjectStatus {
    if (!project.planSnapshot) return LearningProjectStatus.planning;
    if (!project.planApprovedAt) return LearningProjectStatus.plan_ready;
    if (project.activeLessonId && project.progressPercent > 0) {
      return LearningProjectStatus.learning;
    }
    return LearningProjectStatus.ready;
  }

  private errorStage(status: LearningProjectStatus, type?: AiJobType) {
    if (status !== LearningProjectStatus.failed) return null;
    return type === AiJobType.course_plan ? 'plan' as const : 'first_lesson' as const;
  }

  private continueHref(projectId: string, lessonId?: string) {
    return lessonId
      ? `/ai-courses/${projectId}/learn/${lessonId}`
      : `/ai-courses/${projectId}/plan`;
  }

  private jobAllowance(type: AiJobType): {
    feature: 'course_plan' | 'lesson_content' | 'lesson_variant' | 'assessment_generate' | 'assessment_grade';
    tokens: number;
    cost: number;
  } {
    switch (type) {
      case AiJobType.course_plan:
        return { feature: 'course_plan', tokens: 12_000, cost: 0.12 };
      case AiJobType.lesson_content:
        return { feature: 'lesson_content', tokens: 16_000, cost: 0.16 };
      case AiJobType.lesson_variant:
        return { feature: 'lesson_variant', tokens: 6_000, cost: 0.06 };
      case AiJobType.assessment_generate:
        return { feature: 'assessment_generate', tokens: 8_000, cost: 0.08 };
      case AiJobType.assessment_grade:
        return { feature: 'assessment_grade', tokens: 8_000, cost: 0.08 };
    }
  }

  private isJobRetryable(errorCode: string | null, manualRetries: number) {
    return manualRetries < 2 && ![
      'BUDGET_EXCEEDED',
      'PROCESSOR_NOT_CONFIGURED',
      'PROJECT_ARCHIVED',
      'INVALID_INPUT',
    ].includes(errorCode ?? '');
  }

  private hasBlock(blocks: Prisma.JsonValue | null | undefined, blockId: string) {
    return Array.isArray(blocks) && blocks.some((block) => {
      const record = this.jsonRecord(block);
      return record?.id === blockId;
    });
  }

  private jsonRecord(value: Prisma.JsonValue | undefined): Record<string, Prisma.JsonValue> | null {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? value as Record<string, Prisma.JsonValue>
      : null;
  }

  private oneOf<const T extends string>(value: unknown, options: readonly T[]): T | undefined {
    return typeof value === 'string' && options.includes(value as T)
      ? value as T
      : undefined;
  }

  private hashInput(value: object) {
    return createHash('sha256').update(JSON.stringify(value)).digest('hex');
  }

  private isUniqueConflict(error: unknown) {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
  }

  private encodeCursor(cursor: ProjectCursor) {
    return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
  }

  private decodeCursor(encoded: string): ProjectCursor {
    try {
      const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<ProjectCursor>;
      if (
        typeof parsed.id !== 'string' ||
        typeof parsed.updatedAt !== 'string' ||
        Number.isNaN(Date.parse(parsed.updatedAt))
      ) {
        throw new Error('invalid cursor');
      }
      return { id: parsed.id, updatedAt: parsed.updatedAt };
    } catch {
      throw new BadRequestException('Invalid project cursor');
    }
  }
}

type ProjectView = Prisma.LearningProjectGetPayload<{
  select: ReturnType<LearningProjectsService['projectViewSelect']>;
}>;

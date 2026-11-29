import { Injectable, Logger, NotFoundException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BadgesService } from '../badges/badges.service';
import { PointsService } from '../points/points.service';
import { CreatePracticeProjectDto, UpdatePracticeProjectDto, CompletePracticeDto } from './practices.dto';
import { CourseOrigin, UserRole } from '@prisma/client';
import { CourseAccessPolicyService } from '../../common/course-access/course-access-policy.service';

/**
 * 完成一个实践项目发放的积分 —— 与「完成课时」同一档。
 *
 * 结算链路复用课时完成的同一套实现(progress.service.ts:completeLesson):
 *   - PointsService.award(...) 写积分 ledger;
 *   - BadgesService.checkAndAward(userId) 复用同一套徽章判定引擎。
 * 本模块只负责"发多少分"这一个数字, 改动时必须与
 * apps/api/src/modules/progress/progress.service.ts 的 10 分保持一致。
 */
export const PRACTICE_COMPLETION_POINTS = 10;

/** 本次完成新解锁的徽章 —— 字段与课时完成接口完全一致 */
export interface NewlyUnlockedBadge {
  badgeId: string;
  name: string;
  pointsAwarded: number;
}

/**
 * 完成实践接口的返回体 = 原 practiceCompletion + 两个结算字段。
 *
 * pointsAwarded / newlyUnlockedBadges 与课时完成接口
 * (POST /progress/lessons/:id/complete)字段名完全一致, 前端
 * progressCelebration.ts 一套代码吃两个接口。
 */
export type CompletePracticeResponse = Prisma.PracticeCompletionGetPayload<{
  include: { project: true };
}> & {
  pointsAwarded: number;
  newlyUnlockedBadges: NewlyUnlockedBadge[];
};

@Injectable()
export class PracticesService {
  private readonly logger = new Logger(PracticesService.name);

  constructor(
    private prisma: PrismaService,
    private readonly badgesService: BadgesService,
    private readonly pointsService: PointsService,
    private readonly courseAccess: CourseAccessPolicyService,
  ) {}

  // 获取课程的所有实践项目
  async getProjectsByCourseId(courseId: string) {
    const course = await this.findCourse(courseId);
    this.courseAccess.assertCanView(course);
    const projects = await this.prisma.practiceProject.findMany({
      where: { courseId, isActive: true },
      orderBy: { orderIndex: 'asc' },
      // P1-7 防御: max 100, 防 DoS
      take: 100,
    });
    return projects.map((project) => ({ ...project, projectUrl: '' }));
  }

  async getAccessibleProjectsByCourseId(userId: string, courseId: string, role?: UserRole) {
    await this.assertCourseAccess(userId, courseId, role);
    return this.prisma.practiceProject.findMany({
      where: { courseId, isActive: true },
      orderBy: { orderIndex: 'asc' },
      take: 100,
    });
  }

  async getAdminProjectsByCourseId(courseId: string) {
    return this.prisma.practiceProject.findMany({
      where: { courseId },
      orderBy: { orderIndex: 'asc' },
      take: 100,
    });
  }

  // 获取单个实践项目详情
  async getProjectById(id: string) {
    const project = await this.prisma.practiceProject.findUnique({
      where: { id },
      include: {
        course: {
          select: {
            id: true,
            title: true,
            thumbnail: true,
            status: true,
            visibility: true,
            origin: true,
            ownerUserId: true,
            costType: true,
          },
        },
      },
    });

    if (!project || !project.isActive) {
      throw new NotFoundException('Practice project not found');
    }
    this.courseAccess.assertCanView(project.course);

    return { ...project, projectUrl: '' };
  }

  // 创建实践项目（管理员）
  async createProject(dto: CreatePracticeProjectDto) {
    // 验证课程是否存在
    const course = await this.prisma.course.findUnique({
      where: { id: dto.courseId },
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    return this.prisma.practiceProject.create({
      data: {
        ...dto,
        orderIndex: dto.orderIndex ?? 0,
        isActive: dto.isActive ?? true,
      },
    });
  }

  // 更新实践项目（管理员）
  async updateProject(id: string, dto: UpdatePracticeProjectDto) {
    const project = await this.prisma.practiceProject.findUnique({
      where: { id },
    });

    if (!project) {
      throw new NotFoundException('Practice project not found');
    }

    return this.prisma.practiceProject.update({
      where: { id },
      data: dto,
    });
  }

  // 删除实践项目（管理员）
  async deleteProject(id: string) {
    const project = await this.prisma.practiceProject.findUnique({
      where: { id },
    });

    if (!project) {
      throw new NotFoundException('Practice project not found');
    }

    await this.prisma.practiceProject.delete({
      where: { id },
    });

    return { message: 'Practice project deleted successfully' };
  }

  // 获取用户的实践进度
  async getUserProgress(userId: string, courseId?: string, role?: UserRole) {
    const where: any = { userId };

    if (courseId) {
      await this.assertCourseAccess(userId, courseId, role);
      where.project = { courseId };
    }

    return this.prisma.practiceCompletion.findMany({
      where,
      include: {
        project: {
          select: {
            id: true,
            title: true,
            courseId: true,
            difficulty: true,
            estimatedTime: true,
            projectType: true,
          },
        },
      },
      orderBy: { startedAt: 'desc' },
      take: 200,
    });
  }

  // 开始实践项目
  async startProject(userId: string, projectId: string, role?: UserRole) {
    // 验证项目是否存在
    const project = await this.prisma.practiceProject.findUnique({
      where: { id: projectId },
    });

    if (!project) {
      throw new NotFoundException('Practice project not found');
    }

    if (!project.isActive) {
      throw new ForbiddenException('This practice project is not active');
    }
    await this.assertCourseAccess(userId, project.courseId, role);

    // 检查是否已经开始
    const existing = await this.prisma.practiceCompletion.findUnique({
      where: {
        userId_projectId: {
          userId,
          projectId,
        },
      },
    });

    if (existing) {
      return existing; // 返回已有记录
    }

    // 创建新的完成记录
    return this.prisma.practiceCompletion.create({
      data: {
        userId,
        projectId,
        status: 'in_progress',
      },
      include: {
        project: true,
      },
    });
  }

  /**
   * 完成实践项目
   *
   * P1-5(契约补齐): 返回体与「完成课时」接口(progress.service.ts:completeLesson)
   * 对齐 —— 多带 pointsAwarded / newlyUnlockedBadges 两个字段, 学员完成实践时
   * 才能看到积分/徽章反馈(前端 progressCelebration.ts 已在消费这两个字段)。
   *
   * 结算顺序与课时完成一致: 先落库 → 再发积分 → 再查徽章。
   * (徽章判定依赖 practiceCompletion.status='completed', 落库必须在前。)
   */
  async completeProject(
    userId: string,
    projectId: string,
    dto: CompletePracticeDto,
    role?: UserRole,
  ): Promise<CompletePracticeResponse> {
    const { course, project } = await this.assertProjectAccess(userId, projectId, role);

    // 事务内「查重 + 落库」: 与课时完成同一形状, 避免并发重复提交产生状态竞争。
    const { wasAlreadyCompleted, updated } = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.practiceCompletion.findUnique({
        where: {
          userId_projectId: {
            userId,
            projectId,
          },
        },
      });

      if (!existing) {
        throw new NotFoundException('Practice completion not found. Please start the project first.');
      }

      const wasAlreadyCompleted = existing.status === 'completed';

      const updated = await tx.practiceCompletion.update({
        where: {
          userId_projectId: {
            userId,
            projectId,
          },
        },
        data: {
          status: 'completed',
          completedAt: new Date(),
          submissionUrl: dto.submissionUrl,
          notes: dto.notes,
        },
        include: {
          project: true,
        },
      });

      return { wasAlreadyCompleted, updated };
    });

    // 积分结算: 只有「首次完成」才发分 —— 重复完成同一实践不重复发积分。
    // (ledger 侧 (userId, 'practice', projectId) 唯一约束是第二道保险。)
    const isRewardEligible = course.origin !== CourseOrigin.ai_personal;
    let pointsAwarded = 0;
    if (isRewardEligible && !wasAlreadyCompleted) {
      const pointsTx = await this.awardPracticePoints(userId, projectId, project.title);
      if (pointsTx) pointsAwarded = PRACTICE_COMPLETION_POINTS;
    }

    // 徽章解锁(发分成功后)—— 与课时完成同一顺序
    let newlyUnlockedBadges: NewlyUnlockedBadge[] = [];
    if (pointsAwarded > 0) {
      newlyUnlockedBadges = await this.checkAndAwardBadges(userId, projectId);
    }

    return { ...updated, pointsAwarded, newlyUnlockedBadges };
  }

  /**
   * 发「完成实践项目」积分。
   *
   * 幂等由 PointsService 的 ledger 唯一约束(userId, refType, refId)兜底:
   * 同一个 (userId, 'practice', projectId) 只会有一条积分流水。
   * 并发重复提交时后到的那个会撞唯一约束(P2002)—— 视作"已经发过", 不算失败。
   */
  private async awardPracticePoints(userId: string, projectId: string, projectTitle: string) {
    try {
      return await this.pointsService.award(
        userId,
        PRACTICE_COMPLETION_POINTS,
        `完成实践项目「${projectTitle}」`,
        'practice',
        projectId,
      );
    } catch (error: unknown) {
      // 并发重复完成: ledger 已有这条流水, 视作"已发过"
      if ((error as { code?: string } | null)?.code === 'P2002') return null;
      // 不能静默吞异常(P1-3)—— 成果已经落库, 这里只记日志, 不让学员的提交白费
      this.logger.error(
        `points award failed after practice completion (user=${userId} project=${projectId})`,
        error instanceof Error ? error.stack : String(error),
      );
      return null;
    }
  }

  /** 徽章检查 —— 复用 BadgesService 的同一套判定引擎(与课时完成一致) */
  private async checkAndAwardBadges(
    userId: string,
    projectId: string,
  ): Promise<NewlyUnlockedBadge[]> {
    try {
      return await this.badgesService.checkAndAward(userId);
    } catch (error: unknown) {
      // 同上: 不静默吞异常, 但不让一次徽章检查失败毁掉整个完成流程
      this.logger.error(
        `badge/point award failed after practice completion (user=${userId} project=${projectId})`,
        error instanceof Error ? error.stack : String(error),
      );
      return [];
    }
  }

  // 跳过实践项目
  async skipProject(userId: string, projectId: string, role?: UserRole) {
    await this.assertProjectAccess(userId, projectId, role);
    const completion = await this.prisma.practiceCompletion.findUnique({
      where: {
        userId_projectId: {
          userId,
          projectId,
        },
      },
    });

    if (!completion) {
      throw new NotFoundException('Practice completion not found');
    }

    return this.prisma.practiceCompletion.update({
      where: {
        userId_projectId: {
          userId,
          projectId,
        },
      },
      data: {
        status: 'skipped',
      },
    });
  }

  private async assertProjectAccess(userId: string, projectId: string, role?: UserRole) {
    const project = await this.prisma.practiceProject.findUnique({
      where: { id: projectId },
      select: { courseId: true, isActive: true, title: true },
    });
    if (!project) throw new NotFoundException('Practice project not found');
    if (!project.isActive) throw new ForbiddenException('This practice project is not active');
    const course = await this.assertCourseAccess(userId, project.courseId, role);
    return { course, project };
  }

  private async assertCourseAccess(userId: string, courseId: string, role?: UserRole) {
    const course = await this.findCourse(courseId);
    await this.courseAccess.assertCanLearn(course, { userId, role });
    return course;
  }

  private async findCourse(courseId: string) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: {
        id: true,
        status: true,
        visibility: true,
        origin: true,
        ownerUserId: true,
        costType: true,
      },
    });
    if (!course) throw new NotFoundException('Course not found');
    return course;
  }
}

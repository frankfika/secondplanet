import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Logger,
  Optional,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { Prisma, RegistrationMode, ReviewStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import { NotificationService } from '../notification/notification.service';
import { UploadsService } from '../uploads/uploads.service';
import { PointsService } from '../points/points.service';
import { UPLOAD_SCOPES } from '../uploads/uploads.config';
import {
  CreateHackathonDto,
  UpdateHackathonDto,
  CreateTeamDto,
  CreateSubmissionDto,
  UpdateSubmissionDto,
  CreateAnnouncementDto,
  JudgeSubmissionDto,
  HackathonFormFieldDto,
  UploadedFileMetaDto,
  ListRegistrationsDto,
  ReviewRegistrationDto,
  CreateHackathonInvitationDto,
} from './hackathons.dto';
import { HackathonStatus, SubmissionStatus, UserRole } from '@prisma/client';
import { CertificatesService } from '../certificates/certificates.service';

@Injectable()
export class HackathonsService {
  private readonly logger = new Logger(HackathonsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly notifications: NotificationService,
    private readonly uploads: UploadsService,
    private readonly certificatesService: CertificatesService,
    @Optional() private readonly points?: PointsService,
  ) {}

  private baseSelect = {
    id: true,
    title: true,
    tagline: true,
    description: true,
    bannerUrl: true,
    portraitBannerUrl: true,
    status: true,
    startDate: true,
    endDate: true,
    registerDeadline: true,
    submissionDeadline: true,
    minTeamSize: true,
    maxTeamSize: true,
    location: true,
    rules: true,
    submissionRequirements: true,
    prizes: true,
    registrationUrl: true,
    registrationLabel: true,
    registrationMode: true,
    registrationFields: true,
    allowInvitations: true,
    inviteRewardEnabled: true,
    inviteRewardPoints: true,
    inviteRewardText: true,
    inviteRewardMaxCount: true,
    organizerId: true,
    createdAt: true,
    updatedAt: true,
  };

  private organizerSelect = {
    id: true,
    name: true,
    avatarUrl: true,
  };

  private userSelect = {
    id: true,
    name: true,
    avatarUrl: true,
  };

  private validateSchedule(input: {
    startDate: string | Date;
    endDate: string | Date;
    registerDeadline?: string | Date | null;
    submissionDeadline?: string | Date | null;
    minTeamSize: number;
    maxTeamSize: number;
  }) {
    const start = new Date(input.startDate);
    const end = new Date(input.endDate);
    if (start >= end) {
      throw new BadRequestException('结束时间必须晚于开始时间');
    }
    if (input.minTeamSize > input.maxTeamSize) {
      throw new BadRequestException('最小团队人数不能大于最大团队人数');
    }
    if (input.registerDeadline) {
      const deadline = new Date(input.registerDeadline);
      if (deadline > start) {
        throw new BadRequestException('报名截止时间不能晚于活动开始时间');
      }
    }
    if (input.submissionDeadline) {
      const deadline = new Date(input.submissionDeadline);
      if (deadline < start || deadline > end) {
        throw new BadRequestException('作品提交截止时间必须位于活动开始与结束时间之间');
      }
    }
  }

  /**
   * Keep public status consistent with the event dates even when an organizer
   * has not manually advanced an event. Legacy judging states map to finished.
   */
  private effectiveStatus(hackathon: {
    status: HackathonStatus;
    startDate: Date;
    endDate: Date;
  }, now = new Date()): HackathonStatus {
    if (
      hackathon.status === HackathonStatus.cancelled ||
      hackathon.status === HackathonStatus.finished
    ) {
      return hackathon.status;
    }
    if (hackathon.status === HackathonStatus.judging) {
      return HackathonStatus.finished;
    }

    if (now < hackathon.startDate) return HackathonStatus.upcoming;
    if (now <= hackathon.endDate) return HackathonStatus.active;
    return HackathonStatus.finished;
  }

  async findAll(params: {
    status?: HackathonStatus;
    search?: string;
    userId?: string;
  }) {
    const where: any = {};
    if (params.search) {
      where.OR = [
        { title: { contains: params.search } },
        { description: { contains: params.search } },
        { location: { contains: params.search } },
      ];
    }

    const hackathons = await this.prisma.hackathon.findMany({
      where,
      select: {
        ...this.baseSelect,
        organizer: { select: this.organizerSelect },
        _count: {
          select: {
            registrations: { where: { status: 'registered' } },
            teams: true,
          },
        },
        registrations: params.userId
          ? {
              where: { userId: params.userId },
              take: 1,
            }
          : undefined,
      },
      orderBy: { startDate: 'desc' },
      // P1-7 防御: 默认 50, max 100, 防 DoS (admin 后台 list 拉全表 OOM)
      take: 100,
    });

    const now = new Date();
    return hackathons
      .map((h) => ({
        ...h,
        status: this.effectiveStatus(h, now),
        myRegistration: h.registrations?.[0] ?? null,
        registrations: undefined,
      }))
      .filter((h) => !params.status || h.status === params.status);
  }

  async findOne(id: string, userId?: string) {
    const hackathon = await this.prisma.hackathon.findUnique({
      where: { id },
      select: {
        ...this.baseSelect,
        organizer: { select: this.organizerSelect },
        judges: true,
        _count: {
          select: {
            registrations: { where: { status: 'registered' } },
            teams: true,
            submissions: { where: { deletedAt: null } },
          },
        },
      },
    });

    if (!hackathon) throw new NotFoundException('Hackathon not found');

    let myRegistration = null;
    if (userId) {
      myRegistration = await this.prisma.hackathonRegistration.findUnique({
        where: { hackathonId_userId: { hackathonId: id, userId } },
      });
    }

    return {
      ...hackathon,
      status: this.effectiveStatus(hackathon),
      myRegistration,
    };
  }

  async create(dto: CreateHackathonDto, organizerId: string) {
    this.validateFormFields(dto.registrationFields);
    this.validateSchedule({
      ...dto,
      minTeamSize: dto.minTeamSize ?? 1,
      maxTeamSize: dto.maxTeamSize ?? 5,
    });
    const hackathon = await this.prisma.hackathon.create({
      data: {
        ...dto,
        tagline: dto.tagline?.trim() || null,
        portraitBannerUrl: dto.portraitBannerUrl?.trim() || null,
        registrationFields: dto.registrationFields as unknown as Prisma.InputJsonValue,
        organizerId,
        minTeamSize: dto.minTeamSize ?? 1,
        maxTeamSize: dto.maxTeamSize ?? 5,
        status: dto.status ?? HackathonStatus.upcoming,
      },
      select: {
        ...this.baseSelect,
        organizer: { select: this.organizerSelect },
      },
    });

    await this.auditLog.log({
      userId: organizerId,
      action: 'HACKATHON_CREATE',
      entity: 'hackathon',
      entityId: hackathon.id,
      details: { title: hackathon.title },
    });

    return hackathon;
  }

  async update(id: string, dto: UpdateHackathonDto) {
    this.validateFormFields(dto.registrationFields);
    const current = await this.ensureExists(id);
    this.validateSchedule({
      startDate: dto.startDate ?? current.startDate,
      endDate: dto.endDate ?? current.endDate,
      registerDeadline: dto.registerDeadline ?? current.registerDeadline,
      submissionDeadline: dto.submissionDeadline ?? current.submissionDeadline,
      minTeamSize: dto.minTeamSize ?? current.minTeamSize,
      maxTeamSize: dto.maxTeamSize ?? current.maxTeamSize,
    });
    const hackathon = await this.prisma.hackathon.update({
      where: { id },
      data: {
        ...dto,
        ...(dto.tagline !== undefined ? { tagline: dto.tagline?.trim() || null } : {}),
        ...(dto.portraitBannerUrl !== undefined
          ? { portraitBannerUrl: dto.portraitBannerUrl?.trim() || null }
          : {}),
        registrationFields: dto.registrationFields as unknown as Prisma.InputJsonValue,
      },
      select: {
        ...this.baseSelect,
        organizer: { select: this.organizerSelect },
      },
    });

    // P1-2: 活动被取消 / 重新开放报名时, 旧的审核结论必须作废,
    // 否则重新开放后会直接沿用取消前的 approved, 跳过审核与名额分配。
    const statusChanged = dto.status !== undefined && dto.status !== current.status;
    if (statusChanged && (dto.status === HackathonStatus.cancelled || current.status === HackathonStatus.cancelled)) {
      await this.prisma.hackathonRegistration.updateMany({
        where: { hackathonId: id, deletedAt: null },
        data: {
          reviewStatus: ReviewStatus.pending,
          reviewNote: null,
          reviewedAt: null,
          reviewedById: null,
        },
      });
    }

    await this.auditLog.log({
      action: 'HACKATHON_UPDATE',
      entity: 'hackathon',
      entityId: hackathon.id,
      details: { title: hackathon.title },
    });

    return hackathon;
  }

  async delete(id: string) {
    await this.ensureExists(id);
    // 报名记录是活动的数据保全凭证: 即使用户已取消报名(status=cancelled), 记录仍留在库里,
    // 带着当时的 answers 与 formSnapshot。外键 onDelete: Cascade 会把报名行连同这些快照
    // 一起级联清空, 所以只要存在任何报名记录(不论状态)就拒绝删除 ——
    // 宁可让活动删不掉, 也不丢报名数据。需要下架请走取消活动(status=cancelled)。
    const [registrations, teams, submissions] = await Promise.all([
      this.prisma.hackathonRegistration.count({ where: { hackathonId: id } }),
      this.prisma.team.count({ where: { hackathonId: id } }),
      this.prisma.submission.count({ where: { hackathonId: id } }),
    ]);
    if (registrations + teams + submissions > 0) {
      const blockers: string[] = [];
      if (registrations > 0) blockers.push(`${registrations} 条报名记录(含已取消)`);
      if (teams > 0) blockers.push(`${teams} 个队伍`);
      if (submissions > 0) blockers.push(`${submissions} 个作品`);
      throw new BadRequestException(
        `已有${blockers.join('、')}的黑客松不能删除; 如需下架请改为取消活动(cancelled)`,
      );
    }
    await this.prisma.hackathon.delete({ where: { id } });

    await this.auditLog.log({
      action: 'HACKATHON_DELETE',
      entity: 'hackathon',
      entityId: id,
    });

    return { message: 'Hackathon deleted' };
  }

  async register(
    userId: string,
    hackathonId: string,
    answers: Record<string, unknown> = {},
    inviteToken?: string,
  ) {
    const hackathon = await this.ensureExists(hackathonId);

    if (hackathon.registrationMode === RegistrationMode.external) {
      throw new ForbiddenException('该黑客松使用外部报名');
    }
    if (hackathon.status === HackathonStatus.cancelled) {
      throw new ForbiddenException('该黑客松已取消');
    }
    // 评审中/已结束不再接受报名 —— 只拦 cancelled 会让评审中的活动继续进人。
    // 前端 ParticipantHub 另有入口守卫, 这里是最终防线(直接调 API 也能拦住)。
    if (hackathon.status === HackathonStatus.judging) {
      throw new ForbiddenException('该黑客松正在评审中，报名已关闭');
    }
    if (hackathon.status === HackathonStatus.finished) {
      throw new ForbiddenException('该黑客松已结束，报名已关闭');
    }

    if (
      hackathon.registerDeadline &&
      new Date(hackathon.registerDeadline) < new Date()
    ) {
      throw new ForbiddenException('报名已截止');
    }

    const fields = (hackathon.registrationFields ?? []) as unknown as HackathonFormFieldDto[];
    this.validateAnswers(fields, answers, { hackathonId, userId });
    const snapshot = fields as unknown as Prisma.InputJsonValue;
    const existing = await this.prisma.hackathonRegistration.findUnique({
      where: { hackathonId_userId: { hackathonId, userId } },
    });

    // 内容比较对键序和 uploadedBy 盖章不敏感; 未变重试直接返回, 不触碰对象存储。
    // P1-2: "取消后原样重报"也必须重置审核状态 —— 否则取消前已经 approved 的
    // 报名会直接沿用旧审核结论, 白嫖候补名额。
    const changed =
      !existing ||
      existing.status === 'cancelled' ||
      this.stableStringify(existing.answers ?? {}) !== this.stableStringify(answers) ||
      this.stableStringify(existing.formSnapshot ?? []) !== this.stableStringify(fields);

    // 幂等: 内容未变直接返回, 避免并发双击/重试覆盖管理员的审核结果,
    // 也不因对象存储故障阻断纯幂等重试。
    if (existing && existing.status !== 'cancelled' && !changed) {
      await this.acceptMatchingInvitations(userId, hackathonId, hackathon.title, inviteToken);
      return existing;
    }

    await this.verifyAnswerFiles(fields, answers, hackathonId, userId);

    // 内容变化才重置审核状态; 仅取消后重报(内容未变)也重置(P1-2),
    // 任何情况下都不会跳过审核直接 approved。
    const data = {
      status: 'registered' as const,
      answers: answers as Prisma.InputJsonValue,
      formSnapshot: snapshot,
      ...(changed
        ? { reviewStatus: ReviewStatus.pending, reviewNote: null, reviewedAt: null, reviewedById: null }
        : {}),
      deletedAt: null,
    };
    let registration;
    if (existing) {
      registration = await this.prisma.hackathonRegistration.update({
        where: { hackathonId_userId: { hackathonId, userId } },
        data,
      });
    } else {
      try {
        registration = await this.prisma.hackathonRegistration.create({
          data: { hackathonId, userId, ...data },
        });
      } catch (error) {
        // 并发首次报名撞唯一键: 返回已存在记录而不是 500。
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          const raced = await this.prisma.hackathonRegistration.findUnique({
            where: { hackathonId_userId: { hackathonId, userId } },
          });
          if (raced) {
            await this.acceptMatchingInvitations(userId, hackathonId, hackathon.title, inviteToken);
            return raced;
          }
        }
        throw error;
      }
    }

    await this.acceptMatchingInvitations(userId, hackathonId, hackathon.title, inviteToken);
    return registration;
  }

  async cancelRegistration(userId: string, hackathonId: string) {
    await this.ensureExists(hackathonId);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.hackathonRegistration.findUnique({
        where: { hackathonId_userId: { hackathonId, userId } },
      });

      if (!existing || existing.status === 'cancelled') {
        throw new BadRequestException('尚未报名该黑客松');
      }

      const membership = await tx.teamMember.findFirst({
        where: { userId, team: { hackathonId } },
        include: {
          team: {
            include: {
              members: { orderBy: { id: 'asc' } },
            },
          },
        },
      });

      if (membership) {
        const lockedSubmission = await tx.submission.findFirst({
          where: {
            hackathonId,
            teamId: membership.teamId,
            deletedAt: null,
            status: {
              in: [
                SubmissionStatus.submitted,
                SubmissionStatus.under_review,
                SubmissionStatus.winner,
              ],
            },
          },
          select: { id: true, status: true },
        });
        if (lockedSubmission) {
          throw new BadRequestException('所在队伍已提交作品，无法取消报名');
        }

        const members =
          membership.team?.members ??
          (await tx.teamMember.findMany({
            where: { teamId: membership.teamId },
            orderBy: { id: 'asc' },
          }));
        const remainingMembers = members.filter((member) => member.userId !== userId);

        if (remainingMembers.length === 0) {
          await tx.team.delete({ where: { id: membership.teamId } });
        } else {
          await tx.teamMember.delete({ where: { id: membership.id } });
          if (membership.role === 'captain' || membership.team?.captainId === userId) {
            const nextCaptain = remainingMembers[0];
            await tx.teamMember.update({
              where: { id: nextCaptain.id },
              data: { role: 'captain' },
            });
            await tx.team.update({
              where: { id: membership.teamId },
              data: { captainId: nextCaptain.userId },
            });
          }
        }
      }

      return tx.hackathonRegistration.update({
        where: { hackathonId_userId: { hackathonId, userId } },
        data: { status: 'cancelled' },
      });
    });
  }

  async getMyRegistration(userId: string, hackathonId: string) {
    await this.ensureExists(hackathonId);
    return this.prisma.hackathonRegistration.findUnique({
      where: { hackathonId_userId: { hackathonId, userId } },
    });
  }

  async listRegistrations(hackathonId: string, query: ListRegistrationsDto) {
    await this.ensureExists(hackathonId);
    const page = query.page ?? 1;
    const limit = Math.min(100, query.limit ?? 20);

    // answers JSON 搜索:Prisma 的 string_contains 不带 path 时在 MySQL 上
    // 静默匹配不到任何行(生产实测:搜报名昵称/赛道值 total=0),而字段 id 由
    // 各活动的表单配置动态决定、无法枚举 path —— 改用 JSON 文本 LIKE 先取
    // 候选 id,再并入统一查询。通配符 %/_ 转义,避免关键词注入成通配符。
    let answersMatchedIds: string[] | null = null;
    if (query.search) {
      const escaped = query.search.replace(/[\\%_]/g, (m) => `\\${m}`);
      const rows = await this.prisma.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM hackathon_registrations
         WHERE hackathon_id = ? AND deleted_at IS NULL
           AND CAST(answers AS CHAR) LIKE ? ESCAPE '\\\\'`,
        hackathonId,
        `%${escaped}%`,
      );
      answersMatchedIds = rows.map((row) => row.id);
    }

    const where: Prisma.HackathonRegistrationWhereInput = {
      hackathonId,
      deletedAt: null,
      reviewStatus: query.status,
      ...(query.search
        ? {
            OR: [
              { user: { name: { contains: query.search } } },
              { user: { email: { contains: query.search } } },
              // 报名昵称等自定义答案存在 answers JSON 里, 一并搜索(Round5 B12: 搜「QA验收学员」miss)
              { id: { in: answersMatchedIds ?? [] } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.hackathonRegistration.findMany({
        where,
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { registeredAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.hackathonRegistration.count({ where }),
    ]);
    return { items, total, page, limit };
  }

  /**
   * 报名统计概览 —— 后台「报名审核」面板用。
   *
   * 为什么需要单独端点: listRegistrations 是分页接口(默认 limit=20), 前端拿到的
   * items.length 只是「当前页条数」。报名超过 20 人时, 后台标题显示的数字会停在
   * 20, 与前台「N 人已报名」对不上, 管理员会误判报名数据丢失。
   *
   * 口径说明(与前台保持一致):
   * - active  = status='registered', 前台 hackathon._count.registrations 用的是同一个条件
   * - cancelled = 用户主动取消报名的记录, 仍留在库里(带 answers / formSnapshot)
   * - total = active + cancelled
   */
  async getRegistrationSummary(hackathonId: string) {
    await this.ensureExists(hackathonId);
    const [total, active, cancelled, pending, approved, waitlisted, rejected] = await Promise.all([
      this.prisma.hackathonRegistration.count({ where: { hackathonId } }),
      this.prisma.hackathonRegistration.count({ where: { hackathonId, status: 'registered' } }),
      this.prisma.hackathonRegistration.count({ where: { hackathonId, status: 'cancelled' } }),
      this.prisma.hackathonRegistration.count({ where: { hackathonId, reviewStatus: 'pending' } }),
      this.prisma.hackathonRegistration.count({ where: { hackathonId, reviewStatus: 'approved' } }),
      this.prisma.hackathonRegistration.count({ where: { hackathonId, reviewStatus: 'waitlisted' } }),
      this.prisma.hackathonRegistration.count({ where: { hackathonId, reviewStatus: 'rejected' } }),
    ]);
    return { total, active, cancelled, pending, approved, waitlisted, rejected };
  }

  async reviewRegistration(
    hackathonId: string,
    registrationId: string,
    dto: ReviewRegistrationDto,
    reviewerId: string,
  ) {
    const existing = await this.prisma.hackathonRegistration.findFirst({
      where: { id: registrationId, hackathonId },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
    if (!existing) throw new NotFoundException('Registration not found');

    // 状态机保护: 已通过/已拒绝是终态, 不允许静默覆盖(防止误点「拒绝」拉掉已通过学员); 需显式 force
    if (!dto.force && existing.reviewStatus !== dto.reviewStatus) {
      if (existing.reviewStatus === 'approved' || existing.reviewStatus === 'rejected') {
        throw new ConflictException(
          `该报名当前为「${existing.reviewStatus === 'approved' ? '已通过' : '已拒绝'}」, 如需变更请使用强制改态并二次确认`,
        );
      }
    }

    const registration = await this.prisma.hackathonRegistration.update({
      where: { id: registrationId },
      data: {
        reviewStatus: dto.reviewStatus,
        // 显式清空: undefined 会被 Prisma 跳过, 旧备注会挂在新结论上展示给学员。
        reviewNote: dto.reviewNote ?? null,
        reviewedAt: new Date(),
        reviewedById: reviewerId,
      },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
    await this.auditLog.log({
      userId: reviewerId,
      action: 'HACKATHON_REGISTRATION_REVIEW',
      entity: 'hackathon_registration',
      entityId: registrationId,
      details: { hackathonId, reviewStatus: dto.reviewStatus },
    });

    try {
      const hackathon = await this.prisma.hackathon.findUnique({
        where: { id: hackathonId },
        select: { title: true },
      });
      await this.notifications.create({
        userId: registration.userId,
        type: 'hackathon',
        title: `黑客松报名审核：${dto.reviewStatus}`,
        body: `${hackathon?.title ?? '黑客松'}${dto.reviewNote ? `：${dto.reviewNote}` : ''}`,
        linkUrl: `/hackathons/${hackathonId}`,
      });
    } catch (error) {
      this.logger.error(
        `报名审核通知发送失败: ${registrationId}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
    return registration;
  }

  async getAnnouncements(hackathonId: string) {
    await this.ensureExists(hackathonId);
    return this.prisma.announcement.findMany({
      where: { hackathonId },
      orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async createAnnouncement(
    hackathonId: string,
    dto: CreateAnnouncementDto,
    userId: string,
  ) {
    await this.ensureExists(hackathonId);
    const announcement = await this.prisma.announcement.create({
      data: {
        hackathonId,
        title: dto.title,
        content: dto.content,
        isPinned: dto.isPinned ?? false,
      },
    });

    await this.auditLog.log({
      userId,
      action: 'HACKATHON_ANNOUNCEMENT_CREATE',
      entity: 'announcement',
      entityId: announcement.id,
      details: { hackathonId, title: announcement.title },
    });

    return announcement;
  }

  /**
   * 队伍列表。
   *
   * P2-03: 该端点匿名可达, 此前会把成员真实姓名 / 头像(userSelect)整包下发,
   * 构成参赛者 PII 泄露。现在按请求者身份收窄:
   *   - 匿名: 只返回最小必要字段(队伍 id / 名称 / 人数), 成员姓名与头像不下发;
   *   - 已登录: 保持原有结构(成员明细 + userSelect)。
   *
   * 兼容性: 匿名分支仍返回 captainId: null 与 members: [], 让前端
   * `team.captainId === user?.id` 在两端都 undefined 时不会误判成"我的队伍"。
   */
  async getTeams(hackathonId: string, requesterUserId?: string) {
    await this.ensureExists(hackathonId);

    if (!requesterUserId) {
      // 匿名: 连成员明细都不查(只取计数), 从源头避免 PII 被读出。
      // 非 PII 字段(id / hackathonId / 名称 / 口号 / 创建时间)照常返回,
      // 与登录分支保持同一套结构 —— 否则返回体对不上已发布的 Team 类型。
      const teams = await this.prisma.team.findMany({
        where: { hackathonId },
        select: {
          id: true,
          hackathonId: true,
          name: true,
          slogan: true,
          createdAt: true,
          _count: { select: { members: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
      return teams.map((team) => ({
        id: team.id,
        hackathonId: team.hackathonId,
        name: team.name,
        slogan: team.slogan,
        createdAt: team.createdAt,
        memberCount: team._count.members,
        captainId: null,
        members: [],
      }));
    }

    const teams = await this.prisma.team.findMany({
      where: { hackathonId },
      select: {
        id: true,
        hackathonId: true,
        name: true,
        slogan: true,
        captainId: true,
        createdAt: true,
        members: {
          select: {
            id: true,
            teamId: true,
            userId: true,
            role: true,
            user: { select: this.userSelect },
          },
        },
        _count: { select: { submissions: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return teams.map((team) => ({
      ...team,
      memberCount: team.members.length,
    }));
  }

  async createTeam(
    userId: string,
    hackathonId: string,
    dto: CreateTeamDto,
  ) {
    await this.ensureExists(hackathonId);
    await this.ensureApproved(userId, hackathonId);

    // 名查 + 成员检查放进同一事务, 避免并发创建同名队伍 / 同一用户同时当两组队长。
    // Serializable: findFirst→create 之间存在幻读窗口, 隔离级别兜底防超员/重名。
    return this.prisma.$transaction(
      async (tx) => {
      const existingTeam = await tx.team.findFirst({
        where: { hackathonId, name: dto.name },
      });
      if (existingTeam) {
        throw new BadRequestException('该黑客松下已存在同名队伍');
      }

      const existingMembership = await tx.teamMember.findFirst({
        where: { userId, team: { hackathonId } },
      });
      if (existingMembership) {
        throw new BadRequestException('你已经加入了一个队伍');
      }

      const team = await tx.team.create({
        data: {
          hackathonId,
          name: dto.name,
          slogan: dto.slogan,
          captainId: userId,
        },
      });
      await tx.teamMember.create({
        data: { teamId: team.id, userId, role: 'captain' },
      });
      return tx.team.findUnique({
        where: { id: team.id },
        include: {
          members: { include: { user: { select: this.userSelect } } },
        },
      });
    },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async joinTeam(userId: string, hackathonId: string, teamId: string) {
    const hackathon = await this.ensureExists(hackathonId);
    await this.ensureApproved(userId, hackathonId);

    // Serializable: 事务内成员资格/容量重查与写入之间存在竞态窗口,
    // 靠隔离级别兜底防并发超员。
    return this.prisma.$transaction(
      async (tx) => {
      const team = await tx.team.findUnique({
        where: { id: teamId },
        include: { members: true, hackathon: { select: { maxTeamSize: true } } },
      });
      if (!team || team.hackathonId !== hackathonId) {
        throw new NotFoundException('Team not found');
      }

      // 事务内重查成员资格与容量, 防止同一用户并发加入两支队伍 / 超员
      const existingMembership = await tx.teamMember.findFirst({
        where: { userId, team: { hackathonId } },
      });
      if (existingMembership) {
        throw new BadRequestException('你已经加入了一个队伍');
      }
      if (team.members.length >= (team.hackathon?.maxTeamSize ?? hackathon.maxTeamSize)) {
        throw new ForbiddenException('队伍已满');
      }

      return tx.teamMember.create({
        data: { teamId, userId, role: 'member' },
        include: { user: { select: this.userSelect }, team: true },
      });
    },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async leaveTeam(userId: string, hackathonId: string, teamId: string) {
    await this.ensureExists(hackathonId);

    const membership = await this.prisma.teamMember.findFirst({
      where: { userId, teamId, team: { hackathonId } },
      include: { team: true },
    });

    if (!membership) {
      throw new BadRequestException('你不是该队伍成员');
    }

    if (membership.role === 'captain') {
      // 队长退出则解散队伍
      await this.prisma.team.delete({ where: { id: teamId } });
      return { message: 'Team disbanded' };
    }

    await this.prisma.teamMember.delete({ where: { id: membership.id } });
    return { message: 'Left team' };
  }

  async getMySubmissions(userId: string, hackathonId: string) {
    await this.ensureExists(hackathonId);
    const rows = await this.prisma.submission.findMany({
      where: {
        hackathonId,
        deletedAt: null,
        OR: [{ userId }, { team: { members: { some: { userId } } } }],
      },
      include: {
        team: { select: { id: true, name: true } },
        user: { select: this.userSelect },
        scoredBy: { select: this.userSelect },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((s) => this.serializeSubmissionScore(s));
  }

  private assertParticipantSubmissionStatus(status?: SubmissionStatus) {
    if (
      status !== undefined &&
      status !== SubmissionStatus.draft &&
      status !== SubmissionStatus.submitted
    ) {
      throw new ForbiddenException('选手仅可将作品设为草稿或提交状态');
    }
  }

  async createSubmission(
    userId: string,
    hackathonId: string,
    dto: CreateSubmissionDto,
  ) {
    await this.ensureSubmissionOpen(hackathonId);
    await this.ensureApproved(userId, hackathonId);
    this.assertParticipantSubmissionStatus(dto.status);

    let teamId: string | undefined = dto.teamId;
    if (teamId) {
      const membership = await this.prisma.teamMember.findFirst({
        where: { userId, teamId, team: { hackathonId } },
      });
      if (!membership) {
        throw new ForbiddenException('你不是该队伍成员');
      }
    }

    const isSubmitted = dto.status === SubmissionStatus.submitted;
    if (isSubmitted) this.validateSubmissionPayload(dto);
    const verifiedAttachments = await this.verifyAttachments(dto.attachments, hackathonId, userId);

    const created = await this.prisma.submission.create({
      data: {
        hackathonId,
        userId: teamId ? undefined : userId,
        teamId,
        title: dto.title,
        description: dto.description,
        demoUrl: dto.demoUrl,
        repoUrl: dto.repoUrl,
        videoUrl: dto.videoUrl,
        attachments: (verifiedAttachments ?? []) as unknown as Prisma.InputJsonValue,
        status: dto.status ?? SubmissionStatus.draft,
        submittedAt: isSubmitted ? new Date() : undefined,
      },
      include: {
        team: { select: { id: true, name: true } },
        user: { select: this.userSelect },
      },
    });
    return this.serializeSubmissionScore(created);
  }

  async updateSubmission(
    userId: string,
    hackathonId: string,
    submissionId: string,
    dto: UpdateSubmissionDto,
  ) {
    await this.ensureSubmissionOpen(hackathonId);
    await this.ensureApproved(userId, hackathonId);
    this.assertParticipantSubmissionStatus(dto.status);

    const submission = await this.prisma.submission.findFirst({
      where: {
        id: submissionId,
        hackathonId,
        deletedAt: null,
        OR: [{ userId }, { team: { members: { some: { userId } } } }],
      },
    });

    if (!submission) {
      throw new NotFoundException('Submission not found');
    }

    if (
      submission.status !== SubmissionStatus.draft &&
      submission.status !== SubmissionStatus.submitted
    ) {
      throw new ForbiddenException('作品已进入评审或已有结果，无法修改');
    }

    const isNowSubmitted = (dto.status ?? submission.status) === SubmissionStatus.submitted;
    const wasSubmitted = submission.status === SubmissionStatus.submitted;
    const merged = {
      title: dto.title ?? submission.title,
      description: dto.description ?? submission.description,
      demoUrl: dto.demoUrl ?? submission.demoUrl,
      repoUrl: dto.repoUrl ?? submission.repoUrl,
      videoUrl: dto.videoUrl ?? submission.videoUrl,
      attachments: dto.attachments ?? (submission.attachments as unknown as UploadedFileMetaDto[] | null) ?? [],
      status: dto.status ?? submission.status,
    };
    if (isNowSubmitted) this.validateSubmissionPayload(merged);
    if (dto.attachments) {
      const verified = await this.verifyAttachments(dto.attachments, hackathonId, userId);
      merged.attachments = verified ?? [];
    }

    const updated = await this.prisma.submission.update({
      where: { id: submissionId },
      data: {
        ...merged,
        attachments: merged.attachments as unknown as Prisma.InputJsonValue,
        submittedAt: isNowSubmitted && !wasSubmitted ? new Date() : submission.submittedAt,
      },
      include: {
        team: { select: { id: true, name: true } },
        user: { select: this.userSelect },
      },
    });
    return this.serializeSubmissionScore(updated);
  }

  async getAllSubmissions(hackathonId: string) {
    await this.ensureExists(hackathonId);
    const rows = await this.prisma.submission.findMany({
      where: { hackathonId, deletedAt: null },
      include: {
        team: { select: { id: true, name: true } },
        user: { select: this.userSelect },
        scoredBy: { select: this.userSelect },
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    });
    return rows.map((s) => this.serializeSubmissionScore(s));
  }

  /**
   * 评审作品(P1-3): 只有该活动的评委 / admin 可以评审。
   * 评审结果为 winner 时按产品规则签发「黑客松证书」(带名次)。
   */
  async judgeSubmission(
    hackathonId: string,
    submissionId: string,
    dto: JudgeSubmissionDto,
    judgeUserId?: string,
    judgeRole?: string,
  ) {
    await this.ensureExists(hackathonId);
    // P0-01: 先取作品(含 userId / teamId), 供"自评自封 winner"判定使用。
    const submission = await this.prisma.submission.findFirst({
      where: { id: submissionId, hackathonId, deletedAt: null },
    });
    // 权限判定仍排在 not-found 之前: 非评委一律 403, 不泄露作品是否存在。
    await this.assertCanJudge(hackathonId, judgeUserId, judgeRole, submission);
    if (!submission) throw new NotFoundException('Submission not found');

    const judged = await this.prisma.submission.update({
      where: { id: submissionId },
      data: {
        score: dto.score,
        feedback: dto.feedback,
        status: dto.status ?? SubmissionStatus.under_review,
        scoredById: judgeUserId,
        scoredAt: new Date(),
      },
      include: {
        team: { select: { id: true, name: true } },
        user: { select: this.userSelect },
        scoredBy: { select: this.userSelect },
      },
    });
    await this.auditLog.log({
      userId: judgeUserId,
      action: 'HACKATHON_SUBMISSION_JUDGE',
      entity: 'submission',
      entityId: submissionId,
      details: { hackathonId, score: dto.score, status: judged.status },
    });

    // 获奖 → 签发黑客松证书(证书幂等键 = user + type + hackathon)
    if (judged.status === SubmissionStatus.winner) {
      await this.issueHackathonCertificates(hackathonId, submission, judged);
    }

    return this.serializeSubmissionScore(judged);
  }

  /**
   * 评审权限: admin 或该活动的评委(Judge 表按 userId 关联)。
   * 拿不到评审人身份时一律拒绝(fail-closed)。
   *
   * P0-01: 额外拦截"自评自封 winner"—— 既是参赛者又是评委的人, 不能评审
   * (含改判)自己的作品。submission 传入作品归属信息(userId / teamId)。
   */
  private async assertCanJudge(
    hackathonId: string,
    judgeUserId?: string,
    judgeRole?: string,
    submission?: { userId?: string | null; teamId?: string | null } | null,
  ) {
    if (!judgeUserId) {
      throw new ForbiddenException('缺少评审人身份, 无法评审作品');
    }
    if (judgeRole !== UserRole.admin) {
      const judge = await this.prisma.judge.findFirst({
        where: { hackathonId, userId: judgeUserId },
        select: { id: true },
      });
      if (!judge) {
        throw new ForbiddenException('你不是该黑客松的评委, 无法评审作品');
      }
    }
    // 自评自封拦截(admin 同样适用: 既是参赛者又是评审者即存在利益冲突)
    await this.assertNotSelfReview(submission, judgeUserId);
  }

  /**
   * P0-01: 参赛者本人 / 同队队友不得评审自己的作品。
   * 命中即 403, 阻断"自评 → winner → 自动签发获奖证书"的完整链路。
   */
  private async assertNotSelfReview(
    submission: { userId?: string | null; teamId?: string | null } | null | undefined,
    judgeUserId: string,
  ) {
    if (!submission) return;
    if (submission.userId && submission.userId === judgeUserId) {
      throw new ForbiddenException('不能评审自己的作品');
    }
    if (submission.teamId) {
      const membership = await this.prisma.teamMember.findFirst({
        where: { teamId: submission.teamId, userId: judgeUserId },
        select: { id: true },
      });
      if (membership) {
        throw new ForbiddenException('不能评审自己队伍的作品');
      }
    }
  }

  /**
   * 获奖作品 → 给作品负责人与全体队员签发「黑客松证书」。
   * 证书幂等: 同一 (userId, hackathon) 只会有一张。
   */
  private async issueHackathonCertificates(
    hackathonId: string,
    submission: { userId?: string | null; teamId?: string | null },
    judged: { score?: unknown },
  ) {
    const hackathon = await this.prisma.hackathon.findUnique({
      where: { id: hackathonId },
      select: { id: true, title: true },
    });
    if (!hackathon) return;

    const recipients = new Set<string>();
    if (submission.userId) recipients.add(submission.userId);
    if (submission.teamId) {
      const members = await this.prisma.teamMember.findMany({
        where: { teamId: submission.teamId },
        select: { userId: true },
      });
      members.forEach((member) => recipients.add(member.userId));
    }

    for (const userId of recipients) {
      const existingCertificate = this.prisma.certificate?.findUnique
        ? await this.prisma.certificate.findUnique({
            where: {
              userId_type_refId: {
                userId,
                type: 'hackathon',
                refId: hackathonId,
              },
            },
            select: { id: true, revokedAt: true },
          })
        : null;
      const hadActiveCertificate = Boolean(existingCertificate && !existingCertificate.revokedAt);

      const certificate = await this.certificatesService.issueCertificate({
        userId,
        type: 'hackathon',
        refId: hackathonId,
        title: `${hackathon.title} · 获奖证书`,
        description: `恭喜您在黑客松「${hackathon.title}」中获奖`,
        metadata: {
          hackathonId,
          score: judged.score == null ? null : Number(judged.score),
          status: SubmissionStatus.winner,
        },
      });
      if (!certificate || certificate.revokedAt || hadActiveCertificate) continue;
      await this.notifications.create({
        userId,
        type: 'hackathon',
        title: '黑客松获奖证书已签发',
        body: `恭喜您在「${hackathon.title}」中获奖，证书现已可查看。`,
        linkUrl: `/dashboard/certificates/${certificate.id}`,
      });
    }
  }

  /**
   * Prisma Decimal → JSON 会序列化成字符串 ("88"), 但 JudgeSubmissionDto 声明 score: number。
   * 统一在出口转成 number, 保持 OpenAPI 契约。
   */
  private serializeSubmissionScore<T extends { score?: unknown }>(submission: T) {
    return { ...submission, score: submission.score == null ? null : Number(submission.score) };
  }

  async getRegistrationAttachmentUrl(
    user: { userId: string; role: string },
    hackathonId: string,
    registrationId: string,
    fieldId: string,
  ) {
    const registration = await this.prisma.hackathonRegistration.findFirst({
      where: { id: registrationId, hackathonId },
    });
    if (!registration) throw new NotFoundException('Registration not found');
    if (user.role !== 'admin' && registration.userId !== user.userId) {
      throw new ForbiddenException('无权下载该附件');
    }
    const downloadUrl = await this.uploads.getRegistrationAttachmentUrl(user, registration, fieldId);
    return { downloadUrl };
  }

  async getSubmissionAttachmentUrl(
    user: { userId: string; role: string },
    hackathonId: string,
    submissionId: string,
    index: number,
  ) {
    const submission = await this.prisma.submission.findFirst({
      where: {
        id: submissionId,
        hackathonId,
        deletedAt: null,
        ...(user.role === 'admin'
          ? {}
          : { OR: [{ userId: user.userId }, { team: { members: { some: { userId: user.userId } } } }] }),
      },
    });
    if (!submission) throw new NotFoundException('Submission not found');
    const downloadUrl = await this.uploads.getSubmissionAttachmentUrl(user, submission, index);
    return { downloadUrl };
  }

  private validateFormFields(fields?: HackathonFormFieldDto[]) {
    if (!fields) return;
    if (new Set(fields.map((field) => field.id)).size !== fields.length) {
      throw new BadRequestException('报名表字段 id 不能重复');
    }
    for (const field of fields) {
      if (!field.id.trim() || !field.label.trim()) {
        throw new BadRequestException('报名表字段 id 和 label 不能为空');
      }
      if ((field.type === 'select' || field.type === 'multiselect') && !field.options?.length) {
        throw new BadRequestException(`${field.label} 必须配置选项`);
      }
    }
  }

  /** 键序无关 + 忽略 uploadedBy 盖章的结构化比较, 用于报名幂等判断。 */
  private stableStringify(value: unknown): string {
    return JSON.stringify(value, (_key, v) => {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const { uploadedBy: _ignored, ...rest } = v as Record<string, unknown>;
        return Object.fromEntries(
          Object.entries(rest).sort(([a], [b]) => a.localeCompare(b)),
        );
      }
      return v;
    }) ?? 'null';
  }

  private validateAnswers(
    fields: HackathonFormFieldDto[],
    answers: Record<string, unknown>,
    owner: { hackathonId: string; userId: string },
  ) {
    if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
      throw new BadRequestException('answers 必须是对象');
    }
    const fieldIds = new Set(fields.map((field) => field.id));
    if (Object.keys(answers).some((key) => !fieldIds.has(key))) {
      throw new BadRequestException('answers 包含未定义字段');
    }

    for (const field of fields) {
      const value = answers[field.id];
      const missing = value === undefined || value === null || value === '' ||
        (Array.isArray(value) && value.length === 0);
      if (missing) {
        if (field.required) throw new BadRequestException(`${field.label} 为必填项`);
        continue;
      }

      switch (field.type) {
        case 'text':
        case 'textarea': {
          if (typeof value !== 'string') throw new BadRequestException(`${field.label} 必须是文本`);
          this.validateLength(value, field.maxLength ?? 10000, field.label);
          break;
        }
        case 'select':
          if (typeof value !== 'string' || !field.options?.includes(value)) {
            throw new BadRequestException(`${field.label} 选项无效`);
          }
          break;
        case 'multiselect':
          if (
            !Array.isArray(value) ||
            value.length > (field.options?.length ?? 0) ||
            new Set(value).size !== value.length ||
            value.some((item) => typeof item !== 'string' || !field.options?.includes(item))
          ) {
            throw new BadRequestException(`${field.label} 选项无效`);
          }
          break;
        case 'number':
          if (typeof value !== 'number' || !Number.isFinite(value)) {
            throw new BadRequestException(`${field.label} 必须是有效数字`);
          }
          break;
        case 'url':
          if (typeof value !== 'string') throw new BadRequestException(`${field.label} 必须是 URL`);
          this.validateLength(value, field.maxLength ?? 2048, field.label);
          this.validateHttpUrl(value, field.label);
          break;
        case 'file':
          this.validateFileMeta(value, field.label, {
            ...owner,
            scope: 'hackathon-application-file',
          });
          break;
      }
    }
  }

  private validateLength(value: string, maxLength: number, label: string) {
    if (value.length > maxLength) {
      throw new BadRequestException(`${label} 不能超过 ${maxLength} 个字符`);
    }
  }

  private validateHttpUrl(value: string, label: string) {
    try {
      const url = new URL(value);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error();
    } catch {
      throw new BadRequestException(`${label} 必须是安全的 http/https URL`);
    }
  }

  private validateFileMeta(
    value: unknown,
    label: string,
    owner?: { hackathonId: string; userId: string; scope: 'hackathon-application-file' | 'submission-attachment' },
  ): asserts value is UploadedFileMetaDto {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new BadRequestException(`${label} 文件元数据无效`);
    }
    const file = value as Record<string, unknown>;
    if (
      typeof file.key !== 'string' || !file.key.trim() || file.key.length > 1024 ||
      typeof file.name !== 'string' || !file.name.trim() || file.name.length > 255 ||
      typeof file.mimeType !== 'string' || !file.mimeType.trim() || file.mimeType.length > 255 ||
      typeof file.size !== 'number' || !Number.isSafeInteger(file.size) ||
      file.size <= 0 || file.size > 100 * 1024 * 1024
    ) {
      throw new BadRequestException(`${label} 文件元数据无效`);
    }
    if (
      file.key.startsWith('/') || file.key.includes('\\') || /[?#\u0000-\u001f]/.test(file.key) ||
      file.key.split('/').includes('..')
    ) {
      throw new BadRequestException(`${label} 文件 key 无效`);
    }
    if (owner) {
      const scope = UPLOAD_SCOPES[owner.scope];
      if (
        !file.key.startsWith(`${scope.keyPrefix}/${owner.hackathonId}/${owner.userId}/`) ||
        file.size > scope.maxSizeMB * 1024 * 1024 ||
        !scope.allowedMime.includes(file.mimeType as any)
      ) {
        throw new BadRequestException(`${label} 文件归属或类型无效`);
      }
    }
  }

  /** 校验附件元数据 shape + 归属, 再与对象存储中的真实对象核对并盖 uploadedBy 章。 */
  private async verifyAttachments(
    attachments: UploadedFileMetaDto[] | undefined,
    hackathonId: string,
    userId: string,
  ) {
    if (!attachments) return undefined;
    if (attachments.length > 10) throw new BadRequestException('附件不能超过 10 个');
    for (const [index, file] of attachments.entries()) {
      this.validateFileMeta(file, `附件 ${index + 1}`, {
        hackathonId,
        userId,
        scope: 'submission-attachment',
      });
    }
    if (new Set(attachments.map((file) => file.key)).size !== attachments.length) {
      throw new BadRequestException('附件 key 不能重复');
    }
    return Promise.all(
      attachments.map((file) =>
        this.uploads.verifyPrivateAttachment('submission-attachment', hackathonId, userId, file),
      ),
    );
  }

  /** 报名表 file 题答案: shape 校验 + 对象存储核对 + 盖 uploadedBy 章 (写回 answers)。 */
  private async verifyAnswerFiles(
    fields: HackathonFormFieldDto[],
    answers: Record<string, unknown>,
    hackathonId: string,
    userId: string,
  ) {
    for (const field of fields) {
      if (field.type !== 'file') continue;
      const value = answers[field.id];
      if (value === undefined || value === null || value === '') continue;
      answers[field.id] = await this.uploads.verifyPrivateAttachment(
        'hackathon-application-file',
        hackathonId,
        userId,
        value as UploadedFileMetaDto,
      );
    }
  }

  private validateSubmissionPayload(payload: {
    title: string;
    description: string;
    demoUrl?: string | null;
    repoUrl?: string | null;
    videoUrl?: string | null;
    attachments?: UploadedFileMetaDto[];
  }) {
    if (!payload.title?.trim() || !payload.description?.trim()) {
      throw new BadRequestException('提交作品前必须填写标题和描述');
    }
    this.validateLength(payload.title, 200, '作品标题');
    this.validateLength(payload.description, 20000, '作品描述');
    for (const [label, value] of [
      ['Demo 链接', payload.demoUrl],
      ['代码仓库链接', payload.repoUrl],
      ['视频链接', payload.videoUrl],
    ] as const) {
      if (value) {
        this.validateLength(value, 1000, label);
        this.validateHttpUrl(value, label);
      }
    }
    if (!payload.attachments) return;
    if (payload.attachments.length > 10) throw new BadRequestException('附件不能超过 10 个');
    payload.attachments.forEach((file, index) => this.validateFileMeta(file, `附件 ${index + 1}`));
  }

  private async ensureExists(id: string) {
    const hackathon = await this.prisma.hackathon.findUnique({ where: { id } });
    if (!hackathon) throw new NotFoundException('Hackathon not found');
    return hackathon;
  }

  private async ensureSubmissionOpen(id: string) {
    const hackathon = await this.ensureExists(id);
    const now = new Date();
    if (hackathon.status === HackathonStatus.cancelled) {
      throw new BadRequestException('该黑客松已取消');
    }
    if (now < hackathon.startDate) {
      throw new BadRequestException('提交尚未开始');
    }
    if (now > hackathon.endDate) {
      throw new BadRequestException('提交已截止');
    }
    if (hackathon.submissionDeadline && now > hackathon.submissionDeadline) {
      throw new BadRequestException('提交已截止');
    }
    return hackathon;
  }

  private async ensureApproved(userId: string, hackathonId: string) {
    const registration = await this.prisma.hackathonRegistration.findUnique({
      where: { hackathonId_userId: { hackathonId, userId } },
    });
    if (
      !registration ||
      registration.status === 'cancelled' ||
      registration.reviewStatus !== ReviewStatus.approved
    ) {
      throw new ForbiddenException('报名审核通过后才能参赛');
    }
  }

  // ==================== P1 修复(2026-07-24): Judges ====================

  async listJudges(hackathonId: string) {
    return this.prisma.judge.findMany({
      where: { hackathonId },
      orderBy: { orderIndex: 'asc' },
    });
  }

  async addJudge(hackathonId: string, body: {
    name: string;
    userId?: string;
    title?: string;
    avatarUrl?: string;
    bio?: string;
    orderIndex?: number;
    role?: 'judge' | 'advisor' | 'host';
  }) {
    if (!body.name?.trim()) {
      throw new BadRequestException('judge.name 不能为空');
    }
    // judges.userId 是「谁能评审」的唯一依据(assertCanJudge 按 userId 查评委),
    // 之前没有写入通道 → 评委建了也评审不了。这里补上 + 校验账号真实存在。
    const userId = body.userId?.trim() || undefined;
    if (userId) await this.assertJudgeUserExists(userId);
    return this.prisma.judge.create({
      data: {
        hackathonId,
        userId: userId ?? null,
        name: body.name.trim(),
        title: body.title,
        avatarUrl: body.avatarUrl,
        bio: body.bio,
        orderIndex: body.orderIndex ?? 0,
        role: body.role ?? 'judge',
      },
    });
  }

  async updateJudge(hackathonId: string, judgeId: string, body: any) {
    // 归属校验: judgeId 必须属于该 hackathon, 防止跨黑客松 IDOR (纵深防御)
    const judge = await this.prisma.judge.findFirst({ where: { id: judgeId, hackathonId } });
    if (!judge) throw new NotFoundException('Judge not found');
    // 显式映射: 只写 judges 表真实存在的列, 避免 Prisma "Unknown argument" → 500
    const data: Prisma.JudgeUpdateInput = {};
    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (!name) throw new BadRequestException('judge.name 不能为空');
      data.name = name;
    }
    if (body.title !== undefined) data.title = body.title;
    if (body.avatarUrl !== undefined) data.avatarUrl = body.avatarUrl;
    if (body.bio !== undefined) data.bio = body.bio;
    if (body.orderIndex !== undefined) data.orderIndex = body.orderIndex;
    if (body.role !== undefined) data.role = body.role;
    if (body.userId !== undefined) {
      const userId = String(body.userId ?? '').trim() || null;
      if (userId) await this.assertJudgeUserExists(userId);
      data.userId = userId;
    }
    return this.prisma.judge.update({
      where: { id: judgeId },
      data,
    });
  }

  /** 评委账号必须真实存在, 否则该评委永远无法通过 assertCanJudge 评审作品 */
  private async assertJudgeUserExists(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) {
      throw new BadRequestException(`评委账号不存在: ${userId}`);
    }
  }

  async removeJudge(hackathonId: string, judgeId: string) {
    const judge = await this.prisma.judge.findFirst({ where: { id: judgeId, hackathonId } });
    if (!judge) throw new NotFoundException('Judge not found');
    await this.prisma.judge.delete({ where: { id: judgeId } });
    return { message: 'Judge deleted' };
  }

  // ==================== P1 修复(2026-07-24): Sponsors ====================

  async listSponsors(hackathonId: string) {
    return this.prisma.sponsor.findMany({
      where: { hackathonId },
      orderBy: [{ tier: 'asc' }, { orderIndex: 'asc' }],
    });
  }

  async addSponsor(hackathonId: string, body: {
    name: string;
    logoUrl?: string;
    websiteUrl?: string;
    tier?: 'platinum' | 'gold' | 'silver' | 'bronze';
    orderIndex?: number;
  }) {
    if (!body.name?.trim()) {
      throw new BadRequestException('sponsor.name 不能为空');
    }
    return this.prisma.sponsor.create({
      data: {
        hackathonId,
        name: body.name.trim(),
        logoUrl: body.logoUrl,
        websiteUrl: body.websiteUrl,
        tier: body.tier ?? 'silver',
        orderIndex: body.orderIndex ?? 0,
      },
    });
  }

  async updateSponsor(hackathonId: string, sponsorId: string, body: any) {
    // 归属校验: sponsorId 必须属于该 hackathon
    const sponsor = await this.prisma.sponsor.findFirst({ where: { id: sponsorId, hackathonId } });
    if (!sponsor) throw new NotFoundException('Sponsor not found');
    return this.prisma.sponsor.update({
      where: { id: sponsorId },
      data: body,
    });
  }

  async removeSponsor(hackathonId: string, sponsorId: string) {
    const sponsor = await this.prisma.sponsor.findFirst({ where: { id: sponsorId, hackathonId } });
    if (!sponsor) throw new NotFoundException('Sponsor not found');
    await this.prisma.sponsor.delete({ where: { id: sponsorId } });
    return { message: 'Sponsor deleted' };
  }

  // ==================== 黑客松人员邀请 ====================

  private readonly invitationInclude = {
    inviter: {
      select: { id: true, name: true, email: true, avatarUrl: true },
    },
    inviteeUser: {
      select: { id: true, name: true, email: true, avatarUrl: true },
    },
  };

  private readonly inviterOnlyInclude = {
    inviter: {
      select: { id: true, name: true, email: true, avatarUrl: true },
    },
  };

  private sanitizeInvitation<T extends Record<string, any>>(
    invitation: T,
    includeInviteeUser: boolean,
  ): Omit<T, 'inviteeUser' | 'inviteeUserId'> & {
    inviteeUser?: {
      id: string;
      name: string | null;
      email: string;
      avatarUrl: string | null;
    } | null;
    inviteeUserId?: string | null;
  } {
    if (includeInviteeUser || !invitation) return invitation;
    const { inviteeUser: _inviteeUser, inviteeUserId: _inviteeUserId, ...rest } = invitation;
    return rest;
  }

  async createInvitation(
    userId: string,
    hackathonId: string,
    dto: CreateHackathonInvitationDto = {},
    isAdmin = false,
  ) {
    const hackathon = await this.prisma.hackathon.findUnique({
      where: { id: hackathonId },
      select: { id: true, title: true, status: true, allowInvitations: true },
    });
    if (!hackathon) throw new NotFoundException('黑客松不存在');
    if (hackathon.status === HackathonStatus.cancelled) {
      throw new BadRequestException('该黑客松已取消，无法发起邀请');
    }
    if (!hackathon.allowInvitations) {
      throw new ForbiddenException('该黑客松未开启人员邀请功能');
    }

    const inviter = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true },
    });

    const inviteeEmail = dto.inviteeEmail?.trim().toLowerCase() || null;
    const inviteeName = dto.inviteeName?.trim() || null;
    const message = dto.message?.trim() || null;
    const include = isAdmin ? this.invitationInclude : this.inviterOnlyInclude;

    if (!inviteeEmail) {
      const existingLink = await this.prisma.hackathonInvitation.findFirst({
        where: {
          hackathonId,
          inviterId: userId,
          inviteeEmail: null,
          status: 'pending',
        },
        include,
      });
      if (existingLink) {
        return this.sanitizeInvitation(existingLink, isAdmin);
      }
      const createdLink = await this.prisma.hackathonInvitation.create({
        data: {
          hackathonId,
          inviterId: userId,
          inviteeEmail: null,
          inviteeName: null,
          message,
          token: randomBytes(16).toString('base64url'),
          status: 'pending',
        },
        include,
      });
      return this.sanitizeInvitation(createdLink, isAdmin);
    }

    if (inviter?.email?.toLowerCase() === inviteeEmail) {
      throw new BadRequestException('不能邀请自己');
    }

    const invitee = await this.prisma.user.findUnique({
      where: { email: inviteeEmail },
      select: { id: true, name: true, email: true },
    });

    const existingPending = await this.prisma.hackathonInvitation.findFirst({
      where: {
        hackathonId,
        inviterId: userId,
        inviteeEmail,
        status: 'pending',
      },
      include,
    });

    if (existingPending) {
      const updated = await this.prisma.hackathonInvitation.update({
        where: { id: existingPending.id },
        data: {
          inviteeName: inviteeName ?? existingPending.inviteeName,
          message: message ?? existingPending.message,
          inviteeUserId: invitee?.id ?? existingPending.inviteeUserId,
        },
        include,
      });
      return this.sanitizeInvitation(updated, isAdmin);
    }

    const invitation = await this.prisma.hackathonInvitation.create({
      data: {
        hackathonId,
        inviterId: userId,
        inviteeEmail,
        inviteeName: isAdmin ? (inviteeName ?? invitee?.name ?? null) : (inviteeName ?? null),
        inviteeUserId: invitee?.id ?? null,
        message,
        token: randomBytes(16).toString('base64url'),
        status: 'pending',
      },
      include,
    });

    if (invitee) {
      try {
        await this.notifications?.create({
          userId: invitee.id,
          type: 'hackathon',
          title: '收到黑客松邀请',
          body: `${inviter?.name ?? '好友'} 邀请你参加「${hackathon.title}」${message ? `：${message}` : ''}`,
          linkUrl: `/hackathons/${hackathon.id}?invite=${invitation.token}`,
        });
      } catch (err) {
        this.logger.warn(`发送黑客松邀请通知失败: ${(err as Error).message}`);
      }
    }

    return this.sanitizeInvitation(invitation, isAdmin);
  }

  async listInvitations(
    hackathonId: string,
    userId: string,
    isAdmin: boolean,
    scope?: string,
  ) {
    await this.ensureExists(hackathonId);
    const includeInviteeUser = isAdmin && scope === 'all';
    const rows = await this.prisma.hackathonInvitation.findMany({
      where: {
        hackathonId,
        status: { not: 'revoked' },
        ...(includeInviteeUser ? {} : { inviterId: userId }),
      },
      orderBy: { createdAt: 'desc' },
      include: includeInviteeUser ? this.invitationInclude : this.inviterOnlyInclude,
    });
    return rows.map((inv) => this.sanitizeInvitation(inv, includeInviteeUser));
  }

  /**
   * 邀请统计概览 —— 后台「人员邀请」面板用。
   *
   * 关键口径: 「通用分享链接」被受邀者接受时, 系统会为每位受邀者**新建一条**
   * status='accepted' 的记录(通用链接本身保持可复用), 所以:
   * - 邀请记录条数 ≠ 邀请人数
   * - 真正「邀请成功的人数」= accepted 且 inviteeUserId 非空的去重用户数
   * 面板只显示条数会让管理员误判, 这里把两种口径都算清楚。
   */
  async getInvitationSummary(
    hackathonId: string,
    userId: string,
    isAdmin: boolean,
    scope?: string,
  ) {
    await this.ensureExists(hackathonId);
    const includeInviteeUser = isAdmin && scope === 'all';
    // 与 listInvitations 同一套可见性: 管理员看全部, 选手只看自己发起的
    const baseWhere: Prisma.HackathonInvitationWhereInput = {
      hackathonId,
      ...(includeInviteeUser ? {} : { inviterId: userId }),
    };

    const [total, accepted, pending, revoked, shareLinks, rewarded, awardedRows, inviteeRows] =
      await Promise.all([
        this.prisma.hackathonInvitation.count({ where: { ...baseWhere, status: { not: 'revoked' } } }),
        this.prisma.hackathonInvitation.count({ where: { ...baseWhere, status: 'accepted' } }),
        this.prisma.hackathonInvitation.count({ where: { ...baseWhere, status: 'pending' } }),
        this.prisma.hackathonInvitation.count({ where: { ...baseWhere, status: 'revoked' } }),
        // 通用分享链接: 没有指定邮箱的 pending 记录
        this.prisma.hackathonInvitation.count({
          where: { ...baseWhere, status: 'pending', inviteeEmail: null },
        }),
        this.prisma.hackathonInvitation.count({
          where: { ...baseWhere, rewardPointsAwarded: { gt: 0 } },
        }),
        this.prisma.hackathonInvitation.findMany({
          where: { ...baseWhere, rewardPointsAwarded: { gt: 0 } },
          select: { rewardPointsAwarded: true },
        }),
        this.prisma.hackathonInvitation.findMany({
          where: { ...baseWhere, status: 'accepted', inviteeUserId: { not: null } },
          select: { inviteeUserId: true },
        }),
      ]);

    const uniqueInvitees = new Set(inviteeRows.map((row) => row.inviteeUserId)).size;
    const awardedPoints = awardedRows.reduce((sum, row) => sum + (row.rewardPointsAwarded ?? 0), 0);

    return {
      total,
      accepted,
      pending,
      revoked,
      shareLinks,
      rewarded,
      awardedPoints,
      // 真正通过邀请报名成功的去重人数
      invitees: uniqueInvitees,
    };
  }

  async revokeInvitation(
    hackathonId: string,
    invitationId: string,
    userId: string,
    isAdmin: boolean,
  ) {
    const invitation = await this.prisma.hackathonInvitation.findFirst({
      where: { id: invitationId, hackathonId },
    });
    if (!invitation) {
      throw new NotFoundException('邀请记录不存在');
    }
    if (!isAdmin && invitation.inviterId !== userId) {
      throw new ForbiddenException('无权撤销该邀请');
    }
    const updated = await this.prisma.hackathonInvitation.update({
      where: { id: invitationId },
      data: { status: 'revoked' },
      include: isAdmin ? this.invitationInclude : this.inviterOnlyInclude,
    });
    return this.sanitizeInvitation(updated, isAdmin);
  }

  async getInvitationByToken(token: string) {
    const invitation = await this.prisma.hackathonInvitation.findUnique({
      where: { token },
      include: {
        hackathon: {
          select: {
            id: true,
            title: true,
            tagline: true,
            status: true,
            startDate: true,
            endDate: true,
            location: true,
            bannerUrl: true,
            portraitBannerUrl: true,
            allowInvitations: true,
            inviteRewardEnabled: true,
            inviteRewardPoints: true,
            inviteRewardText: true,
          },
        },
        inviter: {
          select: { id: true, name: true, avatarUrl: true },
        },
      },
    });
    if (!invitation || invitation.status === 'revoked' || !invitation.hackathon.allowInvitations) {
      throw new NotFoundException('邀请链接无效或已关闭邀请');
    }
    return {
      id: invitation.id,
      token: invitation.token,
      status: invitation.status,
      message: invitation.message,
      inviteeName: invitation.inviteeName,
      createdAt: invitation.createdAt,
      hackathon: invitation.hackathon,
      inviter: invitation.inviter,
    };
  }

  async listMyReceivedInvitations(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true },
    });
    if (!user) return [];

    const email = user.email.toLowerCase();
    return this.prisma.hackathonInvitation.findMany({
      where: {
        status: 'pending',
        inviterId: { not: userId },
        hackathon: { status: { not: HackathonStatus.cancelled }, allowInvitations: true },
        OR: [{ inviteeUserId: userId }, { inviteeEmail: email }],
      },
      orderBy: { createdAt: 'desc' },
      include: {
        hackathon: {
          select: {
            id: true,
            title: true,
            tagline: true,
            status: true,
            startDate: true,
            endDate: true,
            location: true,
            bannerUrl: true,
            portraitBannerUrl: true,
          },
        },
        inviter: {
          select: { id: true, name: true, avatarUrl: true },
        },
      },
    });
  }

  private async acceptMatchingInvitations(
    userId: string,
    hackathonId: string,
    hackathonTitle: string,
    inviteToken?: string,
  ) {
    if (!this.prisma.hackathonInvitation?.findMany || !this.prisma.user?.findUnique) {
      return;
    }

    try {
      const hackathonConfig = await this.prisma.hackathon.findUnique({
        where: { id: hackathonId },
        select: {
          allowInvitations: true,
          inviteRewardEnabled: true,
          inviteRewardPoints: true,
          inviteRewardMaxCount: true,
        },
      });
      if (!hackathonConfig?.allowInvitations) return;

      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, email: true },
      });
      if (!user) return;

      const userEmail = user.email.toLowerCase();
      const orClauses: Prisma.HackathonInvitationWhereInput[] = [
        { inviteeUserId: userId },
        { inviteeEmail: userEmail },
      ];
      if (inviteToken?.trim()) {
        orClauses.push({ token: inviteToken.trim() });
      }

      const matches = await this.prisma.hackathonInvitation.findMany({
        where: {
          hackathonId,
          status: 'pending',
          inviterId: { not: userId },
          OR: orClauses,
        },
      });
      if (!matches.length) return;

      const acceptedRecordByInviter = new Map<string, string>();
      const acceptedAt = new Date();

      for (const inv of matches) {
        if (inv.inviteeUserId != null && inv.inviteeUserId !== userId) {
          continue;
        }
        if (inv.inviteeEmail != null) {
          if (inv.inviteeEmail.toLowerCase() !== userEmail) {
            continue;
          }
          const updated = await this.prisma.hackathonInvitation.update({
            where: { id: inv.id },
            data: {
              status: 'accepted',
              acceptedAt,
              inviteeUserId: userId,
            },
          });
          if (!acceptedRecordByInviter.has(inv.inviterId)) {
            acceptedRecordByInviter.set(inv.inviterId, updated?.id ?? inv.id);
          }
        } else {
          // 通用分享链接保持可复用，为每位通过链接报名成功的受邀者写入一条已接受记录
          const existingAccepted = await this.prisma.hackathonInvitation.findFirst({
            where: {
              hackathonId,
              inviterId: inv.inviterId,
              inviteeUserId: userId,
              status: 'accepted',
            },
          });
          if (!existingAccepted) {
            const created = await this.prisma.hackathonInvitation.create({
              data: {
                hackathonId,
                inviterId: inv.inviterId,
                inviteeEmail: userEmail,
                inviteeName: user.name,
                inviteeUserId: userId,
                token: randomBytes(16).toString('base64url'),
                message: inv.message,
                status: 'accepted',
                acceptedAt,
              },
            });
            if (!acceptedRecordByInviter.has(inv.inviterId)) {
              acceptedRecordByInviter.set(inv.inviterId, created.id);
            }
          }
        }
      }

      for (const [inviterId, recordId] of acceptedRecordByInviter.entries()) {
        let awardedPoints = 0;

        if (hackathonConfig.inviteRewardEnabled && (hackathonConfig.inviteRewardPoints ?? 0) > 0) {
          try {
            const alreadyRewarded = await this.prisma.hackathonInvitation.findFirst({
              where: {
                hackathonId,
                inviterId,
                inviteeUserId: userId,
                rewardPointsAwarded: { gt: 0 },
              },
            });
            const maxCount = hackathonConfig.inviteRewardMaxCount ?? 0;
            const rewardedCount =
              !alreadyRewarded && maxCount > 0 && typeof this.prisma.hackathonInvitation.count === 'function'
                ? await this.prisma.hackathonInvitation.count({
                    where: {
                      hackathonId,
                      inviterId,
                      rewardPointsAwarded: { gt: 0 },
                    },
                  })
                : 0;

            if (!alreadyRewarded && (maxCount <= 0 || rewardedCount < maxCount)) {
              const tx = await this.points?.award(
                inviterId,
                hackathonConfig.inviteRewardPoints,
                `邀请好友报名黑客松「${hackathonTitle}」`,
                'hackathon_invite',
                recordId,
              );
              if (tx) {
                awardedPoints = hackathonConfig.inviteRewardPoints;
                await this.prisma.hackathonInvitation.update({
                  where: { id: recordId },
                  data: {
                    rewardPointsAwarded: hackathonConfig.inviteRewardPoints,
                    rewardedAt: acceptedAt,
                  },
                });
              }
            }
          } catch (err) {
            this.logger.warn(`发放黑客松邀请奖励积分失败: ${(err as Error).message}`);
          }
        }

        try {
          await this.notifications?.create({
            userId: inviterId,
            type: 'hackathon',
            title: '黑客松邀请已被接受',
            body: `${user.name} 已通过你的邀请报名「${hackathonTitle}」${awardedPoints > 0 ? `，已为你发放 +${awardedPoints} 积分奖励！` : ''}`,
            linkUrl: `/hackathons/${hackathonId}`,
          });
        } catch (err) {
          this.logger.warn(`发送邀请接受通知失败: ${(err as Error).message}`);
        }
      }
    } catch (err) {
      this.logger.warn(`自动确认黑客松邀请失败: ${(err as Error).message}`);
    }
  }
}

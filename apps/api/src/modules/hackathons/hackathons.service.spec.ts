import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { HackathonsService } from './hackathons.service';
import { CreateSubmissionDto, UpdateSubmissionDto } from './hackathons.dto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import { HackathonStatus, Prisma, ReviewStatus, SubmissionStatus, UserRole } from '@prisma/client';
import { NotificationService } from '../notification/notification.service';
import { UploadsService } from '../uploads/uploads.service';
import { PointsService } from '../points/points.service';
import { CertificatesService } from '../certificates/certificates.service';

// Mock PrismaService. hackathons.service hits many tables; we lazy-add the
// ones we use as we go. For $transaction (createTeam), we mirror orders.spec:
// run the callback against the same mockPrisma so conditional paths can run.
const mockPrisma: any = {
  hackathon: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
  hackathonRegistration: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  team: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
  teamMember: {
    findFirst: jest.fn(),
    findMany: jest.fn().mockResolvedValue([]),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
  submission: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  announcement: {
    findMany: jest.fn(),
    create: jest.fn(),
  },
  judge: {
    findFirst: jest.fn(),
  },
  user: {
    findUnique: jest.fn(),
  },
  certificate: {
    findUnique: jest.fn(),
  },
  hackathonInvitation: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    findUnique: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  $queryRawUnsafe: jest.fn(),
};
mockPrisma.$transaction = jest.fn(async (cb: (tx: any) => any) => cb(mockPrisma));

const mockAuditLog: any = {
  log: jest.fn().mockResolvedValue({ id: 'audit-1' }),
};

const mockNotifications: any = { create: jest.fn() };
const mockPoints: any = { award: jest.fn() };
const mockCertificates: any = {
  issueCertificate: jest.fn(),
};
const mockUploads: any = {
  getRegistrationAttachmentUrl: jest.fn(),
  getSubmissionAttachmentUrl: jest.fn(),
  verifyPrivateAttachment: jest.fn(async (_scope: string, _h: string, userId: string, meta: any) => ({
    ...meta,
    uploadedBy: userId,
  })),
};

describe('HackathonsService', () => {
  let service: HackathonsService;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockPrisma.hackathon.findUnique.mockReset();
    mockPrisma.hackathon.findMany.mockReset();
    mockPrisma.hackathon.create.mockReset();
    mockPrisma.hackathon.update.mockReset();
    mockPrisma.hackathon.delete.mockReset();
    mockPrisma.hackathonRegistration.findUnique.mockReset();
    mockPrisma.hackathonRegistration.findFirst.mockReset();
    mockPrisma.hackathonRegistration.findMany.mockReset();
    mockPrisma.hackathonRegistration.count.mockReset();
    mockPrisma.hackathonRegistration.create.mockReset();
    mockPrisma.hackathonRegistration.update.mockReset();
    mockPrisma.hackathonRegistration.updateMany.mockReset();
    mockPrisma.team.findUnique.mockReset();
    mockPrisma.team.findFirst.mockReset();
    mockPrisma.team.findMany.mockReset();
    mockPrisma.team.count.mockReset();
    mockPrisma.team.create.mockReset();
    mockPrisma.team.update.mockReset();
    mockPrisma.team.delete.mockReset();
    mockPrisma.teamMember.findFirst.mockReset();
    mockPrisma.teamMember.findMany.mockReset();
    mockPrisma.teamMember.findMany.mockResolvedValue([]);
    mockPrisma.teamMember.create.mockReset();
    mockPrisma.teamMember.update.mockReset();
    mockPrisma.teamMember.delete.mockReset();
    mockPrisma.submission.findMany.mockReset();
    mockPrisma.submission.findFirst.mockReset();
    mockPrisma.submission.count.mockReset();
    mockPrisma.submission.create.mockReset();
    mockPrisma.submission.update.mockReset();
    mockPrisma.announcement.findMany.mockReset();
    mockPrisma.announcement.create.mockReset();
    mockPrisma.user.findUnique.mockReset();
    mockPrisma.certificate.findUnique.mockReset();
    mockPrisma.certificate.findUnique.mockResolvedValue(null);
    mockPrisma.hackathonInvitation.findFirst.mockReset();
    mockPrisma.hackathonInvitation.findMany.mockReset();
    mockPrisma.hackathonInvitation.findUnique.mockReset();
    mockPrisma.hackathonInvitation.count.mockReset();
    mockPrisma.hackathonInvitation.create.mockReset();
    mockPrisma.hackathonInvitation.update.mockReset();
    mockAuditLog.log.mockClear();
    mockNotifications.create.mockReset();
    mockNotifications.create.mockResolvedValue({ id: 'n1' });
    mockPoints.award.mockReset();
    mockPoints.award.mockResolvedValue({ id: 'pt-1' });
    mockUploads.getRegistrationAttachmentUrl.mockReset();
    mockUploads.getSubmissionAttachmentUrl.mockReset();
    mockUploads.verifyPrivateAttachment.mockReset();
    mockUploads.verifyPrivateAttachment.mockImplementation(
      async (_scope: string, _h: string, userId: string, meta: any) => ({ ...meta, uploadedBy: userId }),
    );
    mockPrisma.judge.findFirst.mockReset();
    mockPrisma.judge.findFirst.mockResolvedValue({ id: 'judge-1' });
    mockCertificates.issueCertificate.mockReset();
    mockCertificates.issueCertificate.mockResolvedValue({ id: 'cert-1', revokedAt: null });
    mockPrisma.$queryRawUnsafe.mockReset();
    mockPrisma.$queryRawUnsafe.mockResolvedValue([]);
  });

  async function buildService(): Promise<HackathonsService> {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HackathonsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: AuditLogService, useValue: mockAuditLog },
        { provide: NotificationService, useValue: mockNotifications },
        { provide: UploadsService, useValue: mockUploads },
        { provide: PointsService, useValue: mockPoints },
        { provide: CertificatesService, useValue: mockCertificates },
      ],
    }).compile();
    return module.get<HackathonsService>(HackathonsService);
  }

  describe('findAll', () => {
    it('应根据日期修正未及时推进的 upcoming/active 状态并正确筛选', async () => {
      service = await buildService();
      const now = Date.now();
      const base = {
        title: 'Hackathon',
        registrations: [],
      };
      mockPrisma.hackathon.findMany.mockResolvedValue([
        {
          ...base,
          id: 'future',
          status: HackathonStatus.active,
          startDate: new Date(now + 86_400_000),
          endDate: new Date(now + 172_800_000),
        },
        {
          ...base,
          id: 'running',
          status: HackathonStatus.upcoming,
          startDate: new Date(now - 86_400_000),
          endDate: new Date(now + 86_400_000),
        },
        {
          ...base,
          id: 'ended',
          status: HackathonStatus.active,
          startDate: new Date(now - 172_800_000),
          endDate: new Date(now - 86_400_000),
        },
      ]);

      const result = await service.findAll({ status: HackathonStatus.active });

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({ id: 'running', status: HackathonStatus.active });
      expect(mockPrisma.hackathon.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: {} }),
      );
    });
  });

  // ============================================================
  // create
  // ============================================================
  describe('create', () => {
    it('应创建黑客松 + 默认 min/max team size + 默认 upcoming status', async () => {
      service = await buildService();
      mockPrisma.hackathon.create.mockResolvedValue({
        id: 'h1',
        title: 'AI Hack 2026',
        status: HackathonStatus.upcoming,
        minTeamSize: 1,
        maxTeamSize: 5,
      });

      const result = await service.create(
        {
          title: 'AI Hack 2026',
          description: 'desc',
          startDate: '2026-08-01T00:00:00.000Z',
          endDate: '2026-08-15T00:00:00.000Z',
        } as any,
        'organizer-1',
      );

      expect(result).toMatchObject({
        id: 'h1',
        title: 'AI Hack 2026',
        status: HackathonStatus.upcoming,
      });
      expect(mockPrisma.hackathon.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            title: 'AI Hack 2026',
            organizerId: 'organizer-1',
            minTeamSize: 1,
            maxTeamSize: 5,
            status: HackathonStatus.upcoming,
          }),
        }),
      );
      // 审计日志
      expect(mockAuditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'HACKATHON_CREATE',
          entity: 'hackathon',
          entityId: 'h1',
        }),
      );
    });

    it('应持久化并修剪 tagline 与 portraitBannerUrl，空白或未提供时存为 null', async () => {
      service = await buildService();
      mockPrisma.hackathon.create.mockResolvedValue({
        id: 'h2',
        title: 'Poster Hack',
        tagline: '48 小时创造 AI Agent',
        portraitBannerUrl: '/images/hackathons/poster-agent-portrait.png',
      });

      const result = await service.create(
        {
          title: 'Poster Hack',
          tagline: '  48 小时创造 AI Agent  ',
          description: 'desc',
          portraitBannerUrl: '  /images/hackathons/poster-agent-portrait.png  ',
          startDate: '2026-08-01T00:00:00.000Z',
          endDate: '2026-08-15T00:00:00.000Z',
        } as any,
        'organizer-1',
      );

      expect(result).toMatchObject({
        tagline: '48 小时创造 AI Agent',
        portraitBannerUrl: '/images/hackathons/poster-agent-portrait.png',
      });
      expect(mockPrisma.hackathon.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tagline: '48 小时创造 AI Agent',
            portraitBannerUrl: '/images/hackathons/poster-agent-portrait.png',
          }),
        }),
      );
    });
  });

  // ============================================================
  // update
  // ============================================================
  describe('update', () => {
    it('应支持更新并在传入空字符串或 null 时将 tagline 与 portraitBannerUrl 清空为 null', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        title: 'AI Hack 2026',
        startDate: new Date('2026-08-01T00:00:00.000Z'),
        endDate: new Date('2026-08-15T00:00:00.000Z'),
        registerDeadline: null,
        submissionDeadline: null,
        minTeamSize: 1,
        maxTeamSize: 5,
      });
      mockPrisma.hackathon.update
        .mockResolvedValueOnce({
          id: 'h1',
          tagline: '新标语',
          portraitBannerUrl: 'https://cdn.example.com/portrait.png',
        })
        .mockResolvedValueOnce({
          id: 'h1',
          tagline: null,
          portraitBannerUrl: null,
        });

      const updated = await service.update('h1', {
        tagline: '  新标语  ',
        portraitBannerUrl: '  https://cdn.example.com/portrait.png  ',
      });
      expect(updated).toMatchObject({
        tagline: '新标语',
        portraitBannerUrl: 'https://cdn.example.com/portrait.png',
      });
      expect(mockPrisma.hackathon.update).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          data: expect.objectContaining({
            tagline: '新标语',
            portraitBannerUrl: 'https://cdn.example.com/portrait.png',
          }),
        }),
      );

      const cleared = await service.update('h1', {
        tagline: '',
        portraitBannerUrl: null,
      });
      expect(cleared).toMatchObject({
        tagline: null,
        portraitBannerUrl: null,
      });
      expect(mockPrisma.hackathon.update).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          data: expect.objectContaining({
            tagline: null,
            portraitBannerUrl: null,
          }),
        }),
      );
    });

    // P1-2: 活动被取消时, 所有报名的审核结论必须作废
    it('活动状态变为 cancelled 时应重置所有报名的审核状态', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        title: 'AI Hack 2026',
        status: HackathonStatus.active,
        startDate: new Date('2026-08-01T00:00:00.000Z'),
        endDate: new Date('2026-08-15T00:00:00.000Z'),
        registerDeadline: null,
        submissionDeadline: null,
        minTeamSize: 1,
        maxTeamSize: 5,
      });
      mockPrisma.hackathon.update.mockResolvedValue({ id: 'h1', status: HackathonStatus.cancelled });
      mockPrisma.hackathonRegistration.updateMany.mockResolvedValue({ count: 3 });

      await service.update('h1', { status: HackathonStatus.cancelled });

      expect(mockPrisma.hackathonRegistration.updateMany).toHaveBeenCalledWith({
        where: { hackathonId: 'h1', deletedAt: null },
        data: {
          reviewStatus: ReviewStatus.pending,
          reviewNote: null,
          reviewedAt: null,
          reviewedById: null,
        },
      });
    });

    it('活动重新开放报名(从 cancelled 恢复)时同样重置审核状态', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        title: 'AI Hack 2026',
        status: HackathonStatus.cancelled,
        startDate: new Date('2026-08-01T00:00:00.000Z'),
        endDate: new Date('2026-08-15T00:00:00.000Z'),
        registerDeadline: null,
        submissionDeadline: null,
        minTeamSize: 1,
        maxTeamSize: 5,
      });
      mockPrisma.hackathon.update.mockResolvedValue({ id: 'h1', status: HackathonStatus.active });
      mockPrisma.hackathonRegistration.updateMany.mockResolvedValue({ count: 2 });

      await service.update('h1', { status: HackathonStatus.active });

      expect(mockPrisma.hackathonRegistration.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ reviewStatus: ReviewStatus.pending }),
        }),
      );
    });

    it('与取消/重开无关的状态变更不重置审核状态', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        title: 'AI Hack 2026',
        status: HackathonStatus.active,
        startDate: new Date('2026-08-01T00:00:00.000Z'),
        endDate: new Date('2026-08-15T00:00:00.000Z'),
        registerDeadline: null,
        submissionDeadline: null,
        minTeamSize: 1,
        maxTeamSize: 5,
      });
      mockPrisma.hackathon.update.mockResolvedValue({ id: 'h1', status: HackathonStatus.judging });

      await service.update('h1', { status: HackathonStatus.judging });

      expect(mockPrisma.hackathonRegistration.updateMany).not.toHaveBeenCalled();
    });
  });

  // ============================================================
  // delete — 报名数据保全守卫
  // ============================================================
  describe('delete', () => {
    it('报名记录即使已取消也应阻断删除(外键 Cascade 会连同答案快照一起清空)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.hackathonRegistration.count.mockResolvedValue(1);
      mockPrisma.team.count.mockResolvedValue(0);
      mockPrisma.submission.count.mockResolvedValue(0);

      await expect(service.delete('h1')).rejects.toThrow(/报名记录/);
      expect(mockPrisma.hackathon.delete).not.toHaveBeenCalled();
      // 关键: 查询不能带 status 过滤, 否则已取消的报名会被漏掉
      expect(mockPrisma.hackathonRegistration.count).toHaveBeenCalledWith({
        where: { hackathonId: 'h1' },
      });
    });

    it('没有任何报名/队伍/作品时应允许删除', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.hackathonRegistration.count.mockResolvedValue(0);
      mockPrisma.team.count.mockResolvedValue(0);
      mockPrisma.submission.count.mockResolvedValue(0);
      mockPrisma.hackathon.delete.mockResolvedValue({ id: 'h1' });

      await service.delete('h1');

      expect(mockPrisma.hackathon.delete).toHaveBeenCalledWith({ where: { id: 'h1' } });
      expect(mockAuditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'HACKATHON_DELETE', entityId: 'h1' }),
      );
    });

    it('存在队伍或作品时应拒绝删除', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.hackathonRegistration.count.mockResolvedValue(0);
      mockPrisma.team.count.mockResolvedValue(2);
      mockPrisma.submission.count.mockResolvedValue(1);

      await expect(service.delete('h1')).rejects.toThrow(/不能删除/);
      expect(mockPrisma.hackathon.delete).not.toHaveBeenCalled();
    });
  });

  // ============================================================
  // register — 状态机核心
  // ============================================================
  describe('register', () => {
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    it('首次报名应 create + 返 registration', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
        registerDeadline: null,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(null);
      mockPrisma.hackathonRegistration.create.mockResolvedValue({
        id: 'r1',
        hackathonId: 'h1',
        userId: 'u1',
        status: 'registered',
      });

      const result = await service.register('u1', 'h1');

      expect(result).toMatchObject({ id: 'r1', status: 'registered' });
      expect(mockPrisma.hackathonRegistration.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          hackathonId: 'h1',
          userId: 'u1',
          status: 'registered',
          reviewStatus: ReviewStatus.pending,
          answers: {},
        }),
      });
    });

    it('重复报名 (status=registered) 应幂等返现有记录, 不重复 create', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
        registerDeadline: null,
      });
      const existing = { id: 'r-existing', status: 'registered' };
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(existing);

      const result = await service.register('u1', 'h1');

      expect(result).toEqual(existing);
      expect(mockPrisma.hackathonRegistration.create).not.toHaveBeenCalled();
      expect(mockPrisma.hackathonRegistration.update).not.toHaveBeenCalled();
    });

    it('已取消再报名应 update 回 registered; 取消后重报必须重置审核状态为 pending (P1-2)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
        registerDeadline: null,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        id: 'r-old',
        status: 'cancelled',
        answers: {},
        formSnapshot: [],
        reviewStatus: ReviewStatus.approved,
      });
      mockPrisma.hackathonRegistration.update.mockResolvedValue({
        id: 'r-old',
        status: 'registered',
      });

      const result = await service.register('u1', 'h1');

      expect(result).toMatchObject({ id: 'r-old', status: 'registered' });
      const updateArg = mockPrisma.hackathonRegistration.update.mock.calls[0][0];
      expect(updateArg.data.status).toBe('registered');
      // 取消前已经 approved 也必须重新走审核, 不能直接沿用旧结论
      expect(updateArg.data.reviewStatus).toBe(ReviewStatus.pending);
      expect(updateArg.data.reviewedAt).toBeNull();
      expect(updateArg.data.reviewedById).toBeNull();
      expect(updateArg.data.deletedAt).toBeNull();
    });

    it('内容变化的重报应重置审核状态为 pending', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
        registerDeadline: null,
        registrationFields: [
          { id: 'f1', label: '介绍', type: 'text', required: true },
        ],
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        id: 'r-old',
        status: 'registered',
        answers: { f1: '旧答案' },
        formSnapshot: [{ id: 'f1', label: '介绍', type: 'text', required: true }],
        reviewStatus: ReviewStatus.approved,
      });
      mockPrisma.hackathonRegistration.update.mockResolvedValue({
        id: 'r-old',
        status: 'registered',
        reviewStatus: ReviewStatus.pending,
      });

      const result = await service.register('u1', 'h1', { f1: '新答案' });

      expect(result).toMatchObject({ reviewStatus: ReviewStatus.pending });
      expect(mockPrisma.hackathonRegistration.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            reviewStatus: ReviewStatus.pending,
            reviewNote: null,
            reviewedAt: null,
            reviewedById: null,
          }),
        }),
      );
    });

    it('内容未变的并发重报不应覆盖审核结论 (返回原记录, 不触发 update)', async () => {
      service = await buildService();
      const answers = { f1: '同一份答案' };
      const snapshot = [{ id: 'f1', label: '介绍', type: 'text', required: true }];
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
        registerDeadline: null,
        registrationFields: snapshot,
      });
      const existing = {
        id: 'r-reviewed',
        status: 'registered',
        answers,
        formSnapshot: snapshot,
        reviewStatus: ReviewStatus.approved,
      };
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(existing);

      const result = await service.register('u1', 'h1', answers);

      expect(result).toEqual(existing);
      expect(mockPrisma.hackathonRegistration.update).not.toHaveBeenCalled();
      expect(mockPrisma.hackathonRegistration.create).not.toHaveBeenCalled();
    });

    it('键序不同的相同答案应视为未变, 不重置审核', async () => {
      service = await buildService();
      const snapshot = [
        { id: 'f1', label: 'A', type: 'text', required: true },
        { id: 'f2', label: 'B', type: 'text', required: true },
      ];
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
        registerDeadline: null,
        registrationFields: snapshot,
      });
      const existing = {
        id: 'r-ordered',
        status: 'registered',
        answers: { f1: '1', f2: '2' },
        formSnapshot: snapshot,
        reviewStatus: ReviewStatus.approved,
      };
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(existing);

      const result = await service.register('u1', 'h1', { f2: '2', f1: '1' });

      expect(result).toEqual(existing);
      expect(mockPrisma.hackathonRegistration.update).not.toHaveBeenCalled();
    });

    it('已盖章 uploadedBy 的历史答案与客户端未盖章答案视为等价, 且不触碰存储校验', async () => {
      service = await buildService();
      const snapshot = [{ id: 'f_cv', label: '简历', type: 'file', required: true }];
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
        registerDeadline: null,
        registrationFields: snapshot,
      });
      const file = { key: 'hackathons/applications/files/h1/u1/x.pdf', name: 'x.pdf', size: 1, mimeType: 'application/pdf' };
      const existing = {
        id: 'r-stamped',
        status: 'registered',
        answers: { f_cv: { ...file, uploadedBy: 'u1' } },
        formSnapshot: snapshot,
        reviewStatus: ReviewStatus.approved,
      };
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(existing);
      mockUploads.verifyPrivateAttachment.mockImplementation(() => {
        throw new Error('storage unavailable');
      });

      const result = await service.register('u1', 'h1', { f_cv: file });

      expect(result).toEqual(existing);
      expect(mockPrisma.hackathonRegistration.update).not.toHaveBeenCalled();
    });

    it('并发首次报名撞 P2002 时返回已存在记录', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
        registerDeadline: null,
      });
      mockPrisma.hackathonRegistration.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'r-raced', status: 'registered' });
      mockPrisma.hackathonRegistration.create.mockRejectedValue(
        Object.assign(Object.create(Prisma.PrismaClientKnownRequestError.prototype), { code: 'P2002' }),
      );

      const result = await service.register('u1', 'h1');

      expect(result).toMatchObject({ id: 'r-raced' });
    });

    it('已取消的 hackathon 应抛 ForbiddenException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.cancelled,
        registerDeadline: null,
      });

      await expect(service.register('u1', 'h1')).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockPrisma.hackathonRegistration.create).not.toHaveBeenCalled();
    });

    it('评审中 (judging) 的 hackathon 应抛 ForbiddenException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.judging,
        registerDeadline: null,
      });

      await expect(service.register('u1', 'h1')).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockPrisma.hackathonRegistration.create).not.toHaveBeenCalled();
    });

    it('已结束 (finished) 的 hackathon 应抛 ForbiddenException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.finished,
        registerDeadline: null,
      });

      await expect(service.register('u1', 'h1')).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockPrisma.hackathonRegistration.create).not.toHaveBeenCalled();
    });

    it('registerDeadline 已过应抛 ForbiddenException (报名已截止)', async () => {
      service = await buildService();
      const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.active,
        registerDeadline: pastDate,
      });

      await expect(service.register('u1', 'h1')).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockPrisma.hackathonRegistration.create).not.toHaveBeenCalled();
    });

    it('registerDeadline 未到应放行 (active 状态可报)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.active,
        registerDeadline: futureDate,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(null);
      mockPrisma.hackathonRegistration.create.mockResolvedValue({ id: 'r1' });

      await expect(service.register('u1', 'h1')).resolves.toMatchObject({ id: 'r1' });
    });

    it('hackathon 不存在应抛 NotFoundException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue(null);

      await expect(service.register('u1', 'h-bad')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ============================================================
  // cancelRegistration
  // ============================================================
  describe('cancelRegistration', () => {
    it('已报名应成功取消 (status: registered → cancelled)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        id: 'r1',
        status: 'registered',
      });
      mockPrisma.hackathonRegistration.update.mockResolvedValue({
        id: 'r1',
        status: 'cancelled',
      });

      const result = await service.cancelRegistration('u1', 'h1');

      expect(result).toMatchObject({ status: 'cancelled' });
      expect(mockPrisma.hackathonRegistration.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: 'cancelled' },
        }),
      );
    });

    it('未报名应抛 BadRequestException (尚未报名)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(null);

      await expect(service.cancelRegistration('u1', 'h1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('已 cancelled 状态再取消应抛 BadRequestException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        id: 'r1',
        status: 'cancelled',
      });

      await expect(service.cancelRegistration('u1', 'h1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('所在队伍已有 submitted/under_review/winner 作品时应阻止取消报名', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        id: 'r1',
        status: 'registered',
      });
      mockPrisma.teamMember.findFirst.mockResolvedValue({
        id: 'tm-1',
        teamId: 't1',
        userId: 'u1',
        role: 'captain',
        team: { id: 't1', captainId: 'u1', members: [{ id: 'tm-1', userId: 'u1', role: 'captain' }] },
      });
      mockPrisma.submission.findFirst.mockResolvedValue({
        id: 's1',
        status: SubmissionStatus.submitted,
      });

      await expect(service.cancelRegistration('u1', 'h1')).rejects.toThrow(
        BadRequestException,
      );
      expect(mockPrisma.hackathonRegistration.update).not.toHaveBeenCalled();
      expect(mockPrisma.team.delete).not.toHaveBeenCalled();
    });

    it('作为唯一成员且未提交有效作品时，取消报名应删除空队伍', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        id: 'r1',
        status: 'registered',
      });
      mockPrisma.teamMember.findFirst.mockResolvedValue({
        id: 'tm-1',
        teamId: 't1',
        userId: 'u1',
        role: 'captain',
        team: { id: 't1', captainId: 'u1', members: [{ id: 'tm-1', userId: 'u1', role: 'captain' }] },
      });
      mockPrisma.submission.findFirst.mockResolvedValue(null);
      mockPrisma.hackathonRegistration.update.mockResolvedValue({ id: 'r1', status: 'cancelled' });

      await expect(service.cancelRegistration('u1', 'h1')).resolves.toMatchObject({ status: 'cancelled' });
      expect(mockPrisma.team.delete).toHaveBeenCalledWith({ where: { id: 't1' } });
      expect(mockPrisma.teamMember.delete).not.toHaveBeenCalled();
    });

    it('队长取消报名且队伍还有其他成员时，应移交队长给下一位成员并移除本人成员记录', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        id: 'r1',
        status: 'registered',
      });
      mockPrisma.teamMember.findFirst.mockResolvedValue({
        id: 'tm-1',
        teamId: 't1',
        userId: 'u1',
        role: 'captain',
        team: {
          id: 't1',
          captainId: 'u1',
          members: [
            { id: 'tm-1', userId: 'u1', role: 'captain' },
            { id: 'tm-2', userId: 'u2', role: 'member' },
            { id: 'tm-3', userId: 'u3', role: 'member' },
          ],
        },
      });
      mockPrisma.submission.findFirst.mockResolvedValue(null);
      mockPrisma.hackathonRegistration.update.mockResolvedValue({ id: 'r1', status: 'cancelled' });

      await service.cancelRegistration('u1', 'h1');

      expect(mockPrisma.teamMember.delete).toHaveBeenCalledWith({ where: { id: 'tm-1' } });
      expect(mockPrisma.teamMember.update).toHaveBeenCalledWith({
        where: { id: 'tm-2' },
        data: { role: 'captain' },
      });
      expect(mockPrisma.team.update).toHaveBeenCalledWith({
        where: { id: 't1' },
        data: { captainId: 'u2' },
      });
      expect(mockPrisma.team.delete).not.toHaveBeenCalled();
    });
  });

  // ============================================================
  // reviewRegistration
  // ============================================================
  describe('listRegistrations', () => {
    it('搜索时先按 answers JSON 文本取候选 id,再并入 OR 查询(string_contains 在 MySQL 无 path 不生效)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 'r1' }]);
      mockPrisma.hackathonRegistration.findMany.mockResolvedValue([{ id: 'r1' }]);
      mockPrisma.hackathonRegistration.count.mockResolvedValue(1);

      const result = await service.listRegistrations('h1', { search: 'QA验收学员' });

      expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledWith(
        expect.stringContaining('hackathon_registrations'),
        'h1',
        '%QA验收学员%',
      );
      expect(mockPrisma.hackathonRegistration.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.arrayContaining([
              { user: { name: { contains: 'QA验收学员' } } },
              { user: { email: { contains: 'QA验收学员' } } },
              { id: { in: ['r1'] } },
            ]),
          }),
        }),
      );
      expect(result).toMatchObject({ total: 1, page: 1, limit: 20 });
    });

    it('搜索关键词中的 LIKE 通配符(% _)应转义,避免注入成通配符', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.hackathonRegistration.findMany.mockResolvedValue([]);
      mockPrisma.hackathonRegistration.count.mockResolvedValue(0);

      await service.listRegistrations('h1', { search: '100%_匹配' });

      expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledWith(
        expect.any(String),
        'h1',
        '%100\\%\\_匹配%',
      );
    });

    it('无搜索词时不触发 answers 查询,按默认分页过滤', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.hackathonRegistration.findMany.mockResolvedValue([]);
      mockPrisma.hackathonRegistration.count.mockResolvedValue(0);

      await service.listRegistrations('h1', {});

      expect(mockPrisma.$queryRawUnsafe).not.toHaveBeenCalled();
      expect(mockPrisma.hackathonRegistration.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { hackathonId: 'h1', deletedAt: null, reviewStatus: undefined },
        }),
      );
    });
  });

  describe('reviewRegistration', () => {
    it('更新审核状态/备注并写审计 + 通知', async () => {
      service = await buildService();
      mockPrisma.hackathonRegistration.findFirst.mockResolvedValue({
        id: 'r1',
        hackathonId: 'h1',
        userId: 'u1',
      });
      mockPrisma.hackathonRegistration.update.mockResolvedValue({
        id: 'r1',
        userId: 'u1',
        reviewStatus: ReviewStatus.rejected,
      });
      mockPrisma.hackathon.findUnique.mockResolvedValue({ title: 'T' });

      const result = await service.reviewRegistration('h1', 'r1', {
        reviewStatus: ReviewStatus.rejected,
        reviewNote: '名额已满',
      } as any, 'admin-1');

      expect(result).toMatchObject({ reviewStatus: ReviewStatus.rejected });
      expect(mockPrisma.hackathonRegistration.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            reviewStatus: ReviewStatus.rejected,
            reviewNote: '名额已满',
            reviewedById: 'admin-1',
          }),
        }),
      );
      expect(mockAuditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'HACKATHON_REGISTRATION_REVIEW' }),
      );
      expect(mockNotifications.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'u1', type: 'hackathon' }),
      );
    });

    it('不带备注审核时应清空旧备注, 避免旧备注挂在新结论上', async () => {
      service = await buildService();
      mockPrisma.hackathonRegistration.findFirst.mockResolvedValue({
        id: 'r1',
        hackathonId: 'h1',
        userId: 'u1',
      });
      mockPrisma.hackathonRegistration.update.mockResolvedValue({ id: 'r1' });
      mockPrisma.hackathon.findUnique.mockResolvedValue({ title: 'T' });

      await service.reviewRegistration('h1', 'r1', {
        reviewStatus: ReviewStatus.approved,
      } as any, 'admin-1');

      const updateArg = mockPrisma.hackathonRegistration.update.mock.calls[0][0];
      expect(updateArg.data.reviewNote).toBeNull();
    });

    it('跨活动 registrationId 应抛 NotFoundException', async () => {
      service = await buildService();
      mockPrisma.hackathonRegistration.findFirst.mockResolvedValue(null);

      await expect(
        service.reviewRegistration('h1', 'r-other', {
          reviewStatus: ReviewStatus.approved,
        } as any, 'admin-1'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ============================================================
  // createTeam
  // ============================================================
  describe('createTeam', () => {
    it('应创建队伍 + captain teamMember (走 $transaction)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        id: 'r1',
        status: 'registered',
        reviewStatus: ReviewStatus.approved,
      });
      mockPrisma.team.findFirst.mockResolvedValue(null); // 无重名
      mockPrisma.teamMember.findFirst.mockResolvedValue(null); // 未加入其他队
      const team = { id: 't1', hackathonId: 'h1', name: 'Alpha', captainId: 'u1' };
      mockPrisma.team.create.mockResolvedValue(team);
      mockPrisma.teamMember.create.mockResolvedValue({
        teamId: 't1',
        userId: 'u1',
        role: 'captain',
      });
      mockPrisma.team.findUnique.mockResolvedValue({
        ...team,
        members: [{ teamId: 't1', userId: 'u1', role: 'captain' }],
      });

      const result = await service.createTeam('u1', 'h1', {
        name: 'Alpha',
        slogan: 'go',
      });

      expect(result).toMatchObject({ id: 't1', name: 'Alpha' });
      // $transaction 必须被调用
      expect(mockPrisma.$transaction).toHaveBeenCalled();
      // tx.team.create + tx.teamMember.create 都在 callback 里跑
      expect(mockPrisma.team.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            hackathonId: 'h1',
            name: 'Alpha',
            captainId: 'u1',
          }),
        }),
      );
      expect(mockPrisma.teamMember.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            teamId: 't1',
            userId: 'u1',
            role: 'captain',
          }),
        }),
      );
    });

    it('未报名该 hackathon 应抛 ForbiddenException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(null);

      await expect(
        service.createTeam('u1', 'h1', { name: 'Alpha' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('同 hackathon 已有同名队伍应抛 BadRequestException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        status: 'registered',
        reviewStatus: ReviewStatus.approved,
      });
      mockPrisma.team.findFirst.mockResolvedValue({ id: 't-other' });

      await expect(
        service.createTeam('u1', 'h1', { name: 'Alpha' }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ============================================================
  // joinTeam — 团队满员
  // ============================================================
  describe('joinTeam', () => {
    it('应成功加入队伍 (未满员)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
        maxTeamSize: 5,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        status: 'registered',
        reviewStatus: ReviewStatus.approved,
      });
      mockPrisma.team.findUnique.mockResolvedValue({
        id: 't1',
        hackathonId: 'h1',
        hackathon: { maxTeamSize: 5 },
        members: [
          { id: 'm1', userId: 'captain' },
          { id: 'm2', userId: 'other' },
        ],
      });
      mockPrisma.teamMember.findFirst.mockResolvedValue(null);
      mockPrisma.teamMember.create.mockResolvedValue({
        teamId: 't1',
        userId: 'u1',
        role: 'member',
      });

      const result = await service.joinTeam('u1', 'h1', 't1');

      expect(result).toMatchObject({ teamId: 't1', userId: 'u1', role: 'member' });
    });

    it('队伍满员 (members.length >= maxTeamSize) 应抛 ForbiddenException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
        maxTeamSize: 2,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        status: 'registered',
        reviewStatus: ReviewStatus.approved,
      });
      // 队里 2 人 + hackathon maxTeamSize=2 → 满
      mockPrisma.team.findUnique.mockResolvedValue({
        id: 't1',
        hackathonId: 'h1',
        hackathon: { maxTeamSize: 2 },
        members: [{ id: 'm1' }, { id: 'm2' }],
      });
      mockPrisma.teamMember.findFirst.mockResolvedValue(null);

      await expect(service.joinTeam('u1', 'h1', 't1')).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockPrisma.teamMember.create).not.toHaveBeenCalled();
    });

    it('已加入其他队伍应抛 BadRequestException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        status: 'registered',
        reviewStatus: ReviewStatus.approved,
      });
      mockPrisma.team.findUnique.mockResolvedValue({
        id: 't1',
        hackathonId: 'h1',
        hackathon: { maxTeamSize: 5 },
        members: [],
      });
      mockPrisma.teamMember.findFirst.mockResolvedValue({ id: 'm-existing' });

      await expect(service.joinTeam('u1', 'h1', 't1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('team 不属于该 hackathon 应抛 NotFoundException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        status: 'registered',
        reviewStatus: ReviewStatus.approved,
      });
      mockPrisma.team.findUnique.mockResolvedValue({
        id: 't1',
        hackathonId: 'h-OTHER', // 跨 hackathon
        hackathon: { maxTeamSize: 5 },
        members: [],
      });

      await expect(service.joinTeam('u1', 'h1', 't1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ============================================================
  // judgeSubmission
  // ============================================================
  describe('judgeSubmission', () => {
    it('应更新 score / feedback / status', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.judging,
      });
      mockPrisma.submission.findFirst.mockResolvedValue({
        id: 's1',
        hackathonId: 'h1',
        status: SubmissionStatus.submitted,
      });
      mockPrisma.submission.update.mockResolvedValue({
        id: 's1',
        score: 88,
        feedback: 'good',
        status: SubmissionStatus.under_review,
      });

      const result = await service.judgeSubmission('h1', 's1', {
        score: 88,
        feedback: 'good',
      }, 'judge-1', UserRole.instructor);

      expect(result).toMatchObject({ score: 88, status: SubmissionStatus.under_review });
      expect(mockPrisma.submission.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 's1' },
          data: expect.objectContaining({
            score: 88,
            feedback: 'good',
            status: SubmissionStatus.under_review,
          }),
        }),
      );
    });

    it('score 序列化: Prisma Decimal(字符串形式) 出口转 number', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.judging,
      });
      mockPrisma.submission.findFirst.mockResolvedValue({ id: 's1' });
      // 模拟 Prisma Decimal 的 JSON 形态 (DB Decimal(5,2) → "88.50")
      mockPrisma.submission.update.mockResolvedValue({
        id: 's1',
        score: '88.50',
        feedback: 'good',
        status: SubmissionStatus.under_review,
      });

      const result = await service.judgeSubmission('h1', 's1', { score: 88 }, 'judge-1', UserRole.instructor);

      expect(typeof result.score).toBe('number');
      expect(result.score).toBe(88.5);
    });

    it('submission 不存在应抛 NotFoundException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.judging,
      });
      mockPrisma.submission.findFirst.mockResolvedValue(null);

      await expect(
        service.judgeSubmission('h1', 's-bad', { score: 50 }, 'judge-1', UserRole.instructor),
      ).rejects.toThrow(NotFoundException);
      expect(mockPrisma.submission.update).not.toHaveBeenCalled();
    });

    // P1-3: 评审链路补上权限校验(评委 / admin)
    it('非该活动评委应被拒绝(Forbidden)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', status: HackathonStatus.judging });
      mockPrisma.judge.findFirst.mockResolvedValue(null);

      await expect(
        service.judgeSubmission('h1', 's1', { score: 88 }, 'random-user', UserRole.student),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.submission.update).not.toHaveBeenCalled();
    });

    it('拿不到评审人身份时应拒绝(fail-closed)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', status: HackathonStatus.judging });

      await expect(
        service.judgeSubmission('h1', 's1', { score: 88 }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.submission.update).not.toHaveBeenCalled();
    });

    it('admin 无需是评委也可评审', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', status: HackathonStatus.judging });
      mockPrisma.submission.findFirst.mockResolvedValue({ id: 's1', hackathonId: 'h1' });
      mockPrisma.submission.update.mockResolvedValue({ id: 's1', score: 90, status: SubmissionStatus.under_review });

      await expect(
        service.judgeSubmission('h1', 's1', { score: 90 }, 'admin-1', UserRole.admin),
      ).resolves.toMatchObject({ score: 90 });
      expect(mockPrisma.judge.findFirst).not.toHaveBeenCalled();
    });

    // P1-3: 评审结果触发黑客松证书签发
    it('评审为 winner 时应签发黑客松证书并通知获奖人', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', title: 'AI Hackathon', status: HackathonStatus.judging });
      mockPrisma.submission.findFirst.mockResolvedValue({
        id: 's1',
        hackathonId: 'h1',
        userId: 'u1',
        teamId: null,
      });
      mockPrisma.submission.update.mockResolvedValue({
        id: 's1',
        score: 95,
        status: SubmissionStatus.winner,
      });

      await service.judgeSubmission(
        'h1',
        's1',
        { score: 95, status: SubmissionStatus.winner },
        'judge-1',
        UserRole.instructor,
      );

      expect(mockCertificates.issueCertificate).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'u1',
          type: 'hackathon',
          refId: 'h1',
        }),
      );
      expect(mockNotifications.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'u1', type: 'hackathon' }),
      );
    });

    it('未获奖(under_review)不发证书', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', title: 'AI Hackathon', status: HackathonStatus.judging });
      mockPrisma.submission.findFirst.mockResolvedValue({ id: 's1', hackathonId: 'h1', userId: 'u1' });
      mockPrisma.submission.update.mockResolvedValue({ id: 's1', score: 40, status: SubmissionStatus.under_review });

      await service.judgeSubmission(
        'h1',
        's1',
        { score: 40, status: SubmissionStatus.under_review },
        'judge-1',
        UserRole.instructor,
      );

      expect(mockCertificates.issueCertificate).not.toHaveBeenCalled();
    });

    it('已存在有效获奖证书时，重新评审 winner 调分不重复发送获奖通知 (P1-5)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', title: 'AI Hackathon', status: HackathonStatus.judging });
      mockPrisma.submission.findFirst.mockResolvedValue({
        id: 's1',
        hackathonId: 'h1',
        userId: 'u1',
        teamId: null,
      });
      mockPrisma.submission.update.mockResolvedValue({
        id: 's1',
        score: 98,
        status: SubmissionStatus.winner,
      });
      mockPrisma.certificate.findUnique.mockResolvedValue({
        id: 'cert-1',
        revokedAt: null,
      });
      mockCertificates.issueCertificate.mockResolvedValue({
        id: 'cert-1',
        revokedAt: null,
      });

      await service.judgeSubmission(
        'h1',
        's1',
        { score: 98, feedback: 'updated score', status: SubmissionStatus.winner },
        'judge-1',
        UserRole.instructor,
      );

      expect(mockCertificates.issueCertificate).toHaveBeenCalledTimes(1);
      expect(mockNotifications.create).not.toHaveBeenCalled();
    });
  });

  // ============================================================
  // P0-01: 自评自封 winner —— 既是参赛者又是评委, 不能评审自己的作品
  // ============================================================
  describe('judgeSubmission — P0-01 自评自封拦截', () => {
    const judging = () => {
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        title: 'AI Hackathon',
        status: HackathonStatus.judging,
      });
      // 该用户是本活动评委(角色判定通过), 但同时是参赛者
      mockPrisma.judge.findFirst.mockResolvedValue({ id: 'judge-1' });
    };

    it('评审人就是作品作者时: 403, 不写库, 不发证书', async () => {
      service = await buildService();
      judging();
      mockPrisma.submission.findFirst.mockResolvedValue({
        id: 's1',
        hackathonId: 'h1',
        userId: 'judge-1', // ← 评审人 = 作者
        teamId: null,
      });

      await expect(
        service.judgeSubmission(
          'h1',
          's1',
          { score: 100, status: SubmissionStatus.winner },
          'judge-1',
          UserRole.instructor,
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(mockPrisma.submission.update).not.toHaveBeenCalled();
      expect(mockCertificates.issueCertificate).not.toHaveBeenCalled();
      expect(mockNotifications.create).not.toHaveBeenCalled();
    });

    it('评审人是同队队友时: 403, 不写库, 不发证书', async () => {
      service = await buildService();
      judging();
      mockPrisma.submission.findFirst.mockResolvedValue({
        id: 's1',
        hackathonId: 'h1',
        userId: 'u1', // 作者是队友
        teamId: 't1',
      });
      // 评审人是该队伍成员
      mockPrisma.teamMember.findFirst.mockResolvedValue({ id: 'tm-1' });

      await expect(
        service.judgeSubmission(
          'h1',
          's1',
          { score: 100, status: SubmissionStatus.winner },
          'judge-1',
          UserRole.instructor,
        ),
      ).rejects.toThrow(ForbiddenException);

      // 队友判定必须限定在"该作品的队伍"上
      expect(mockPrisma.teamMember.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { teamId: 't1', userId: 'judge-1' },
        }),
      );
      expect(mockPrisma.submission.update).not.toHaveBeenCalled();
      expect(mockCertificates.issueCertificate).not.toHaveBeenCalled();
    });

    it('admin 同时是参赛者时同样不能自评(利益冲突)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        title: 'AI Hackathon',
        status: HackathonStatus.judging,
      });
      mockPrisma.submission.findFirst.mockResolvedValue({
        id: 's1',
        hackathonId: 'h1',
        userId: 'admin-1',
        teamId: null,
      });

      await expect(
        service.judgeSubmission(
          'h1',
          's1',
          { score: 100, status: SubmissionStatus.winner },
          'admin-1',
          UserRole.admin,
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(mockPrisma.submission.update).not.toHaveBeenCalled();
      expect(mockCertificates.issueCertificate).not.toHaveBeenCalled();
    });

    it('非参赛者的评委仍可正常评审(不误伤)', async () => {
      service = await buildService();
      judging();
      mockPrisma.submission.findFirst.mockResolvedValue({
        id: 's1',
        hackathonId: 'h1',
        userId: 'u1',
        teamId: 't1',
      });
      // 评审人不在该队伍里
      mockPrisma.teamMember.findFirst.mockResolvedValue(null);
      mockPrisma.submission.update.mockResolvedValue({
        id: 's1',
        score: 88,
        status: SubmissionStatus.under_review,
      });

      await expect(
        service.judgeSubmission('h1', 's1', { score: 88 }, 'judge-1', UserRole.instructor),
      ).resolves.toMatchObject({ score: 88 });
      expect(mockPrisma.submission.update).toHaveBeenCalled();
    });

    it('作品不存在时仍按 404 收口(不因新增的作品查询而提前泄露)', async () => {
      service = await buildService();
      judging();
      mockPrisma.submission.findFirst.mockResolvedValue(null);

      await expect(
        service.judgeSubmission('h1', 's-missing', { score: 50 }, 'judge-1', UserRole.instructor),
      ).rejects.toThrow(NotFoundException);
      expect(mockPrisma.submission.update).not.toHaveBeenCalled();
    });
  });

  // ============================================================
  // P2-03: GET /hackathons/:id/teams 匿名可达, 不得泄露成员姓名/头像
  // ============================================================
  describe('getTeams — P2-03 匿名 PII 收窄', () => {
    it('匿名访问只返回最小字段(队伍 id / 名称 / 人数), 不含成员姓名与头像', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.team.findMany.mockResolvedValue([
        {
          id: 't1',
          hackathonId: 'h1',
          name: '队伍 A',
          slogan: null,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          _count: { members: 3 },
        },
      ]);

      const result = await service.getTeams('h1');

      // 非 PII 字段照常返回(与登录分支同构), 成员明细仍不下发。
      expect(result).toEqual([
        {
          id: 't1',
          hackathonId: 'h1',
          name: '队伍 A',
          slogan: null,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          memberCount: 3,
          captainId: null,
          members: [],
        },
      ]);
      // 匿名分支连成员明细都不查
      const args = mockPrisma.team.findMany.mock.calls[0][0];
      expect(args.select.members).toBeUndefined();
      expect(args.select._count).toEqual({ select: { members: true } });
    });

    it('已登录用户按原有结构返回(成员明细 + 姓名头像)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.team.findMany.mockResolvedValue([
        {
          id: 't1',
          hackathonId: 'h1',
          name: '队伍 A',
          slogan: '冲',
          captainId: 'u1',
          createdAt: new Date(),
          members: [
            {
              id: 'tm-1',
              teamId: 't1',
              userId: 'u1',
              role: 'captain',
              user: { id: 'u1', name: '张三', avatarUrl: 'https://x/a.png' },
            },
          ],
          _count: { submissions: 1 },
        },
      ]);

      const result = await service.getTeams('h1', 'u1');

      expect(result[0].members[0].user.name).toBe('张三');
      expect(result[0].members[0].user.avatarUrl).toBe('https://x/a.png');
      expect(result[0].memberCount).toBe(1);
      expect(result[0].captainId).toBe('u1');
    });
  });

  // ============================================================
  // submissions — P0-2 状态与越权编辑拦截
  // ============================================================
  describe('submissions (P0-2)', () => {
    const openHackathon = () => ({
      id: 'h1',
      status: HackathonStatus.active,
      startDate: new Date(Date.now() - 86_400_000),
      endDate: new Date(Date.now() + 86_400_000),
      submissionDeadline: null,
    });

    it('DTO 仅允许 draft 与 submitted，拒绝 winner/under_review/rejected', async () => {
      for (const forbiddenStatus of [
        SubmissionStatus.winner,
        SubmissionStatus.under_review,
        SubmissionStatus.rejected,
      ]) {
        const createDto = plainToInstance(CreateSubmissionDto, {
          title: 'My App',
          description: 'Desc',
          status: forbiddenStatus,
        });
        const updateDto = plainToInstance(UpdateSubmissionDto, {
          status: forbiddenStatus,
        });
        expect((await validate(createDto)).length).toBeGreaterThan(0);
        expect((await validate(updateDto)).length).toBeGreaterThan(0);
      }

      const validCreate = plainToInstance(CreateSubmissionDto, {
        title: 'My App',
        description: 'Desc',
        status: SubmissionStatus.submitted,
      });
      const validUpdate = plainToInstance(UpdateSubmissionDto, {
        status: SubmissionStatus.draft,
      });
      expect(await validate(validCreate)).toHaveLength(0);
      expect(await validate(validUpdate)).toHaveLength(0);
    });

    it('createSubmission 直接传入 winner/under_review/rejected 时应抛 ForbiddenException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue(openHackathon());
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        status: 'registered',
        reviewStatus: ReviewStatus.approved,
      });

      await expect(
        service.createSubmission('u1', 'h1', {
          title: 'Cheat',
          description: 'Desc',
          status: SubmissionStatus.winner,
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.submission.create).not.toHaveBeenCalled();
    });

    it('updateSubmission 必须校验报名审核已通过，未通过/已取消应抛 ForbiddenException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue(openHackathon());
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        status: 'registered',
        reviewStatus: ReviewStatus.pending,
      });

      await expect(
        service.updateSubmission('u1', 'h1', 's1', { title: 'Updated' }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.submission.findFirst).not.toHaveBeenCalled();
    });

    it('updateSubmission 对已进入评审或已有结果的作品应抛 ForbiddenException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue(openHackathon());
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        status: 'registered',
        reviewStatus: ReviewStatus.approved,
      });

      for (const lockedStatus of [
        SubmissionStatus.under_review,
        SubmissionStatus.winner,
        SubmissionStatus.rejected,
      ]) {
        mockPrisma.submission.findFirst.mockResolvedValueOnce({
          id: 's1',
          hackathonId: 'h1',
          userId: 'u1',
          title: 'T',
          description: 'D',
          status: lockedStatus,
        });
        await expect(
          service.updateSubmission('u1', 'h1', 's1', { title: 'Tamper' }),
        ).rejects.toThrow('作品已进入评审或已有结果，无法修改');
      }
      expect(mockPrisma.submission.update).not.toHaveBeenCalled();
    });

    it('updateSubmission 直接传入 winner 状态时应抛 ForbiddenException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue(openHackathon());
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        status: 'registered',
        reviewStatus: ReviewStatus.approved,
      });

      await expect(
        service.updateSubmission('u1', 'h1', 's1', { status: SubmissionStatus.winner }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.submission.update).not.toHaveBeenCalled();
    });
  });

  // ============================================================
  // invitations
  // ============================================================
  describe('invitations', () => {
    it('未开启人员邀请的黑客松拒绝生成邀请', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h-closed-invite',
        title: '仅公开活动',
        status: HackathonStatus.upcoming,
        allowInvitations: false,
      });

      await expect(service.createInvitation('u1', 'h-closed-invite', {})).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('未指定邮箱时生成可复用分享链接，重复调用返回同一链接', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        title: 'RAG 黑客松',
        status: HackathonStatus.upcoming,
        allowInvitations: true,
      });
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'u1',
        name: 'Alice',
        email: 'alice@example.com',
      });
      mockPrisma.hackathonInvitation.findFirst.mockResolvedValueOnce(null);
      mockPrisma.hackathonInvitation.create.mockResolvedValueOnce({
        id: 'inv-link',
        hackathonId: 'h1',
        inviterId: 'u1',
        inviteeEmail: null,
        token: 'tok-1',
        status: 'pending',
      });

      const first = await service.createInvitation('u1', 'h1', {});
      expect(first.token).toBe('tok-1');

      mockPrisma.hackathonInvitation.findFirst.mockResolvedValueOnce(first);
      const second = await service.createInvitation('u1', 'h1', {});
      expect(second.id).toBe('inv-link');
      expect(mockPrisma.hackathonInvitation.create).toHaveBeenCalledTimes(1);
    });

    it('邮件邀请：规范化邮箱、不能邀请自己、存在站内用户时发送通知', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        title: 'Agent 黑客松',
        status: HackathonStatus.upcoming,
        allowInvitations: true,
      });
      mockPrisma.user.findUnique
        .mockResolvedValueOnce({ id: 'u1', name: 'Alice', email: 'alice@example.com' })
        .mockResolvedValueOnce({ id: 'u1', name: 'Alice', email: 'alice@example.com' })
        .mockResolvedValueOnce({ id: 'u2', name: 'Bob', email: 'bob@example.com' });

      await expect(
        service.createInvitation('u1', 'h1', { inviteeEmail: ' ALICE@example.com ' }),
      ).rejects.toThrow(BadRequestException);

      mockPrisma.hackathonInvitation.findFirst.mockResolvedValue(null);
      mockPrisma.hackathonInvitation.create.mockResolvedValue({
        id: 'inv-email',
        hackathonId: 'h1',
        inviterId: 'u1',
        inviteeEmail: 'bob@example.com',
        inviteeUserId: 'u2',
        token: 'tok-bob',
        status: 'pending',
      });

      const created = await service.createInvitation('u1', 'h1', {
        inviteeEmail: ' BOB@Example.com ',
        message: '一起来参加！',
      });

      expect(created.id).toBe('inv-email');
      expect(mockNotifications.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'u2',
          type: 'hackathon',
          linkUrl: '/hackathons/h1?invite=tok-bob',
        }),
      );
    });

    it('撤销邀请：仅创建者或管理员可撤销', async () => {
      service = await buildService();
      mockPrisma.hackathonInvitation.findFirst.mockResolvedValue({
        id: 'inv-1',
        hackathonId: 'h1',
        inviterId: 'u1',
        status: 'pending',
      });

      await expect(
        service.revokeInvitation('h1', 'inv-1', 'u2', false),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.hackathonInvitation.update.mockResolvedValue({
        id: 'inv-1',
        status: 'revoked',
      });
      const revoked = await service.revokeInvitation('h1', 'inv-1', 'u1', false);
      expect(revoked.status).toBe('revoked');
    });

    it('报名成功后自动接受邀请并按活动配置发放积分奖励（遵守人数上限）', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique
        .mockResolvedValueOnce({
          id: 'h1',
          title: 'RAG 黑客松',
          status: HackathonStatus.upcoming,
          registrationMode: 'internal',
          registrationFields: [],
          registerDeadline: null,
        })
        .mockResolvedValueOnce({
          allowInvitations: true,
          inviteRewardEnabled: true,
          inviteRewardPoints: 50,
          inviteRewardMaxCount: 5,
        });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(null);
      mockPrisma.hackathonRegistration.create.mockResolvedValue({
        id: 'reg-1',
        hackathonId: 'h1',
        userId: 'u2',
        status: 'registered',
      });
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'u2',
        name: 'Bob',
        email: 'bob@example.com',
      });
      mockPrisma.hackathonInvitation.findMany.mockResolvedValue([
        {
          id: 'inv-email',
          hackathonId: 'h1',
          inviterId: 'u1',
          inviteeEmail: 'bob@example.com',
          message: '快来',
          status: 'pending',
        },
        {
          id: 'inv-link',
          hackathonId: 'h1',
          inviterId: 'u3',
          inviteeEmail: null,
          message: null,
          status: 'pending',
        },
      ]);
      mockPrisma.hackathonInvitation.findFirst.mockResolvedValue(null);
      mockPrisma.hackathonInvitation.count.mockResolvedValueOnce(1).mockResolvedValueOnce(5);
      mockPrisma.hackathonInvitation.update.mockResolvedValue({ id: 'inv-email', status: 'accepted' });
      mockPrisma.hackathonInvitation.create.mockResolvedValue({ id: 'inv-link-accepted', status: 'accepted' });

      await service.register('u2', 'h1', {}, 'share-tok');

      expect(mockPrisma.hackathonInvitation.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'inv-email' },
          data: expect.objectContaining({ status: 'accepted', inviteeUserId: 'u2' }),
        }),
      );
      expect(mockPrisma.hackathonInvitation.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            hackathonId: 'h1',
            inviterId: 'u3',
            inviteeUserId: 'u2',
            status: 'accepted',
          }),
        }),
      );
      // u1 已奖励 1 < 上限 5，获 50 积分；u3 已达上限 5，不再发放积分
      expect(mockPoints.award).toHaveBeenCalledTimes(1);
      expect(mockPoints.award).toHaveBeenCalledWith(
        'u1',
        50,
        '邀请好友报名黑客松「RAG 黑客松」',
        'hackathon_invite',
        'inv-email',
      );
      expect(mockNotifications.create).toHaveBeenCalledTimes(2);
    });

    it('非管理员创建或查询自己的邀请时应剥离 inviteeUser 防止用户枚举，管理员 scope=all 保留完整信息 (P1-3)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        title: 'Agent 黑客松',
        status: HackathonStatus.upcoming,
        allowInvitations: true,
      });
      mockPrisma.user.findUnique
        .mockResolvedValueOnce({ id: 'u1', name: 'Alice', email: 'alice@example.com' })
        .mockResolvedValueOnce({ id: 'u2', name: 'Bob', email: 'bob@example.com' });
      mockPrisma.hackathonInvitation.findFirst.mockResolvedValue(null);
      mockPrisma.hackathonInvitation.create.mockResolvedValue({
        id: 'inv-email',
        hackathonId: 'h1',
        inviterId: 'u1',
        inviteeEmail: 'bob@example.com',
        inviteeName: null,
        inviteeUserId: 'u2',
        inviteeUser: { id: 'u2', name: 'Bob', email: 'bob@example.com', avatarUrl: null },
        token: 'tok-bob',
        status: 'pending',
        createdAt: new Date(),
      });

      const created = await service.createInvitation('u1', 'h1', {
        inviteeEmail: 'bob@example.com',
      });
      expect(created).not.toHaveProperty('inviteeUser');
      expect(created).not.toHaveProperty('inviteeUserId');
      expect(created.inviteeEmail).toBe('bob@example.com');
      expect(mockPrisma.hackathonInvitation.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ inviteeName: null }),
        }),
      );

      mockPrisma.hackathonInvitation.findMany.mockResolvedValueOnce([
        {
          id: 'inv-1',
          inviteeEmail: 'bob@example.com',
          inviteeUserId: 'u2',
          inviteeUser: { id: 'u2', name: 'Bob', email: 'bob@example.com', avatarUrl: 'a.png' },
          token: 'tok-bob',
          status: 'pending',
          createdAt: new Date(),
        },
      ]);
      const nonAdminList = await service.listInvitations('h1', 'u1', false);
      expect(nonAdminList[0]).not.toHaveProperty('inviteeUser');
      expect(nonAdminList[0]).not.toHaveProperty('inviteeUserId');
      expect(nonAdminList[0].inviteeEmail).toBe('bob@example.com');

      mockPrisma.hackathonInvitation.findMany.mockResolvedValueOnce([
        {
          id: 'inv-1',
          inviteeEmail: 'bob@example.com',
          inviteeUserId: 'u2',
          inviteeUser: { id: 'u2', name: 'Bob', email: 'bob@example.com', avatarUrl: 'a.png' },
          token: 'tok-bob',
          status: 'pending',
          createdAt: new Date(),
        },
      ]);
      const adminList = await service.listInvitations('h1', 'admin-1', true, 'all');
      expect(adminList[0].inviteeUser).toEqual({
        id: 'u2',
        name: 'Bob',
        email: 'bob@example.com',
        avatarUrl: 'a.png',
      });
    });

    it('通过 token 报名时若邀请已绑定不同邮箱，不得劫持接受他人邀请 (P1-3)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique
        .mockResolvedValueOnce({
          id: 'h1',
          title: 'RAG 黑客松',
          status: HackathonStatus.upcoming,
          registrationMode: 'internal',
          registrationFields: [],
          registerDeadline: null,
        })
        .mockResolvedValueOnce({
          allowInvitations: true,
          inviteRewardEnabled: true,
          inviteRewardPoints: 50,
          inviteRewardMaxCount: 5,
        });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(null);
      mockPrisma.hackathonRegistration.create.mockResolvedValue({
        id: 'reg-eve',
        hackathonId: 'h1',
        userId: 'u-eve',
        status: 'registered',
      });
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'u-eve',
        name: 'Eve',
        email: 'eve@example.com',
      });
      mockPrisma.hackathonInvitation.findMany.mockResolvedValue([
        {
          id: 'inv-for-bob',
          hackathonId: 'h1',
          inviterId: 'u1',
          inviteeEmail: 'bob@example.com',
          inviteeUserId: null,
          token: 'tok-bob',
          status: 'pending',
        },
      ]);

      await service.register('u-eve', 'h1', {}, 'tok-bob');

      expect(mockPrisma.hackathonInvitation.update).not.toHaveBeenCalled();
      expect(mockPoints.award).not.toHaveBeenCalled();
      expect(mockNotifications.create).not.toHaveBeenCalled();
    });
  });

  // ============================================================
  // 报名统计 / 邀请统计 —— 前后台口径一致性回归
  //
  // 这两个方法是新加的统计端点的落地实现, 它们存在的唯一理由是:
  //   ① getRegistrationSummary —— 后台「报名审核 (N)」的 N 不能取自分页列表的
  //      items.length(默认 limit=20 / 后台 PAGE_SIZE=50)。报名超过一页时,
  //      后台会停在 20/50 而前台显示真实人数 → 管理员误判报名数据丢失。
  //      active 必须与前台 hackathon._count.registrations 同条件(status='registered')。
  //   ② getInvitationSummary —— 邀请记录条数 ≠ 邀请人数(通用分享链接被接受时,
  //      会给每位受邀者新建一条 accepted 记录)。invitees 才是真正的
  //      「邀请成功人数」= 已接受且 inviteeUserId 非空的**去重用户数**。
  // ============================================================
  describe('getRegistrationSummary — 报名统计口径(缺陷①的回归)', () => {
    it('active/cancelled/total 分组计数正确: 已取消的记录仍计入 total 但不计入 active', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', title: 'RAG 黑客松' });

      // 数据集: 3 条有效报名 + 2 条已取消(记录仍在库里, 带 answers/formSnapshot)
      // 审核状态分布: pending 2 / approved 1 / waitlisted 1 / rejected 1
      const counts: Record<string, number> = {
        total: 5,
        registered: 3,
        cancelled: 2,
        pending: 2,
        approved: 1,
        waitlisted: 1,
        rejected: 1,
      };
      mockPrisma.hackathonRegistration.count.mockImplementation(async ({ where }: any) => {
        if (where.reviewStatus) return counts[where.reviewStatus] ?? 0;
        if (where.status) return counts[where.status] ?? 0;
        return counts.total;
      });

      const summary = await service.getRegistrationSummary('h1');

      expect(summary).toEqual({
        total: 5,
        active: 3,
        cancelled: 2,
        pending: 2,
        approved: 1,
        waitlisted: 1,
        rejected: 1,
      });
      // 核心口径: 用户取消报名只是把 status 改成 cancelled, 记录不删
      // (外键 Cascade 会连带清空 answers/formSnapshot), 所以 total 必须含已取消,
      // active 必须不含 —— 否则「取消」会被当成「数据丢失」。
      expect(summary.total).toBe(summary.active + summary.cancelled);
      expect(summary.active).toBe(3); // active 只数 status=registered 的记录
      expect(summary.cancelled).toBe(2); // 已取消的记录仍应被统计到
    });

    it('active 的查询条件必须与前台 _count.registrations 一致(status=registered), 统计不能走分页列表', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', title: 'RAG 黑客松' });
      mockPrisma.hackathonRegistration.count.mockResolvedValue(0);

      await service.getRegistrationSummary('h1');

      // active 必须用 status='registered' —— 前台详情页的 _count.registrations
      // 用的就是同一个条件(status: 'registered'), 两边不同条件就会再次对不上。
      expect(mockPrisma.hackathonRegistration.count).toHaveBeenCalledWith({
        where: { hackathonId: 'h1', status: 'registered' },
      });
      expect(mockPrisma.hackathonRegistration.count).toHaveBeenCalledWith({
        where: { hackathonId: 'h1', status: 'cancelled' },
      });
      // 统计必须走 count, 不能复用分页列表(findMany + skip/take)——
      // 那正是「报名超过 20/50 人时后台数字停在当前页条数」的根因。
      expect(mockPrisma.hackathonRegistration.findMany).not.toHaveBeenCalled();
      // count 查询不允许带分页参数(有人用 count + take 来"省事"会静默截断)
      for (const call of mockPrisma.hackathonRegistration.count.mock.calls) {
        expect(call[0]).not.toHaveProperty('take');
        expect(call[0]).not.toHaveProperty('skip');
      }
    });

    it('报名数超过一页(>50)时, 统计仍返回真实总数, 不受后台列表分页影响', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', title: '大数据黑客松' });

      // 137 条报名: 120 有效 + 17 已取消 —— 远超后台列表的 PAGE_SIZE=50
      mockPrisma.hackathonRegistration.count.mockImplementation(async ({ where }: any) => {
        if (where.status === 'registered') return 120;
        if (where.status === 'cancelled') return 17;
        if (where.reviewStatus === 'pending') return 130;
        if (where.reviewStatus === 'approved') return 7;
        if (where.reviewStatus) return 0;
        // 既没有 status 也没有 reviewStatus 的那条 = 总记录数
        return 137;
      });

      const summary = await service.getRegistrationSummary('h1');

      expect(summary.total).toBe(137); // 总记录数必须是真实的 137, 不是当前页条数
      expect(summary.active).toBe(120); // 有效报名数必须是真实的 120
      expect(summary.cancelled).toBe(17);
      expect(summary.active + summary.cancelled).toBe(summary.total); // total 恒等于 active + cancelled
    });
  });

  describe('getInvitationSummary — 邀请统计口径(缺陷②的回归)', () => {
    it('invitees 是去重用户数(同一 userId 多条 accepted 只算 1 人), awardedPoints 是求和, 通用链接不计进 invitees', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', title: 'RAG 黑客松' });

      // 记录集:
      //   inv-1 通用分享链接 (pending, inviteeEmail=null, inviteeUserId=null)
      //   inv-2 受邀者 B 的 accepted 记录 (inviteeUserId=u-b, 已发 50 积分)
      //   inv-3 同一位受邀者 B 的另一条 accepted 记录 (inviteeUserId=u-b, 未发奖) ← 去重陷阱
      //   inv-4 受邀者 C 的 accepted 记录 (inviteeUserId=u-c, 已发 30 积分)
      //   inv-5 已撤销的记录 (revoked)
      mockPrisma.hackathonInvitation.count.mockImplementation(async ({ where }: any) => {
        if (where.inviteeEmail === null) return 1; // shareLinks: 通用链接
        if (where.status?.not === 'revoked') return 4; // total: inv-1..inv-4
        if (where.status === 'accepted') return 3; // inv-2/3/4
        if (where.status === 'pending') return 1; // inv-1
        if (where.status === 'revoked') return 1; // inv-5
        if (where.rewardPointsAwarded?.gt === 0) return 2; // rewarded: inv-2/inv-4
        return 0;
      });
      mockPrisma.hackathonInvitation.findMany.mockImplementation(async ({ where }: any) => {
        if (where.rewardPointsAwarded) {
          return [{ rewardPointsAwarded: 50 }, { rewardPointsAwarded: 30 }];
        }
        // inviteeRows: accepted 且 inviteeUserId 非空 —— 通用链接(inv-1)不在这里
        return [{ inviteeUserId: 'u-b' }, { inviteeUserId: 'u-b' }, { inviteeUserId: 'u-c' }];
      });

      const summary = await service.getInvitationSummary('h1', 'admin-1', true, 'all');

      // 核心口径: 邀请成功人数 = 去重用户数(u-b 有两条 accepted, 只算 1 人) = 2
      expect(summary.invitees).toBe(2); // invitees 必须是去重用户数, 同一 userId 多条 accepted 只算 1 人
      // 记录条数口径与人数口径必须分开, 后台才不会再把「记录数」当「人数」
      expect(summary.accepted).toBe(3); // accepted 是记录条数(3 条), 不是人数
      expect(summary.total).toBe(4); // total 是未撤销的记录条数
      expect(summary.pending).toBe(1); // 通用分享链接本身仍是 pending
      expect(summary.revoked).toBe(1);
      expect(summary.shareLinks).toBe(1); // 通用分享链接记 1 条
      expect(summary.rewarded).toBe(2); // 发过奖励的记录数
      expect(summary.awardedPoints).toBe(80); // awardedPoints 是各条已发积分的求和(50+30)
      expect(summary.total).toBeGreaterThanOrEqual( // 记录条数必然 ≥ 邀请人数(通用链接本身也是一条记录)
        summary.invitees,
      );
    });

    it('invitees 的查询条件排除通用分享链接(只取 accepted 且 inviteeUserId 非空)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', title: 'RAG 黑客松' });
      mockPrisma.hackathonInvitation.count.mockResolvedValue(0);
      mockPrisma.hackathonInvitation.findMany.mockResolvedValue([]);

      await service.getInvitationSummary('h1', 'admin-1', true, 'all');

      const inviteeQuery = mockPrisma.hackathonInvitation.findMany.mock.calls.find(
        (call: any) => (call[0] as any)?.where?.inviteeUserId,
      );
      expect(inviteeQuery).toBeTruthy(); // 必须有一条只取 accepted 且 inviteeUserId 非空的查询来算 invitees
      expect((inviteeQuery![0] as any).where).toEqual({
        hackathonId: 'h1',
        status: 'accepted',
        inviteeUserId: { not: null },
      });
      // 通用分享链接的口径: 没有指定邮箱的 pending 记录
      expect(mockPrisma.hackathonInvitation.count).toHaveBeenCalledWith({
        where: { hackathonId: 'h1', status: 'pending', inviteeEmail: null },
      });
    });

    it('管理员 scope=all 统计全部邀请, 普通选手只能统计自己发起的邀请', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', title: 'RAG 黑客松' });
      mockPrisma.hackathonInvitation.count.mockResolvedValue(0);
      mockPrisma.hackathonInvitation.findMany.mockResolvedValue([]);

      await service.getInvitationSummary('h1', 'admin-1', true, 'all');
      expect(mockPrisma.hackathonInvitation.count).toHaveBeenCalledWith({
        where: { hackathonId: 'h1', status: { not: 'revoked' } },
      });

      mockPrisma.hackathonInvitation.count.mockClear();
      await service.getInvitationSummary('h1', 'u-alice', false);
      // 选手视角必须按 inviterId 收窄, 否则能读到别人发起的邀请数据
      expect(mockPrisma.hackathonInvitation.count).toHaveBeenCalledWith({
        where: { hackathonId: 'h1', inviterId: 'u-alice', status: { not: 'revoked' } },
      });
    });
  });
});

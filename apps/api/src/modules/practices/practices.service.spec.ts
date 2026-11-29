import { ForbiddenException, Logger } from '@nestjs/common';
import { PracticesService, PRACTICE_COMPLETION_POINTS } from './practices.service';
import { PrismaService } from '../prisma/prisma.service';
import { BadgesService } from '../badges/badges.service';
import { PointsService } from '../points/points.service';
import { CourseAccessPolicyService } from '../../common/course-access/course-access-policy.service';
import { EnrollmentGrantsService } from '../../common/enrollment-grants/enrollment-grants.service';

describe('PracticesService access control', () => {
  const prisma: any = {
    practiceProject: { findMany: jest.fn(), findUnique: jest.fn() },
    practiceCompletion: { findUnique: jest.fn(), findMany: jest.fn(), create: jest.fn(), update: jest.fn() },
    course: { findUnique: jest.fn() },
    enrollment: { findFirst: jest.fn(), upsert: jest.fn() },
    enrollmentGrant: { upsert: jest.fn() },
  };
  prisma.$transaction = jest.fn(async (cb: (tx: any) => any) => cb(prisma));
  const courseAccess = new CourseAccessPolicyService(
      prisma as unknown as PrismaService,
      new EnrollmentGrantsService(prisma as unknown as PrismaService),
    );
  const service = new PracticesService(
    prisma as unknown as PrismaService,
    { checkAndAward: jest.fn() } as unknown as BadgesService,
    { award: jest.fn() } as unknown as PointsService,
    courseAccess,
  );

  beforeEach(() => jest.clearAllMocks());

  it('redacts project URLs from the public course listing', async () => {
    prisma.course.findUnique.mockResolvedValue({
      id: 'course-1', status: 'published', visibility: 'public', origin: 'platform', ownerUserId: null, costType: 'free',
    });
    prisma.practiceProject.findMany.mockResolvedValue([
      { id: 'practice-1', courseId: 'course-1', projectUrl: 'https://private.example/lab' },
    ]);

    await expect(service.getProjectsByCourseId('course-1')).resolves.toEqual([
      { id: 'practice-1', courseId: 'course-1', projectUrl: '' },
    ]);
  });

  it('returns full projects for free courses', async () => {
    const projects = [{ id: 'practice-1', courseId: 'course-1', projectUrl: 'https://example.org/lab' }];
    prisma.course.findUnique.mockResolvedValue({
      id: 'course-1', status: 'published', visibility: 'public', origin: 'platform', ownerUserId: null, costType: 'free',
    });
    prisma.enrollment.upsert.mockResolvedValue({ id: 'enrollment-1' });
    prisma.practiceProject.findMany.mockResolvedValue(projects);

    await expect(service.getAccessibleProjectsByCourseId('user-1', 'course-1')).resolves.toBe(projects);
    expect(prisma.enrollment.upsert).toHaveBeenCalled();
  });

  it('requires an active enrollment for paid-course projects', async () => {
    prisma.course.findUnique.mockResolvedValue({
      id: 'course-1', status: 'published', visibility: 'public', origin: 'platform', ownerUserId: null, costType: 'paid',
    });
    prisma.enrollment.findFirst.mockResolvedValue(null);

    await expect(service.getAccessibleProjectsByCourseId('user-1', 'course-1')).rejects.toThrow(ForbiddenException);
    expect(prisma.enrollment.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ userId: 'user-1', courseId: 'course-1', deletedAt: null }),
    }));
  });

  it('rejects inactive practice project in public getProjectById', async () => {
    prisma.practiceProject.findUnique.mockResolvedValue({
      id: 'practice-inactive',
      courseId: 'course-1',
      isActive: false,
      course: {
        id: 'course-1', status: 'published', visibility: 'public', origin: 'platform', ownerUserId: null, costType: 'free',
      },
    });

    await expect(service.getProjectById('practice-inactive')).rejects.toThrow('Practice project not found');
  });

  it('caps getUserProgress at 200 and forwards role for course access checks', async () => {
    prisma.course.findUnique.mockResolvedValue({
      id: 'course-private', status: 'draft', visibility: 'private', origin: 'platform', ownerUserId: null, costType: 'paid',
    });
    prisma.practiceCompletion.findMany.mockResolvedValue([]);

    await service.getUserProgress('admin-1', 'course-private', 'admin');

    expect(prisma.practiceCompletion.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 200 }),
    );
  });
});

// =============================================================
// 完成实践项目 —— 积分 / 徽章结算(契约与课时完成接口对齐)
// =============================================================
describe('PracticesService completion settlement', () => {
  const prisma: any = {
    practiceProject: { findUnique: jest.fn() },
    practiceCompletion: { findUnique: jest.fn(), update: jest.fn() },
    course: { findUnique: jest.fn() },
    enrollment: { findFirst: jest.fn(), upsert: jest.fn() },
    enrollmentGrant: { upsert: jest.fn() },
  };
  prisma.$transaction = jest.fn(async (cb: (tx: any) => any) => cb(prisma));

  const badgesService = { checkAndAward: jest.fn() };
  const pointsService = { award: jest.fn() };
  const courseAccess = new CourseAccessPolicyService(
    prisma as unknown as PrismaService,
    new EnrollmentGrantsService(prisma as unknown as PrismaService),
  );
  const service = new PracticesService(
    prisma as unknown as PrismaService,
    badgesService as unknown as BadgesService,
    pointsService as unknown as PointsService,
    courseAccess,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.course.findUnique.mockResolvedValue({
      id: 'course-1',
      status: 'published',
      visibility: 'public',
      origin: 'platform',
      ownerUserId: null,
      costType: 'free',
    });
    prisma.practiceProject.findUnique.mockResolvedValue({
      courseId: 'course-1',
      isActive: true,
      title: '动手做一个 API',
    });
    prisma.enrollment.upsert.mockResolvedValue({ id: 'enrollment-1' });
    prisma.practiceCompletion.update.mockResolvedValue({
      id: 'completion-1',
      userId: 'user-1',
      projectId: 'practice-1',
      status: 'completed',
      startedAt: new Date('2026-01-01T00:00:00.000Z'),
      completedAt: new Date('2026-01-02T00:00:00.000Z'),
      submissionUrl: 'https://github.com/you/project',
      notes: '完成',
      project: { id: 'practice-1', title: '动手做一个 API' },
    });
  });

  it('完成实践项目时返回 pointsAwarded 与 newlyUnlockedBadges(字段名与课时完成一致)', async () => {
    prisma.practiceCompletion.findUnique.mockResolvedValue({
      id: 'completion-1',
      status: 'in_progress',
    });
    pointsService.award.mockResolvedValue({ id: 'point-tx-1' });
    badgesService.checkAndAward.mockResolvedValue([
      { badgeId: 'badge-1', name: '实践新星', pointsAwarded: 50 },
    ]);

    const result = await service.completeProject('user-1', 'practice-1', {
      submissionUrl: 'https://github.com/you/project',
    });

    expect(result.pointsAwarded).toBe(PRACTICE_COMPLETION_POINTS);
    expect(result.pointsAwarded).toBe(10);
    expect(result.newlyUnlockedBadges).toEqual([
      { badgeId: 'badge-1', name: '实践新星', pointsAwarded: 50 },
    ]);
    // 结算走的是课时完成同款 ledger: refType='practice' + refId=projectId
    expect(pointsService.award).toHaveBeenCalledWith(
      'user-1',
      10,
      '完成实践项目「动手做一个 API」',
      'practice',
      'practice-1',
    );
    // 徽章检查在发分之后
    expect(badgesService.checkAndAward).toHaveBeenCalledWith('user-1');
    // 原返回体字段不能丢
    expect(result.id).toBe('completion-1');
    expect(result.status).toBe('completed');
    expect(result.submissionUrl).toBe('https://github.com/you/project');
  });

  it('重复完成同一个实践不重复发积分(也不重复查徽章)', async () => {
    // 库里已经是 completed —— 再点一次「标记完成」
    prisma.practiceCompletion.findUnique.mockResolvedValue({
      id: 'completion-1',
      status: 'completed',
    });
    pointsService.award.mockResolvedValue({ id: 'point-tx-1' });
    badgesService.checkAndAward.mockResolvedValue([]);

    const result = await service.completeProject('user-1', 'practice-1', {});

    expect(result.pointsAwarded).toBe(0);
    expect(result.newlyUnlockedBadges).toEqual([]);
    expect(pointsService.award).not.toHaveBeenCalled();
    expect(badgesService.checkAndAward).not.toHaveBeenCalled();
  });

  it('先完成一次再重复完成:积分总共只发一次', async () => {
    prisma.practiceCompletion.findUnique.mockResolvedValue({
      id: 'completion-1',
      status: 'in_progress',
    });
    pointsService.award.mockResolvedValue({ id: 'point-tx-1' });
    badgesService.checkAndAward.mockResolvedValue([]);

    const first = await service.completeProject('user-1', 'practice-1', {});
    expect(first.pointsAwarded).toBe(10);

    // 第二次请求: 库里已经是 completed
    prisma.practiceCompletion.findUnique.mockResolvedValue({
      id: 'completion-1',
      status: 'completed',
    });
    const second = await service.completeProject('user-1', 'practice-1', {});

    expect(second.pointsAwarded).toBe(0);
    expect(pointsService.award).toHaveBeenCalledTimes(1);
    expect(badgesService.checkAndAward).toHaveBeenCalledTimes(1);
  });

  it('AI 个人课(ai_personal)不发积分也不查徽章', async () => {
    prisma.course.findUnique.mockResolvedValue({
      id: 'course-ai',
      status: 'published',
      visibility: 'public',
      origin: 'ai_personal',
      ownerUserId: null,
      costType: 'free',
    });
    prisma.practiceCompletion.findUnique.mockResolvedValue({
      id: 'completion-1',
      status: 'in_progress',
    });

    const result = await service.completeProject('user-1', 'practice-1', {}, 'admin');

    expect(result.pointsAwarded).toBe(0);
    expect(result.newlyUnlockedBadges).toEqual([]);
    expect(pointsService.award).not.toHaveBeenCalled();
    expect(badgesService.checkAndAward).not.toHaveBeenCalled();
  });

  it('并发重复完成撞 ledger 唯一约束(P2002)不算失败, 也不重复计分', async () => {
    prisma.practiceCompletion.findUnique.mockResolvedValue({
      id: 'completion-1',
      status: 'in_progress',
    });
    pointsService.award.mockRejectedValue(
      Object.assign(new Error('Unique constraint failed on the fields: (`userId`,`refType`,`refId`)'), {
        code: 'P2002',
      }),
    );

    const result = await service.completeProject('user-1', 'practice-1', {});

    expect(result.pointsAwarded).toBe(0);
    expect(result.newlyUnlockedBadges).toEqual([]);
  });

  it('发分异常不丢成果: 记日志并照常返回完成结果', async () => {
    prisma.practiceCompletion.findUnique.mockResolvedValue({
      id: 'completion-1',
      status: 'in_progress',
    });
    pointsService.award.mockRejectedValue(new Error('db down'));
    const loggerSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    const result = await service.completeProject('user-1', 'practice-1', {});

    expect(result.status).toBe('completed');
    expect(result.pointsAwarded).toBe(0);
    expect(loggerSpy).toHaveBeenCalled();

    loggerSpy.mockRestore();
  });

  it('未开始的项目不能直接完成', async () => {
    prisma.practiceCompletion.findUnique.mockResolvedValue(null);

    await expect(service.completeProject('user-1', 'practice-1', {})).rejects.toThrow(
      'Practice completion not found. Please start the project first.',
    );
    expect(pointsService.award).not.toHaveBeenCalled();
  });
});

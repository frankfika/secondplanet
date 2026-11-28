import { EnrollmentGrantsService } from './enrollment-grants.service';

/**
 * P0-1: 报名授权来源账本 —— 访问权 = 至少一条未撤销授权。
 */
describe('EnrollmentGrantsService', () => {
  const buildService = () => {
    const prisma: any = {
      enrollment: {
        upsert: jest.fn().mockResolvedValue({ id: 'e1' }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      enrollmentGrant: {
        upsert: jest.fn().mockResolvedValue({ id: 'g1' }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
    };
    return { prisma, service: new EnrollmentGrantsService(prisma) };
  };

  it('grant 幂等写入同一条授权并复活已撤销的授权', async () => {
    const { prisma, service } = buildService();

    await service.grant(prisma, {
      userId: 'u1',
      targetType: 'course',
      targetId: 'c1',
      source: 'order',
      refId: 'o1',
    });

    expect(prisma.enrollmentGrant.upsert).toHaveBeenCalledWith({
      where: {
        userId_targetType_targetId_source_refId: {
          userId: 'u1',
          targetType: 'course',
          targetId: 'c1',
          source: 'order',
          refId: 'o1',
        },
      },
      update: { revokedAt: null },
      create: {
        userId: 'u1',
        targetType: 'course',
        targetId: 'c1',
        source: 'order',
        refId: 'o1',
      },
    });
  });

  it('revoke 只撤销指定来源与来源标识的授权', async () => {
    const { prisma, service } = buildService();

    await service.revoke(prisma, {
      userId: 'u1',
      source: 'order',
      refId: 'o1',
      targetType: 'course',
      targetIds: ['c1'],
    });

    expect(prisma.enrollmentGrant.updateMany).toHaveBeenCalledWith({
      where: {
        userId: 'u1',
        source: 'order',
        refId: 'o1',
        revokedAt: null,
        targetType: 'course',
        targetId: { in: ['c1'] },
      },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('syncEnrollment: 还有有效授权 → 保留(恢复)访问权, source 取最强来源', async () => {
    const { prisma, service } = buildService();
    prisma.enrollmentGrant.findMany.mockResolvedValue([
      { source: 'degree' },
      { source: 'order' },
    ]);

    await service.syncEnrollment(prisma, {
      userId: 'u1',
      targetType: 'course',
      targetId: 'c1',
    });

    expect(prisma.enrollment.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_courseId: { userId: 'u1', courseId: 'c1' } },
        update: expect.objectContaining({ deletedAt: null, source: 'order' }),
      }),
    );
    expect(prisma.enrollment.updateMany).not.toHaveBeenCalled();
  });

  it('syncEnrollment: 授权全部撤销 → 软删报名行(收回访问权)', async () => {
    const { prisma, service } = buildService();
    prisma.enrollmentGrant.findMany.mockResolvedValue([]);
    prisma.enrollmentGrant.count.mockResolvedValue(1);

    await service.syncEnrollment(prisma, {
      userId: 'u1',
      targetType: 'course',
      targetId: 'c1',
    });

    expect(prisma.enrollment.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', courseId: 'c1', deletedAt: null },
      data: { deletedAt: expect.any(Date) },
    });
  });

  it('syncEnrollment: 完全没有授权记录(来源未知的老数据) → 不动报名行', async () => {
    const { prisma, service } = buildService();
    prisma.enrollmentGrant.findMany.mockResolvedValue([]);
    prisma.enrollmentGrant.count.mockResolvedValue(0);

    await service.syncEnrollment(prisma, {
      userId: 'u1',
      targetType: 'course',
      targetId: 'c1',
    });

    expect(prisma.enrollment.updateMany).not.toHaveBeenCalled();
    expect(prisma.enrollment.upsert).not.toHaveBeenCalled();
  });

  it('hasActive 只看未撤销的授权', async () => {
    const { prisma, service } = buildService();
    prisma.enrollmentGrant.count.mockResolvedValue(1);

    await expect(
      service.hasActive(prisma, {
        userId: 'u1',
        targetType: 'degree',
        targetId: 'd1',
      }),
    ).resolves.toBe(true);
    expect(prisma.enrollmentGrant.count).toHaveBeenCalledWith({
      where: { userId: 'u1', targetType: 'degree', targetId: 'd1', revokedAt: null },
    });
  });
});

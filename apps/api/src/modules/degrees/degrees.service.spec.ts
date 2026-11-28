import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DegreesService } from './degrees.service';
import { PUBLIC_COURSE_WHERE } from '../../common/course-access/course-access-policy.service';
import { EnrollmentGrantsService } from '../../common/enrollment-grants/enrollment-grants.service';

describe('DegreesService course visibility', () => {
  it('filters linked courses, deleted chapters, and hidden/deleted lessons from public degree reads', async () => {
    const prisma = {
      nanoDegree: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new DegreesService(
      prisma as never,
      { log: jest.fn() } as never,
      new EnrollmentGrantsService(prisma as never),
    );

    await service.findAll({ status: 'published' as never });

    expect(prisma.nanoDegree.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          courses: expect.objectContaining({
            where: { course: PUBLIC_COURSE_WHERE },
            include: expect.objectContaining({
              course: expect.objectContaining({
                include: expect.objectContaining({
                  chapters: expect.objectContaining({
                    where: { deletedAt: null },
                    select: expect.objectContaining({
                      lessons: expect.objectContaining({
                        where: { deletedAt: null, isHidden: false },
                      }),
                    }),
                  }),
                }),
              }),
            }),
          }),
        }),
      }),
    );
  });

  it('rejects replacing a degree curriculum with a private or draft course', async () => {
    const prisma = {
      course: { count: jest.fn().mockResolvedValue(1) },
      degreeCourse: { deleteMany: jest.fn(), createMany: jest.fn() },
      nanoDegree: { findUnique: jest.fn().mockResolvedValue({ id: 'degree-1' }) },
      $transaction: jest.fn(),
    };
    const service = new DegreesService(
      prisma as never,
      { log: jest.fn() } as never,
      new EnrollmentGrantsService(prisma as never),
    );

    await expect(service.linkCourses('degree-1', {
      courses: [
        { courseId: 'public-1', orderIndex: 0 },
        { courseId: 'private-1', orderIndex: 1 },
      ],
    })).rejects.toThrow(BadRequestException);
    expect(prisma.course.count).toHaveBeenCalledWith({
      where: {
        id: { in: ['public-1', 'private-1'] },
        ...PUBLIC_COURSE_WHERE,
      },
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

// P1-4: 从学位移除课程时, 撤权必须精确到"通过这个学位获得该课程"的授权,
// 不能波及 paid / order 来源或其它学位来源的访问权。
describe('DegreesService.linkCourses — 移除课程的撤权范围 (P1-4)', () => {
  const buildService = () => {
    const prisma: any = {
      course: { count: jest.fn().mockResolvedValue(1) },
      degreeCourse: {
        findMany: jest.fn().mockResolvedValue([{ courseId: 'c-removed' }]),
        deleteMany: jest.fn(),
        createMany: jest.fn(),
      },
      nanoDegree: { findUnique: jest.fn().mockResolvedValue({ id: 'd1' }) },
      enrollment: { upsert: jest.fn(), updateMany: jest.fn() },
      enrollmentGrant: {
        // 1) 找出受影响的(用户, 课程)授权
        findMany: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        count: jest.fn().mockResolvedValue(1),
      },
    };
    prisma.$transaction = jest.fn(async (cb: (tx: any) => any) => cb(prisma));
    const service = new DegreesService(
      prisma as never,
      { log: jest.fn() } as never,
      new EnrollmentGrantsService(prisma as never),
    );
    return { prisma, service };
  };

  it('只撤销本学位来源的授权, 不动其它用户或其它来源', async () => {
    const { prisma, service } = buildService();
    // 授权账本里: u1 通过学位 d1 拿到 c-removed; u2 通过订单拿到同一门课
    prisma.enrollmentGrant.findMany
      .mockResolvedValueOnce([{ userId: 'u1', targetId: 'c-removed' }]) // affected
      .mockResolvedValueOnce([]); // syncEnrollment: u1 没有其它有效授权

    await service.linkCourses('d1', {
      courses: [{ courseId: 'c-kept', orderIndex: 0 }],
    });

    // 撤权只针对 (source=degree, refId=d1)
    expect(prisma.enrollmentGrant.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          source: 'degree',
          refId: 'd1',
          targetType: 'course',
          targetId: { in: ['c-removed'] },
        }),
      }),
    );
    // u2 的 paid 授权没有被波及(u2 不在 affected 列表里)
    expect(prisma.enrollment.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.enrollment.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', courseId: 'c-removed', deletedAt: null },
      data: { deletedAt: expect.any(Date) },
    });
  });

  it('用户还有 paid 授权时保留课程访问权(不软删报名行)', async () => {
    const { prisma, service } = buildService();
    prisma.enrollmentGrant.findMany
      .mockResolvedValueOnce([{ userId: 'u1', targetId: 'c-removed' }]) // affected
      .mockResolvedValueOnce([{ source: 'order' }]); // syncEnrollment: 还有 paid 授权

    await service.linkCourses('d1', {
      courses: [{ courseId: 'c-kept', orderIndex: 0 }],
    });

    expect(prisma.enrollment.updateMany).not.toHaveBeenCalled();
    expect(prisma.enrollment.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_courseId: { userId: 'u1', courseId: 'c-removed' } },
      }),
    );
  });

  it('throws NotFoundException when degree does not exist', async () => {
    const { prisma, service } = buildService();
    prisma.nanoDegree.findUnique.mockResolvedValueOnce(null);

    await expect(
      service.linkCourses('missing-degree', { courses: [{ courseId: 'c1', orderIndex: 0 }] }),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('deduplicates courses by courseId and logs DEGREE_LINK_COURSES', async () => {
    const prisma: any = {
      course: { count: jest.fn().mockResolvedValue(2) },
      degreeCourse: {
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn(),
        createMany: jest.fn(),
      },
      nanoDegree: { findUnique: jest.fn().mockResolvedValue({ id: 'd1' }) },
    };
    prisma.$transaction = jest.fn(async (cb: (tx: any) => any) => cb(prisma));
    const auditLog = { log: jest.fn() };
    const service = new DegreesService(
      prisma as never,
      auditLog as never,
      new EnrollmentGrantsService(prisma as never),
    );

    await service.linkCourses('d1', {
      courses: [
        { courseId: 'c1', orderIndex: 0 },
        { courseId: 'c1', orderIndex: 1 },
        { courseId: 'c2', orderIndex: 2 },
      ],
    });

    expect(prisma.degreeCourse.createMany).toHaveBeenCalledWith({
      data: [
        { degreeId: 'd1', courseId: 'c1', orderIndex: 1 },
        { degreeId: 'd1', courseId: 'c2', orderIndex: 2 },
      ],
    });
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'DEGREE_LINK_COURSES',
        entity: 'degree',
        entityId: 'd1',
        details: { courseIds: ['c1', 'c2'] },
      }),
    );
  });
});

describe('DegreesService.delete guard (P1-4)', () => {
  it('blocks deletion when non-deleted enrollments or orders exist', async () => {
    const prisma: any = {
      nanoDegree: { findUnique: jest.fn().mockResolvedValue({ id: 'd1' }), delete: jest.fn() },
      enrollment: { count: jest.fn().mockResolvedValue(2) },
      order: { count: jest.fn().mockResolvedValue(0) },
    };
    const service = new DegreesService(
      prisma as never,
      { log: jest.fn() } as never,
      new EnrollmentGrantsService(prisma as never),
    );

    await expect(service.delete('d1')).rejects.toThrow(BadRequestException);
    expect(prisma.enrollment.count).toHaveBeenCalledWith({
      where: { degreeId: 'd1', deletedAt: null },
    });
    expect(prisma.order.count).toHaveBeenCalledWith({
      where: { degreeId: 'd1', deletedAt: null },
    });
    expect(prisma.nanoDegree.delete).not.toHaveBeenCalled();
  });

  it('deletes degree when no active enrollments or orders exist', async () => {
    const prisma: any = {
      nanoDegree: { findUnique: jest.fn().mockResolvedValue({ id: 'd1' }), delete: jest.fn() },
      enrollment: { count: jest.fn().mockResolvedValue(0) },
      order: { count: jest.fn().mockResolvedValue(0) },
    };
    const auditLog = { log: jest.fn() };
    const service = new DegreesService(
      prisma as never,
      auditLog as never,
      new EnrollmentGrantsService(prisma as never),
    );

    await expect(service.delete('d1')).resolves.toEqual({ message: 'Degree deleted' });
    expect(prisma.nanoDegree.delete).toHaveBeenCalledWith({ where: { id: 'd1' } });
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'DEGREE_DELETE', entityId: 'd1' }),
    );
  });
});

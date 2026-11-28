import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import { CreateDegreeDto, UpdateDegreeDto, LinkCoursesDto } from './degrees.dto';
import { CourseStatus } from '@prisma/client';
import { PUBLIC_COURSE_WHERE } from '../../common/course-access/course-access-policy.service';
import { EnrollmentGrantsService } from '../../common/enrollment-grants/enrollment-grants.service';

@Injectable()
export class DegreesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly enrollmentGrants: EnrollmentGrantsService,
  ) {}

  private degreeInclude = (publicCoursesOnly: boolean) => ({
    courses: {
      where: publicCoursesOnly ? { course: PUBLIC_COURSE_WHERE } : undefined,
      include: {
        course: {
          include: {
            chapters: {
              where: { deletedAt: null },
              select: {
                id: true,
                lessons: {
                  where: { deletedAt: null, isHidden: false },
                  select: { id: true },
                },
              },
              orderBy: { orderIndex: 'asc' as const },
            },
            // 仅计数用: 不选 userId(防泄露学员 ID), 过滤已退/退款报名
            enrollments: {
              where: { deletedAt: null },
              select: { id: true },
            },
          },
        },
      },
      orderBy: { orderIndex: 'asc' as const },
    },
  });

  async findAll(params: {
    status?: CourseStatus;
    search?: string;
    includePrivateCourses?: boolean;
  }) {
    const where: any = {};
    if (params.status) where.status = params.status;
    if (params.search) {
      where.OR = [
        { title: { contains: params.search } },
        { description: { contains: params.search } },
      ];
    }

    const degrees = await this.prisma.nanoDegree.findMany({
      where,
      include: this.degreeInclude(!params.includePrivateCourses),
      orderBy: { createdAt: 'desc' },
      // P1-7 防御: 默认 50, max 100, 防 DoS
      take: 100,
    });
    return degrees.map((d) => this.shapeDegree(d));
  }

  async findOne(id: string, includeDraft = false) {
    const degree = await this.prisma.nanoDegree.findFirst({
      where: {
        id,
        ...(includeDraft ? {} : { status: 'published' }),
      },
      include: this.degreeInclude(!includeDraft),
    });
    if (!degree) throw new NotFoundException('Degree not found');
    return this.shapeDegree(degree);
  }

  /**
   * 把学位塑造成"学习路径"形状：
   * - 顶层有 stats（课程数、总课时、估算时长、学员数）
   * - 课程按 orderIndex 编号，带 moduleCount / lessonCount / duration
   */
  private shapeDegree(degree: any) {
    const courses = (degree.courses ?? []).map((link: any, idx: number) => {
      const c = link.course;
      return {
        id: c.id,
        title: c.title,
        description: c.description,
        thumbnail: c.thumbnail,
        level: c.level,
        duration: c.duration,
        instructor: c.instructor,
        tags: c.tags,
        costType: c.costType,
        price: c.price,
        orderIndex: link.orderIndex,
        stepNumber: idx + 1,
        moduleCount: c.chapters?.length ?? 0,
        lessonCount: c.chapters?.reduce((sum: number, ch: any) => sum + (ch.lessons?.length ?? 0), 0) ?? 0,
        // Deprecated compatibility fields. New clients should use moduleCount/lessonCount.
        chapterCount: c.chapters?.length ?? 0,
        learnerCount: c.enrollments?.length ?? 0,
      };
    });

    const totalLessons = courses.reduce(
      (sum: number, c: any) => sum + c.lessonCount,
      0,
    );
    const totalLearners = courses.reduce(
      (sum: number, c: any) => sum + c.learnerCount,
      0,
    );

    // 原始 courses 关联(含 chapters/enrollments 明细)不下发, 只保留塑形后的 courses
    const { courses: _rawCourses, ...degreeFields } = degree;
    return {
      ...degreeFields,
      courses,
      stats: {
        courseCount: courses.length,
        totalLessons,
        // Deprecated compatibility field. New clients should use totalLessons.
        totalChapters: courses.reduce((sum: number, c: any) => sum + c.chapterCount, 0),
        totalLearners,
        estimatedHours: Math.max(courses.length * 4, 1),
      },
    };
  }

  async create(dto: CreateDegreeDto) {
    // 创建时可直接带课程绑定, 与学位在同事务内原子写入, 避免前端
    // 「创建成功但绑定失败」留下无课程的孤儿学位。
    const { courses, ...degreeData } = dto;
    const courseLinks = courses?.length
      ? [...new Map(courses.map((c) => [c.courseId, c])).values()]
      : [];
    if (courseLinks.length) {
      const uniqueCourseIds = courseLinks.map((c) => c.courseId);
      const publicCourseCount = await this.prisma.course.count({
        where: { id: { in: uniqueCourseIds }, ...PUBLIC_COURSE_WHERE },
      });
      if (publicCourseCount !== uniqueCourseIds.length) {
        throw new BadRequestException('Degrees may only contain public published courses');
      }
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const degree = await tx.nanoDegree.create({
        data: {
          ...degreeData,
          status: degreeData.status ?? CourseStatus.draft,
        },
      });
      if (courseLinks.length) {
        await tx.degreeCourse.createMany({
          data: courseLinks.map((c) => ({
            degreeId: degree.id,
            courseId: c.courseId,
            orderIndex: c.orderIndex,
          })),
        });
      }
      return degree;
    });

    await this.auditLog.log({
      action: 'DEGREE_CREATE',
      entity: 'degree',
      entityId: created.id,
      details: { title: created.title },
    });

    return this.prisma.nanoDegree.findUnique({
      where: { id: created.id },
      include: this.degreeInclude(false),
    });
  }

  async update(id: string, dto: UpdateDegreeDto) {
    // courses 字段不直接透传给 prisma (那是关联表), 课程绑定走 linkCourses
    const { courses: _courses, ...degreeData } = dto;
    const degree = await this.prisma.nanoDegree.update({
      where: { id },
      data: degreeData,
      include: this.degreeInclude(false),
    });

    await this.auditLog.log({
      action: 'DEGREE_UPDATE',
      entity: 'degree',
      entityId: degree.id,
      details: { title: degree.title },
    });

    return degree;
  }

  async delete(id: string) {
    const existing = await this.prisma.nanoDegree.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException('Degree not found');

    const [enrollments, orders] = await Promise.all([
      this.prisma.enrollment.count({ where: { degreeId: id, deletedAt: null } }),
      this.prisma.order.count({ where: { degreeId: id, deletedAt: null } }),
    ]);
    if (enrollments > 0 || orders > 0) {
      throw new BadRequestException(
        '该学位已有报名或订单记录, 不能删除; 请改为归档(archived)',
      );
    }

    await this.prisma.nanoDegree.delete({ where: { id } });

    await this.auditLog.log({
      action: 'DEGREE_DELETE',
      entity: 'degree',
      entityId: id,
    });

    return { message: 'Degree deleted' };
  }

  async linkCourses(id: string, dto: LinkCoursesDto) {
    const degree = await this.prisma.nanoDegree.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!degree) throw new NotFoundException('Degree not found');

    const dedupedCourses = [
      ...new Map(dto.courses.map((course) => [course.courseId, course])).values(),
    ];
    const uniqueCourseIds = dedupedCourses.map((course) => course.courseId);
    const publicCourseCount = await this.prisma.course.count({
      where: { id: { in: uniqueCourseIds }, ...PUBLIC_COURSE_WHERE },
    });
    if (publicCourseCount !== uniqueCourseIds.length) {
      throw new BadRequestException('Degrees may only contain public published courses');
    }

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.degreeCourse.findMany({
        where: { degreeId: id },
        select: { courseId: true },
      });
      const nextIds = new Set(uniqueCourseIds);
      const removedIds = existing
        .map((link) => link.courseId)
        .filter((courseId) => !nextIds.has(courseId));

      await tx.degreeCourse.deleteMany({ where: { degreeId: id } });
      await tx.degreeCourse.createMany({
        data: dedupedCourses.map((c) => ({
          degreeId: id,
          courseId: c.courseId,
          orderIndex: c.orderIndex,
        })),
      });

      // 课程被移出学位后, 只撤销"通过这个学位获得该课程"的授权。
      // P1-4: 旧实现按 courseId 一刀切软删报名行, 会误伤通过 paid 订单或
      // 其它学位获得同一课程的用户; 现在撤权精确到 (来源=degree, 学位=本学位),
      // 再按授权账本重算该用户这门课的访问权。
      if (removedIds.length) {
        const affected = await tx.enrollmentGrant.findMany({
          where: {
            source: 'degree',
            refId: id,
            targetType: 'course',
            targetId: { in: removedIds },
            revokedAt: null,
          },
          select: { userId: true, targetId: true },
        });
        await this.enrollmentGrants.revoke(tx, {
          source: 'degree',
          refId: id,
          targetType: 'course',
          targetIds: removedIds,
        });
        for (const grant of affected) {
          await this.enrollmentGrants.syncEnrollment(tx, {
            userId: grant.userId,
            targetType: 'course',
            targetId: grant.targetId,
          });
        }
      }
    });

    await this.auditLog.log({
      action: 'DEGREE_LINK_COURSES',
      entity: 'degree',
      entityId: id,
      details: { courseIds: uniqueCourseIds },
    });

    return this.prisma.nanoDegree.findUnique({
      where: { id },
      include: this.degreeInclude(false),
    });
  }
}

import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BadgesService } from '../badges/badges.service';
import { CostType, UserRole } from '@prisma/client';
import { CourseAccessPolicyService } from '../../common/course-access/course-access-policy.service';
import { EnrollmentGrantsService } from '../../common/enrollment-grants/enrollment-grants.service';

@Injectable()
export class EnrollmentsService {
  private readonly logger = new Logger(EnrollmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly badgesService: BadgesService,
    private readonly courseAccess: CourseAccessPolicyService,
    private readonly enrollmentGrants: EnrollmentGrantsService,
  ) {}

  async findByUser(userId: string) {
    return this.prisma.enrollment.findMany({
      where: {
        userId,
        deletedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      include: { course: true, degree: true },
      // P1-7 防御: max 100, 防 DoS
      take: 100,
    });
  }

  async enrollFreeCourse(userId: string, courseId: string, role?: UserRole) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
    });

    if (!course) {
      throw new BadRequestException('Course not found');
    }

    this.courseAccess.assertCanEnroll(course, { userId, role });

    if (course.costType !== CostType.free && course.costType !== CostType.charity) {
      throw new BadRequestException('This course is not free');
    }

    // 报名行 + 授权账本同事务写入(P0-1): 免费课的访问权来自 direct 授权,
    // 订单退款不会误伤它。
    const enrollment = await this.prisma.$transaction(async (tx) => {
      const created = await tx.enrollment.upsert({
        where: {
          userId_courseId: {
            userId,
            courseId,
          },
        },
        update: {
          deletedAt: null,
          expiresAt: null,
          enrolledAt: new Date(),
          source: 'direct',
        },
        create: {
          userId,
          courseId,
          source: 'direct',
        },
      });
      await this.enrollmentGrants.grant(tx, {
        userId,
        targetType: 'course',
        targetId: courseId,
        source: 'direct',
      });
      return created;
    });

    // 异步检查首次报名等徽章（不阻塞报名流程）
    if (course.origin !== 'ai_personal') {
      // 徽章/积分发放是 fire-and-forget, 但**不能静默吞异常** ——
      // 否则徽章永久丢失且没有任何线索 (与 practices 路径保持一致)。
      this.badgesService
        .checkAndAward(userId)
        .catch((error: unknown) => {
          this.logger.error(
            `badge/point award failed after enrollment (user=${userId} course=${courseId})`,
            error instanceof Error ? error.stack : String(error),
          );
        });
    }

    return enrollment;
  }
}

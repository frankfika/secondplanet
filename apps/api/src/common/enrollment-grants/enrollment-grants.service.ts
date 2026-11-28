import { Injectable } from '@nestjs/common';
import { EnrollmentSource } from '@prisma/client';
import { PrismaService } from '../../modules/prisma/prisma.service';

/**
 * 授权目标类型: 课程 / 学位。
 * 报名行(Enrollment)按 (userId, courseId) / (userId, degreeId) 唯一, 一个用户
 * 同一课程只有一行 —— 这一行只表达"能不能访问", 具体"凭什么能访问"记在
 * EnrollmentGrant 里(P0-1)。
 */
export type EnrollmentTargetType = 'course' | 'degree';

/**
 * 只需要 enrollment / enrollmentGrant 两个 delegate 的客户端。
 * PrismaService 与 Prisma.TransactionClient 都满足, 因此同一套逻辑既能跑在
 * 事务里, 也能跑在事务外。
 */
export type EnrollmentGrantClient = Pick<PrismaService, 'enrollment' | 'enrollmentGrant'>;

export interface EnrollmentGrantInput {
  userId: string;
  targetType: EnrollmentTargetType;
  targetId: string;
  source: EnrollmentSource;
  /** 来源的稳定标识: 订单 id / 学位 id; direct 用空串 */
  refId?: string;
}

/**
 * 报名行 source 列是"最强有效授权来源"的派生值, 冲突时按这个优先级取。
 */
const SOURCE_PRIORITY: Record<EnrollmentSource, number> = {
  order: 5,
  degree: 4,
  hackathon: 3,
  promotion: 2,
  direct: 1,
};

/**
 * EnrollmentGrantsService — 报名授权来源账本(P0-1)
 *
 * 不变式: 一次访问权 = 至少一条未撤销授权(revokedAt IS NULL)。
 *  - 退款只撤销"对应来源"的那条授权(order 授权 refId = 订单 id),
 *    不会误伤同一课程的其它来源(学位 / 免费直授)。
 *  - 授权全部被撤销后, 报名行才软删(deletedAt)。
 */
@Injectable()
export class EnrollmentGrantsService {
  constructor(private readonly prisma: PrismaService) {}

  /** 幂等写入一条授权; 之前被撤销的同一条授权会被复活 */
  async grant(client: EnrollmentGrantClient, input: EnrollmentGrantInput) {
    const { userId, targetType, targetId, source, refId = '' } = input;
    return client.enrollmentGrant.upsert({
      where: {
        userId_targetType_targetId_source_refId: {
          userId,
          targetType,
          targetId,
          source,
          refId,
        },
      },
      update: { revokedAt: null },
      create: { userId, targetType, targetId, source, refId },
    });
  }

  /**
   * 撤销某个来源的授权。
   * 不传 userId 表示对该来源的全部用户生效(例如学位移除课程)。
   */
  async revoke(
    client: EnrollmentGrantClient,
    input: {
      userId?: string;
      source: EnrollmentSource;
      refId: string;
      targetType?: EnrollmentTargetType;
      targetIds?: string[];
    },
  ) {
    const { userId, source, refId, targetType, targetIds } = input;
    return client.enrollmentGrant.updateMany({
      where: {
        ...(userId ? { userId } : {}),
        source,
        refId,
        revokedAt: null,
        ...(targetType ? { targetType } : {}),
        ...(targetIds && targetIds.length > 0 ? { targetId: { in: targetIds } } : {}),
      },
      data: { revokedAt: new Date() },
    });
  }

  /** 该目标是否还有有效授权 */
  async hasActive(
    client: EnrollmentGrantClient,
    input: { userId: string; targetType: EnrollmentTargetType; targetId: string },
  ) {
    const { userId, targetType, targetId } = input;
    const count = await client.enrollmentGrant.count({
      where: { userId, targetType, targetId, revokedAt: null },
    });
    return count > 0;
  }

  /**
   * 按授权账本重新计算报名行:
   *  - 还有有效授权 → 恢复报名行(deletedAt = null), source 取最强来源
   *  - 没有有效授权但存在授权记录 → 软删报名行(收回访问权)
   *  - 完全没有授权记录(来源未知的老数据) → 不动报名行, 避免误删
   */
  async syncEnrollment(
    client: EnrollmentGrantClient,
    input: { userId: string; targetType: EnrollmentTargetType; targetId: string },
  ) {
    const { userId, targetType, targetId } = input;
    const activeGrants = await client.enrollmentGrant.findMany({
      where: { userId, targetType, targetId, revokedAt: null },
      select: { source: true },
    });

    if (activeGrants.length > 0) {
      const source = activeGrants
        .map((grant) => grant.source)
        .sort((a, b) => SOURCE_PRIORITY[b] - SOURCE_PRIORITY[a])[0];
      if (targetType === 'course') {
        return client.enrollment.upsert({
          where: { userId_courseId: { userId, courseId: targetId } },
          update: {
            deletedAt: null,
            expiresAt: null,
            enrolledAt: new Date(),
            source,
          },
          create: { userId, courseId: targetId, source },
        });
      }
      return client.enrollment.upsert({
        where: { userId_degreeId: { userId, degreeId: targetId } },
        update: {
          deletedAt: null,
          expiresAt: null,
          enrolledAt: new Date(),
          source,
        },
        create: { userId, degreeId: targetId, source },
      });
    }

    const knownGrants = await client.enrollmentGrant.count({
      where: { userId, targetType, targetId },
    });
    if (knownGrants === 0) return null;

    const revokedAt = new Date();
    if (targetType === 'course') {
      return client.enrollment.updateMany({
        where: { userId, courseId: targetId, deletedAt: null },
        data: { deletedAt: revokedAt },
      });
    }
    return client.enrollment.updateMany({
      where: { userId, degreeId: targetId, deletedAt: null },
      data: { deletedAt: revokedAt },
    });
  }
}

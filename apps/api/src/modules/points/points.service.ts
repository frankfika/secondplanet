import { Injectable } from '@nestjs/common';
import { Prisma, PointRefType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** 根据累计积分计算等级（曲线递增） */
export function calculateLevel(points: number): number {
  // 余额可能被扣成负数（回收积分时余额已花掉），sqrt(负数) 会得到 NaN 并写坏 level。
  return Math.floor(Math.sqrt(Math.max(0, points) / 100)) + 1;
}

/** 当前等级起始积分 */
export function levelThreshold(level: number): number {
  return Math.max(0, (level - 1) ** 2 * 100);
}

@Injectable()
export class PointsService {
  constructor(private readonly prisma: PrismaService) {}

  /** 获取当前用户积分、等级与升级进度 */
  async getUserPoints(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, points: true, level: true },
    });

    if (!user) {
      return {
        points: 0,
        level: 1,
        currentLevelPoints: 0,
        nextLevelPoints: 100,
        pointsToNextLevel: 100,
        recentTransactions: [],
      };
    }

    const level = calculateLevel(user.points);
    const currentLevelPoints = levelThreshold(level);
    const nextLevelPoints = levelThreshold(level + 1);
    const pointsToNextLevel = Math.max(0, nextLevelPoints - user.points);

    const recentTransactions = await this.prisma.pointTransaction.findMany({
      // 软删（退积分 / 修正错账）的流水不再展示，否则用户会看到「已获得」但余额里没有
      where: { userId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    return {
      points: user.points,
      level,
      currentLevelPoints,
      nextLevelPoints,
      pointsToNextLevel,
      recentTransactions,
    };
  }

  /**
   * 发放积分（幂等）
   *
   * 幂等键是 (userId, refType, refId) 唯一约束，所以同一来源永远只有一行。
   * 若那一行已被 revoke 软删（取消报名回收积分后重新报名），这里「复活」它而不是
   * 直接返回 null —— 否则回收后重报就再也拿不到积分。
   *
   * @returns 成功发放的 transaction，若已存在且未软删则返回 null
   */
  async award(
    userId: string,
    amount: number,
    reason: string,
    refType?: 'lesson' | 'practice' | 'badge' | 'enrollment' | 'hackathon_invite' | null,
    refId?: string | null,
    client?: Prisma.TransactionClient,
  ) {
    if (amount === 0) return null;

    // 幂等：同一来源不重复发放
    let softDeleted: { id: string } | null = null;
    if (refType && refId) {
      const existing = await (client ?? this.prisma).pointTransaction.findUnique({
        where: {
          userId_refType_refId: {
            userId,
            refType,
            refId,
          },
        },
      });
      if (existing && !existing.deletedAt) return null;
      if (existing) softDeleted = { id: existing.id };
    }

    // 原子发放: ledger 流水 + 余额更新放进同一事务, 用 increment 累加,
    // 避免两个并发 award 读到同一快照互相覆盖 (丢失积分)。
    // 调用方已处于事务内时 (传入 client) 直接复用, Prisma 不支持嵌套交互式事务。
    const run = async (tx: Prisma.TransactionClient) => {
      const transaction = softDeleted
        ? await tx.pointTransaction.update({
            where: { id: softDeleted.id },
            data: { amount, reason, deletedAt: null, createdAt: new Date() },
          })
        : await tx.pointTransaction.create({
            data: {
              userId,
              amount,
              reason,
              refType:
                (refType as
                  | 'lesson'
                  | 'practice'
                  | 'badge'
                  | 'enrollment'
                  | 'hackathon_invite'
                  | undefined) ?? null,
              refId: refId ?? null,
            },
          });

      await tx.user.update({
        where: { id: userId },
        data: { points: { increment: amount } },
      });

      // 在同事务内基于真实余额重算等级 (increment 结果需要再读一次才可知)
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { points: true },
      });
      if (user) {
        await tx.user.update({
          where: { id: userId },
          data: { level: calculateLevel(user.points) },
        });
      }

      return transaction;
    };

    if (client) return run(client);
    return this.prisma.$transaction(run);
  }

  /**
   * 全站积分流水（管理员）—— 用户详情页只有最近 20 条，做「取消报名回收积分」这类
   * 账务调整时无法对账。默认不含已回收（软删）的流水，includeRevoked=true 时一并返回。
   */
  async listTransactions(query: {
    userId?: string;
    refType?: string;
    includeRevoked?: boolean;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(200, Math.max(1, query.limit ?? 50));
    const where: Prisma.PointTransactionWhereInput = {
      ...(query.userId ? { userId: query.userId } : {}),
      ...(query.refType ? { refType: query.refType as PointRefType } : {}),
      ...(query.includeRevoked ? {} : { deletedAt: null }),
    };
    const [items, total] = await Promise.all([
      this.prisma.pointTransaction.findMany({
        where,
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.pointTransaction.count({ where }),
    ]);
    return { items, total, page, limit };
  }

  /** 积分流水 CSV（管理员）—— 与列表同一套筛选，便于线下对账 */
  async exportTransactionsCsv(query: { userId?: string; refType?: string; includeRevoked?: boolean }) {
    const { items } = await this.listTransactions({ ...query, page: 1, limit: 200 });
    // 超过单页上限时按页续取，避免导出被静默截断
    const rows = [...items];
    let page = 2;
    for (;;) {
      const next = await this.listTransactions({ ...query, page, limit: 200 });
      if (!next.items.length) break;
      rows.push(...next.items);
      if (rows.length >= next.total) break;
      page += 1;
    }

    const header = ['流水ID', '用户ID', '姓名', '邮箱', '积分', '原因', '来源类型', '来源ID', '状态', '时间'];
    const escape = (value: string) => {
      const safe = /^[=+@\-\t\r\n]/.test(value) ? `'${value}` : value;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const csv = [
      header.map(escape).join(','),
      ...rows.map((row) => [
        row.id,
        row.userId,
        row.user?.name ?? '',
        row.user?.email ?? '',
        String(row.amount),
        row.reason,
        row.refType ?? '',
        row.refId ?? '',
        row.deletedAt ? '已回收' : '有效',
        new Date(row.createdAt).toLocaleString('zh-CN'),
      ].map((cell) => escape(String(cell ?? ''))).join(',')),
    ].join('\r\n');
    return `\uFEFF${csv}`;
  }

  /**
   * 回收积分（软删账务痕迹 + 扣余额 + 重算等级）
   *
   * 走 deletedAt 而不是删行：金融痕迹永久保留（schema 注释已写明「修正错账 / 退积分」）。
   * 幂等：已被回收过（deletedAt 非空）时返回 null，不会重复扣余额。
   *
   * @returns 被回收的 transaction，若没有可回收的流水则返回 null
   */
  async revoke(
    userId: string,
    refType: 'lesson' | 'practice' | 'badge' | 'enrollment' | 'hackathon_invite',
    refId: string,
    client?: Prisma.TransactionClient,
  ) {
    const run = async (tx: Prisma.TransactionClient) => {
      const existing = await tx.pointTransaction.findUnique({
        where: { userId_refType_refId: { userId, refType, refId } },
      });
      if (!existing || existing.deletedAt) return null;

      const revoked = await tx.pointTransaction.update({
        where: { id: existing.id },
        data: { deletedAt: new Date() },
      });

      await tx.user.update({
        where: { id: userId },
        data: { points: { decrement: existing.amount } },
      });

      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { points: true },
      });
      if (user) {
        await tx.user.update({
          where: { id: userId },
          data: { level: calculateLevel(user.points) },
        });
      }

      return revoked;
    };

    if (client) return run(client);
    return this.prisma.$transaction(run);
  }
}

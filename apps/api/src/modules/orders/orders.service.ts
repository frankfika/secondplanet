import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { OrderType, OrderStatus, CostType, PaymentMethod, UserRole } from '@prisma/client';
import { CreateOrderDto } from './orders.dto';
import { AuditLogService } from '../audit/audit-log.service';
import { NotificationService } from '../notification/notification.service';
import { ProgressService } from '../progress/progress.service';
import {
  CourseAccessPolicyService,
  PUBLIC_COURSE_WHERE,
} from '../../common/course-access/course-access-policy.service';
import { EnrollmentGrantsService } from '../../common/enrollment-grants/enrollment-grants.service';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly notificationService: NotificationService,
    private readonly progressService: ProgressService,
    private readonly courseAccess: CourseAccessPolicyService,
    private readonly enrollmentGrants: EnrollmentGrantsService,
  ) {}

  /**
   * 我的订单(返回完整 course/degree 摘要 + items, P1-8 起加大字段)
   *
   * P1-5: pendingKey 是"同一用户 + 同一商品只能存在一条 pending 订单"的内部
   * 并发令牌, 属于实现细节, 不应下发给客户端 —— 之前这里没有 select,
   * Prisma 返回整行标量, 导致 pendingKey 随响应泄露。
   * 现在改用显式 select 白名单, 只透出业务需要字段。
   */
  async findMyOrders(userId: string) {
    return this.prisma.order.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        userId: true,
        type: true,
        courseId: true,
        degreeId: true,
        amount: true,
        currency: true,
        status: true,
        paymentMethod: true,
        transactionId: true,
        paidAt: true,
        deletedAt: true,
        createdAt: true,
        updatedAt: true,
        course: {
          select: { id: true, title: true, thumbnail: true, level: true, costType: true, price: true },
        },
        degree: {
          select: { id: true, title: true, thumbnail: true, costType: true, price: true },
        },
      },
      // P1-7 防御: max 100, 防 DoS
      take: 100,
    });
  }

  /**
   * 单订单详情, 校验 ownership。
   *
   * P1-5: 同 findMyOrders —— 显式 select 白名单, 不下发内部令牌 pendingKey。
   */
  async findOrderById(userId: string, id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      select: {
        id: true,
        userId: true,
        type: true,
        courseId: true,
        degreeId: true,
        amount: true,
        currency: true,
        status: true,
        paymentMethod: true,
        transactionId: true,
        paidAt: true,
        deletedAt: true,
        createdAt: true,
        updatedAt: true,
        course: {
          select: { id: true, title: true, thumbnail: true, level: true, costType: true, price: true },
        },
        degree: {
          select: { id: true, title: true, thumbnail: true, costType: true, price: true },
        },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.userId !== userId) {
      // 防止 ID 枚举, 返 404 而不是 403
      throw new NotFoundException('Order not found');
    }
    return order;
  }

  async createOrder(userId: string, dto: CreateOrderDto, role?: UserRole) {
    let amount = 0;
    let costType: CostType;

    if (dto.type === OrderType.course) {
      if (!dto.courseId) throw new BadRequestException('courseId required');
      const course = await this.prisma.course.findUnique({
        where: { id: dto.courseId },
      });
      if (!course) throw new NotFoundException('Course not found');
      this.courseAccess.assertCanEnroll(course, { userId, role });
      costType = course.costType;

      // 已注册就直接返回
      const existing = await this.prisma.enrollment.findUnique({
        where: { userId_courseId: { userId, courseId: dto.courseId } },
      });
      if (this.isEnrollmentActive(existing)) {
        if (costType === CostType.free || costType === CostType.charity) {
          return { enrolled: true, enrollment: existing };
        }
        throw new ConflictException('Already enrolled');
      }

      if (costType === CostType.free || costType === CostType.charity) {
        // 免费/公益课程直接注册: 报名行与授权账本同事务写入, 避免"有报名行
        // 没有授权"或反之的半成品状态(P0-1)。
        const courseId = dto.courseId;
        const enrollment = await this.prisma.$transaction(async (tx) => {
          const created = await tx.enrollment.upsert({
            where: { userId_courseId: { userId, courseId } },
            update: {
              deletedAt: null,
              expiresAt: null,
              enrolledAt: new Date(),
              source: 'direct',
            },
            create: { userId, courseId, source: 'direct' },
          });
          await this.enrollmentGrants.grant(tx, {
            userId,
            targetType: 'course',
            targetId: courseId,
            source: 'direct',
          });
          return created;
        });
        await this.auditLog.log({
          userId,
          action: 'order.create.free_enroll',
          entity: 'Enrollment',
          entityId: enrollment.id,
          details: { type: 'course', courseId: dto.courseId },
        });
        return { enrolled: true, enrollment };
      }

      amount = Number(course.price);
    } else if (dto.type === OrderType.degree) {
      if (!dto.degreeId) throw new BadRequestException('degreeId required');
      const degree = await this.prisma.nanoDegree.findUnique({
        where: { id: dto.degreeId, status: 'published' },
      });
      if (!degree) throw new NotFoundException('Degree not found');
      await this.assertDegreeCoursesPublic(this.prisma, dto.degreeId);
      costType = degree.costType;

      const existing = await this.prisma.enrollment.findUnique({
        where: { userId_degreeId: { userId, degreeId: dto.degreeId } },
      });
      if (this.isEnrollmentActive(existing)) throw new ConflictException('Already enrolled');

      if (costType === CostType.free || costType === CostType.charity) {
        // P1-5: 学位报名 + 旗下课程报名 + 授权账本必须在同一事务里原子完成,
        // 否则中途异常会留下"有学位报名、少课程报名"的半成品。
        const degreeId = dto.degreeId;
        const enrollment = await this.prisma.$transaction(async (tx) => {
          const created = await tx.enrollment.upsert({
            where: { userId_degreeId: { userId, degreeId } },
            update: {
              deletedAt: null,
              expiresAt: null,
              enrolledAt: new Date(),
              source: 'direct',
            },
            create: { userId, degreeId, source: 'direct' },
          });
          await this.enrollmentGrants.grant(tx, {
            userId,
            targetType: 'degree',
            targetId: degreeId,
            source: 'direct',
          });
          // 报名学位同步报名底下所有课程
          await this.enrollAllDegreeCoursesTx(tx, userId, degreeId);
          return created;
        });
        await this.auditLog.log({
          userId,
          action: 'order.create.free_enroll',
          entity: 'Enrollment',
          entityId: enrollment.id,
          details: { type: 'degree', degreeId: dto.degreeId },
        });
        // 发证必须在事务提交之后: 事务内读不到未提交的报名行, 半成品状态下
        // 可能算出错误的完成度。
        await this.progressService.issueDegreeCertificateIfCompleted(userId, dto.degreeId);
        return { enrolled: true, enrollment };
      }

      amount = Number(degree.price);
    } else {
      throw new BadRequestException('Invalid order type');
    }

    // 复用未支付订单: 同一用户对同一内容只保留一条 pending 订单,
    // 否则关弹窗重开会再建一张, 两张都可支付导致重复扣款。
    // P1-1: 并发双击靠 DB 层兜底 —— orders.pending_key 是可空唯一列,
    // 只有 pending 订单占用这个键(离开 pending 即置 NULL), 因此
    // "同一用户同一课程/学位同时只允许存在一条未终结订单",
    // 但同一用户可以下过任意多条已支付订单。
    const orderInclude = {
      course: { select: { id: true, title: true, thumbnail: true } },
      degree: { select: { id: true, title: true, thumbnail: true } },
    };
    const reusable = await this.prisma.order.findFirst({
      where: {
        userId,
        type: dto.type,
        courseId: dto.courseId ?? null,
        degreeId: dto.degreeId ?? null,
        status: OrderStatus.pending,
      },
      orderBy: { createdAt: 'desc' },
      include: orderInclude,
    });
    if (reusable) return { enrolled: false, order: reusable };

    let order;
    try {
      order = await this.prisma.order.create({
        data: {
          userId,
          type: dto.type,
          courseId: dto.courseId,
          degreeId: dto.degreeId,
          amount,
          currency: 'CNY',
          paymentMethod: dto.paymentMethod ?? null,
          status: OrderStatus.pending,
          pendingKey: this.pendingKey(userId, dto.type, dto.courseId, dto.degreeId),
        },
        include: orderInclude,
      });
    } catch (error) {
      // 并发下单撞 pending_key 唯一索引: 返回先落库的那条未终结订单,
      // 而不是让用户看到 500 / 拿到两张可支付订单。
      if (this.isUniqueViolation(error)) {
        const raced = await this.prisma.order.findFirst({
          where: {
            userId,
            type: dto.type,
            courseId: dto.courseId ?? null,
            degreeId: dto.degreeId ?? null,
            status: OrderStatus.pending,
          },
          orderBy: { createdAt: 'desc' },
          include: orderInclude,
        });
        if (raced) return { enrolled: false, order: raced };
      }
      throw error;
    }

    await this.auditLog.log({
      userId,
      action: 'order.create',
      entity: 'Order',
      entityId: order.id,
      details: { type: dto.type, amount, courseId: dto.courseId, degreeId: dto.degreeId },
    });

    return { enrolled: false, order };
  }

  /**
   * Mock 支付：直接标记 paid 并创建 enrollment。
   * 真实接入时改为异步回调。
   *
   * 支付只负责解锁报名。课程/学位证书必须由真实学习完成度触发，
   * 不能把“已付款”伪装成“已完成”。
   */
  async mockPay(
    userId: string,
    orderId: string,
    paymentMethod?: PaymentMethod,
  ) {
    // Security: lock the order row first to fail fast on auth/status checks
    // without entering a transaction. The real write below is conditional
    // and atomic (updateMany with status guard + transaction).
    const existing = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!existing) throw new NotFoundException('Order not found');
    // 他人订单统一按 404 处理(与 findOrderById / refundOrder 一致), 避免枚举订单是否存在
    if (existing.userId !== userId) throw new NotFoundException('Order not found');
    if (existing.status === OrderStatus.paid) {
      throw new ConflictException('Order already paid');
    }
    if (existing.status === OrderStatus.expired || existing.status === OrderStatus.refunded) {
      throw new BadRequestException('Order is no longer payable');
    }

    const transactionId = `mock_${this.randomTransactionId()}`;

    const paidOrder = await this.prisma.$transaction(async (tx) => {
      // Atomic conditional update: only flip from pending → paid. Two
      // concurrent pay requests cannot both succeed.
      const updateResult = await tx.order.updateMany({
        where: { id: orderId, status: OrderStatus.pending },
        data: {
          status: OrderStatus.paid,
          paidAt: new Date(),
          // 离开 pending → 释放 pending_key(可空唯一列), 允许后续再下单
          pendingKey: null,
          // Prisma 只允许真实支付渠道枚举；mock 体现在 transactionId，
          // 不能写入一个 schema 不接受的 "mock" paymentMethod。
          paymentMethod: paymentMethod ?? existing.paymentMethod ?? PaymentMethod.alipay,
          transactionId,
        },
      });
      if (updateResult.count === 0) {
        throw new ConflictException('Order already processed');
      }

      if (existing.type === OrderType.course && existing.courseId) {
        const courseId = existing.courseId;
        await tx.enrollment.upsert({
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
            source: 'order',
          },
          create: { userId, courseId, source: 'order' },
        });
        // P0-1: 记录"这笔订单授予了课程访问权", 退款时只撤销这一条
        await this.enrollmentGrants.grant(tx, {
          userId,
          targetType: 'course',
          targetId: courseId,
          source: 'order',
          refId: orderId,
        });
      } else if (existing.type === OrderType.degree && existing.degreeId) {
        const degreeId = existing.degreeId;
        await this.assertDegreeCoursesPublic(tx, degreeId);
        await tx.enrollment.upsert({
          where: {
            userId_degreeId: {
              userId,
              degreeId,
            },
          },
          update: {
            deletedAt: null,
            expiresAt: null,
            enrolledAt: new Date(),
            source: 'order',
          },
          create: { userId, degreeId, source: 'order' },
        });
        await this.enrollmentGrants.grant(tx, {
          userId,
          targetType: 'degree',
          targetId: degreeId,
          source: 'order',
          refId: orderId,
        });
        await this.enrollAllDegreeCoursesTx(tx, userId, degreeId);
      }

      return tx.order.findUnique({ where: { id: orderId } });
    });

    await this.auditLog.log({
      userId,
      action: 'order.pay',
      entity: 'Order',
      entityId: orderId,
      details: { paymentMethod, transactionId, type: existing.type },
    });
    await this.notificationService.create({
      userId,
      type: 'order',
      title: '支付成功',
      body: '订单已支付成功，相关课程内容现已解锁。',
      linkUrl: `/dashboard/orders/${orderId}`,
    });
    if (existing.type === OrderType.degree && existing.degreeId) {
      await this.progressService.issueDegreeCertificateIfCompleted(userId, existing.degreeId);
    }

    return paidOrder;
  }

  private randomTransactionId(): string {
    // Security: replace Date.now() in transaction IDs with a random component
    // so they cannot be guessed / replayed.
    const { randomBytes } = require('crypto') as typeof import('crypto');
    return randomBytes(8).toString('hex');
  }

  async cancel(userId: string, orderId: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('Order not found');
    // 他人订单统一按 404 处理(与 findOrderById / refundOrder 一致)
    if (order.userId !== userId) throw new NotFoundException('Order not found');
    if (order.status === OrderStatus.paid) {
      throw new BadRequestException('Paid order cannot be cancelled');
    }
    const updated = await this.prisma.order.update({
      where: { id: orderId },
      // 离开 pending → 释放 pending_key, 用户可以重新下单
      data: { status: OrderStatus.expired, pendingKey: null },
    });
    await this.auditLog.log({
      userId,
      action: 'order.cancel',
      entity: 'Order',
      entityId: orderId,
    });
    return updated;
  }

  /**
   * 申请退款 (P1-8 升级): 落地 USER_MANUAL §12.4 退款规则
   *
   * 规则(分订单类型):
   *   课程订单:
   *     - 未开始(0 ProgressRecord)              → 全额退
   *     - 已开始 < 7 天 + 进度 < 20%            → 95% 退(扣 5% 手续费)
   *     - 其他(已学 / 超 7 天 / 进度 ≥ 20%)    → 不支持
   *   学位订单:
   *     - 所有关联课程都没开始                  → 全额退
   *     - 任一课程已开始                        → 不支持
   *
   * 计算进度:已完成 lesson 数 / 课程总 lesson 数
   *
   * 真实流程在 P1-6 Stripe webhook 接入后改用 async refund。
   */
  async refundOrder(userId: string, orderId: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('Order not found');
    if (order.userId !== userId) throw new NotFoundException('Order not found');
    if (order.status !== OrderStatus.paid) {
      throw new BadRequestException('Only paid orders can be refunded');
    }

    const fullAmount = Number(order.amount);
    let feeRate = 0;
    let refundAmount = fullAmount;

    // 原子更新订单状态并撤销"这笔订单授予的访问权"。
    // P0-1: 撤权依据从可被覆盖的 enrollment.source 换成授权账本
    // (enrollment_grants) —— 退款只撤销本订单对应的那条授权, 用户通过别的
    // 来源(学位 / 免费直授 / 其它已支付订单)拿到的访问权不受影响。
    const updated = await this.prisma.$transaction(async (tx) => {
      // 1) 校验规则(放进事务内: 并发补一条完成记录不能让"已开始"的订单
      //    按"未开始"全退)
      const check = await this.checkRefundEligibility(tx, userId, order);
      if (!check.allowed) {
        throw new BadRequestException(check.reason);
      }
      // 2) 计算退款金额(可能扣 5% 手续费)
      feeRate = check.feeRate ?? 0;
      refundAmount = feeRate ? fullAmount * (1 - feeRate) : fullAmount;

      // 原子状态守卫: 仅 paid 可转 refunded。并发第二次退款会在此 updateMany 命中 0 行
      // 而被拒, 避免一条已付订单被重复走完退款路径。
      const claim = await tx.order.updateMany({
        where: { id: orderId, status: OrderStatus.paid },
        data: { status: OrderStatus.refunded, pendingKey: null },
      });
      if (claim.count === 0) {
        throw new BadRequestException('订单状态已变化, 无法再次退款');
      }
      const result = await tx.order.findUniqueOrThrow({ where: { id: orderId } });

      if (order.type === OrderType.course && order.courseId) {
        const courseId = order.courseId;
        // 只撤销"这笔订单"授予的课程授权
        await this.enrollmentGrants.revoke(tx, {
          userId,
          source: 'order',
          refId: orderId,
          targetType: 'course',
          targetIds: [courseId],
        });
        // 授权账本里还有别的有效来源(如学位带出) → 课程访问权保留;
        // 一条都不剩 → 收回这门课的访问权。
        await this.enrollmentGrants.syncEnrollment(tx, {
          userId,
          targetType: 'course',
          targetId: courseId,
        });
      } else if (order.type === OrderType.degree && order.degreeId) {
        const degreeId = order.degreeId;
        await this.enrollmentGrants.revoke(tx, {
          userId,
          source: 'order',
          refId: orderId,
          targetType: 'degree',
          targetIds: [degreeId],
        });
        // 学位本身若已无有效授权, 连带撤销该学位带出的课程授权;
        // 若学位授权仍然有效(例如管理员另行授予), 课程访问权不动。
        const degreeStillGranted = await this.enrollmentGrants.hasActive(tx, {
          userId,
          targetType: 'degree',
          targetId: degreeId,
        });
        if (!degreeStillGranted) {
          const links = await tx.degreeCourse.findMany({
            where: { degreeId },
            select: { courseId: true },
          });
          const courseIds = links.map((link) => link.courseId);
          await this.enrollmentGrants.revoke(tx, {
            userId,
            source: 'degree',
            refId: degreeId,
            targetType: 'course',
            targetIds: courseIds,
          });
          for (const courseId of courseIds) {
            await this.enrollmentGrants.syncEnrollment(tx, {
              userId,
              targetType: 'course',
              targetId: courseId,
            });
          }
        }
        await this.enrollmentGrants.syncEnrollment(tx, {
          userId,
          targetType: 'degree',
          targetId: degreeId,
        });
      }
      return result;
    });
    await this.auditLog.log({
      userId,
      action: 'order.refund',
      entity: 'Order',
      entityId: orderId,
      details: {
        reason: 'user_request',
        feeRate,
        refundAmount,
        originalAmount: fullAmount,
      },
    });
    await this.notificationService.create({
      userId,
      type: 'order',
      title: '退款申请已完成',
      body: `订单退款已处理，退款金额 ¥${refundAmount.toFixed(2)}。`,
      linkUrl: `/dashboard/orders/${orderId}`,
    });
    return { ...updated, refundAmount };
  }

  /**
   * 校验退款资格(纯函数,可在退款按钮 disable 时调用)
   * 返回:
   *   - { allowed: true, feeRate?: 0 | 0.05 }  允许退,feeRate = 0 全退 / 0.05 扣手续费
   *   - { allowed: false, reason: string }     不允许
   */
  private async checkRefundEligibility(
    client: Pick<PrismaService, 'progressRecord' | 'lesson' | 'degreeCourse'>,
    userId: string,
    order: { type: OrderType; courseId: string | null; degreeId: string | null; paidAt: Date | null },
  ): Promise<{ allowed: true; feeRate?: number } | { allowed: false; reason: string }> {
    // 兜底:没 paidAt 当作"刚支付",从现在算
    const paidAt = order.paidAt ?? new Date();
    const daysSincePaid = (Date.now() - paidAt.getTime()) / (1000 * 60 * 60 * 24);

    if (order.type === OrderType.course) {
      if (!order.courseId) {
        return { allowed: false, reason: '订单缺少课程 ID' };
      }
      // 计算课程进度
      const [completed, total] = await Promise.all([
        client.progressRecord.count({
          where: {
            userId,
            courseId: order.courseId,
            status: 'completed',
          },
        }),
        // 分母口径与证书分母(progress.service.ts)一致: 只算可见课时
        // (章节未删 + 课时未删 + 未隐藏), 否则同一进度在退款页与证书页
        // 会得出两个结论。
        client.lesson.count({
          where: {
            chapter: { courseId: order.courseId, deletedAt: null },
            deletedAt: null,
            isHidden: false,
          },
        }),
      ]);

      // 规则 1: 未开始
      if (completed === 0) {
        return { allowed: true, feeRate: 0 };
      }
      // 规则 2: 7 天内 + 进度 < 20%
      const progress = total > 0 ? completed / total : 0;
      if (daysSincePaid < 7 && progress < 0.2) {
        return { allowed: true, feeRate: 0.05 };
      }
      // 规则 3: 其他
      if (daysSincePaid >= 7) {
        return { allowed: false, reason: '已超过 7 天退款窗口,无法退款' };
      }
      return { allowed: false, reason: `学习进度 ${(progress * 100).toFixed(0)}% ≥ 20%,无法退款` };
    }

    if (order.type === OrderType.degree) {
      if (!order.degreeId) {
        return { allowed: false, reason: '订单缺少学位 ID' };
      }
      // 规则 4: 所有关联课程都未开始
      const links = await client.degreeCourse.findMany({
        where: { degreeId: order.degreeId },
        select: { courseId: true },
      });
      const courseIds = links.map((l) => l.courseId);
      if (courseIds.length === 0) {
        return { allowed: true, feeRate: 0 }; // 没关联课程,容许退
      }
      const startedCount = await client.progressRecord.count({
        where: {
          userId,
          courseId: { in: courseIds },
          status: { in: ['in_progress', 'completed'] },
        },
      });
      if (startedCount === 0) {
        return { allowed: true, feeRate: 0 };
      }
      return {
        allowed: false,
        reason: '学位关联课程中已有学习记录,学位不支持退款',
      };
    }

    return { allowed: false, reason: '不支持的订单类型' };
  }

  /**
   * 报名学位同步报名旗下所有课程(事务版 enrollAllDegreeCoursesTx)。
   */
  // Transaction-bound variant of enrollAllDegreeCourses for atomic pay flow.
  private async enrollAllDegreeCoursesTx(
    tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
    userId: string,
    degreeId: string,
  ) {
    const links = await tx.degreeCourse.findMany({
      where: { degreeId, course: PUBLIC_COURSE_WHERE },
      select: { courseId: true },
    });
    for (const link of links) {
      const courseId = link.courseId;
      // 先写授权再落报名行: 报名行的 source 是"最强有效授权来源"的派生值
      await this.enrollmentGrants.grant(tx, {
        userId,
        targetType: 'course',
        targetId: courseId,
        source: 'degree',
        refId: degreeId,
      });
      await this.enrollmentGrants.syncEnrollment(tx, {
        userId,
        targetType: 'course',
        targetId: courseId,
      });
    }
  }

  private async assertDegreeCoursesPublic(
    client: Pick<PrismaService, 'degreeCourse'>,
    degreeId: string,
  ) {
    const [total, publicCount] = await Promise.all([
      client.degreeCourse.count({ where: { degreeId } }),
      client.degreeCourse.count({
        where: { degreeId, course: PUBLIC_COURSE_WHERE },
      }),
    ]);
    if (total !== publicCount) {
      throw new BadRequestException('Degree contains unavailable courses');
    }
  }

  private isEnrollmentActive(
    enrollment: { deletedAt?: Date | null; expiresAt?: Date | null } | null,
  ) {
    return !!enrollment
      && enrollment.deletedAt == null
      && (enrollment.expiresAt == null || enrollment.expiresAt > new Date());
  }

  /**
   * P1-1: pending 订单占用的唯一键。
   * MySQL 没有"部分唯一索引", 用可空唯一列模拟 —— 只有 pending 订单写这个键,
   * 订单离开 pending 状态即置 NULL(唯一索引允许多个 NULL)。
   */
  private pendingKey(
    userId: string,
    type: OrderType,
    courseId?: string | null,
    degreeId?: string | null,
  ) {
    return `${userId}|${type}|${courseId ?? ''}|${degreeId ?? ''}`;
  }

  private isUniqueViolation(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      (error as { code?: unknown }).code === 'P2002'
    );
  }
}

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NOTIFICATION_TYPES, type NotificationType } from '@secondplanet/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { DEFAULT_COMPACT_PAGE_SIZE, MAX_PAGE_SIZE } from '../../common/pagination';

/**
 * NotificationService — P1-7 通知中心
 *
 * 重写自 P0 阶段 enterprise-inquiry email 通知专用,扩展为:
 *  1. CRUD: list / unreadCount / markRead / markAllRead / softDelete
 *  2. 4 类:type = 'announcement' | 'comment' | 'hackathon' | 'order'
 *  3. 触发点钩子:create() 接收 userId,业务侧在 comment/enroll/hackathon-deadline
 *     事件中调用(本任务**不**接入触发点,只暴露 API,P2 接入)
 *  4. 多通道:写库即"站内通知"；企业咨询在 Resend 配置完整时发送邮件。
 *
 * 4 类 (spec §7.2 P1-7):
 *   - announcement: 系统公告 / 课程更新
 *   - comment:      评论 @ 提及 / 讲师回复
 *   - hackathon:    黑客松截止提醒 / 评审结果
 *   - order:        订单支付成功 / 退款
 *
 * 通知类型的**唯一事实源**在 @secondplanet/shared-types (NOTIFICATION_TYPES),
 * 与 prisma/schema.prisma 的 NotificationKind enum 一一对应; 本文件不再自留一份。
 */
export { NOTIFICATION_TYPES };
export type { NotificationType };

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType | string; // string 兜底,后续扩展可走 enum
  title: string;
  body: string;
  linkUrl?: string | null;
}

export interface ListNotificationsQuery {
  page?: number;
  limit?: number;
  unreadOnly?: boolean;
  type?: string; // 'announcement' | 'comment' | 'hackathon' | 'order' | 'all'
  includeDeleted?: boolean;
}

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  // ============================================================
  // CRUD — 控制器直接调用
  // ============================================================

  /**
   * 列出当前用户通知 + 返回分页信息 + 未读数。
   * 软删过滤:默认隐藏 deletedAt 非空的。
   *
   * 字段语义(2026-08-08 修, v1.5.5):
   *   - total      = 当前过滤范围内(用户+未删+type/unreadOnly)的总条数, 用于分页
   *   - unreadCount = 用户站内总未读数(忽略 type / unreadOnly 过滤), 用于 bell 角标
   *   - hasMore    = 当前页是否还有下一页(用 items.length === limit 推断, 不完全准确但够用)
   *
   * 之前 total 错误地统计"未读"(`{ ...where, isRead: false }`), 致使非 unreadOnly
   * 筛选下的分页 total 永远小于真实总条数, 客户端分页器算不出真实页数。修。
   */
  async list(userId: string, q: ListNotificationsQuery = {}) {
    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, Number(q.limit) || DEFAULT_COMPACT_PAGE_SIZE));
    const unreadOnly = !!q.unreadOnly;

    const where: {
      userId: string;
      isRead?: boolean;
      type?: 'announcement' | 'comment' | 'hackathon' | 'order';
      deletedAt: null;
    } = { userId, deletedAt: null };
    if (unreadOnly) where.isRead = false;
    if (q.type && q.type !== 'all') where.type = q.type as 'announcement' | 'comment' | 'hackathon' | 'order';

    const [items, total, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      // total = 当前过滤范围的总条数(包含已读 + 未读, 仅受 where 的 type / unreadOnly 影响)
      this.prisma.notification.count({ where }),
      // unreadCount = 用户站内总未读, 始终忽略 type/unreadOnly 过滤, 给 bell 角标稳定
      this.prisma.notification.count({
        where: { userId, isRead: false, deletedAt: null },
      }),
    ]);

    return {
      items,
      page,
      limit,
      total, // 当前过滤范围的总条数(分页用)
      unreadCount, // 站内总未读(bell 角标用)
      hasMore: items.length === limit,
    };
  }

  async unreadCount(userId: string): Promise<number> {
    return this.prisma.notification.count({
      where: { userId, isRead: false, deletedAt: null },
    });
  }

  /**
   * 标已读。已读/已删 → 返回 false 便于 controller 决定 404/200。
   */
  async markRead(userId: string, id: string): Promise<boolean> {
    const existing = await this.prisma.notification.findFirst({
      where: { id, userId, deletedAt: null },
      select: { id: true, isRead: true },
    });
    if (!existing) return false;
    if (existing.isRead) return true; // 幂等

    await this.prisma.notification.update({
      where: { id },
      data: { isRead: true, readAt: new Date() },
    });
    return true;
  }

  /**
   * 全部标已读。返回受影响条数。
   */
  async markAllRead(userId: string): Promise<number> {
    const result = await this.prisma.notification.updateMany({
      where: { userId, isRead: false, deletedAt: null },
      data: { isRead: true, readAt: new Date() },
    });
    return result.count;
  }

  /**
   * 软删单条。
   */
  async softDelete(userId: string, id: string): Promise<boolean> {
    const existing = await this.prisma.notification.findFirst({
      where: { id, userId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) return false;
    await this.prisma.notification.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    return true;
  }

  /**
   * 清空已读 — 批量软删所有 isRead=true 的通知。
   */
  async clearRead(userId: string): Promise<number> {
    const result = await this.prisma.notification.updateMany({
      where: { userId, isRead: true, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    return result.count;
  }

  // ============================================================
  // 触发点 — create() 业务侧调用
  // ============================================================

  /**
   * 创建一条站内通知(可选手:同时发邮件)。
   *
   * P1-7 任务要求**不**实现具体触发点(评论@/报名/黑客松截止),但 API
   * 必须先到位,后续 P2 在 comment / enrollment / hackathon service
   * 注入本 service 并调用。
   *
   * TODO(P2 触发点接入):
   *   - comment.service: @-mention 解析 → 通知被 @ 的讲师
   *   - enrollment.service: 新学员报名 → 通知讲师
   *   - hackathon.service: 截止前 24h cron → 通知已报名用户
   */
  async create(input: CreateNotificationInput): Promise<{ id: string }> {
    // 防御:非法 type 兜底(后续扩 enum 可去)
    const safeType: NotificationType = (NOTIFICATION_TYPES as readonly string[]).includes(input.type)
      ? (input.type as NotificationType)
      : 'announcement';

    const n = await this.prisma.notification.create({
      data: {
        userId: input.userId,
        type: safeType,
        title: input.title,
        body: input.body,
        linkUrl: input.linkUrl ?? null,
      },
      select: { id: true },
    });

    // 同时打印日志,生产可换 email provider
    this.logger.log(
      `[Notification] user=${input.userId} type=${safeType} title="${input.title}"`,
    );

    // P1-7 暂不接 email,留 hook 等 P1-8 sendgrid
    // (保留原 enterprise-inquiry 邮件能力在 service 上,本函数只发站内)
    return n;
  }

  // ============================================================
  // 企业咨询邮件通道
  // ============================================================

  async sendEnterpriseInquiryNotification(data: {
    name: string;
    email: string;
    company: string;
    teamSize: string;
    phone?: string;
    topic: string;
    description?: string;
  }) {
    const subject = `【企业咨询】${data.company} - ${data.topic}`;
    const body = this.buildEnterpriseInquiryEmail(data);
    const recipient =
      this.config.get<string>('ENTERPRISE_NOTIFY_EMAIL')?.trim() ||
      'admin-console';

    try {
      await this.send({ to: recipient, subject, body });
    } catch (error) {
      // 咨询已经持久化，邮件投递失败不能让客户端重试并制造重复记录。
      this.logger.error(
        `Enterprise inquiry email delivery failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    this.logger.log(
      `[Enterprise Inquiry Notification]\n  To: ${recipient}\n  Subject: ${subject}\n  Body:\n${body}`,
    );
  }

  private buildEnterpriseInquiryEmail(data: {
    name: string;
    email: string;
    company: string;
    teamSize: string;
    phone?: string;
    topic: string;
    description?: string;
  }): string {
    return [
      `【企业咨询报名】`,
      ``,
      `姓名：${data.name}`,
      `邮箱：${data.email}`,
      `公司：${data.company}`,
      `团队规模：${data.teamSize} 人`,
      data.phone ? `电话：${data.phone}` : '',
      ``,
      `培训主题：${data.topic}`,
      data.description ? `\n详细描述：\n${data.description}` : '',
      ``,
      `提交时间：${new Date().toLocaleString('zh-CN')}`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  private async send(opts: { to: string; subject: string; body: string }) {
    const apiKey = this.config.get<string>('RESEND_API_KEY')?.trim();
    const from = this.config.get<string>('MAIL_FROM')?.trim();
    if (!apiKey || !from || opts.to === 'admin-console') {
      this.logger.warn(
        '[notification] Enterprise email is not configured; inquiry remains available in admin',
      );
      return;
    }

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'User-Agent': 'SecondPlanet/1.0',
      },
      body: JSON.stringify({
        from,
        to: [opts.to],
        subject: opts.subject,
        text: opts.body,
      }),
    });
    if (!response.ok) {
      throw new Error(`Resend returned HTTP ${response.status}`);
    }
    this.logger.log(`[email:resend] to=${opts.to} subject=${opts.subject}`);
  }
}

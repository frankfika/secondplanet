/**
 * 通知类型 (NotificationKind) 的**唯一事实源**。
 *
 * 之前这个概念在仓库里有 4 份声明:
 *   1. prisma/schema.prisma:725  NotificationKind enum  (DB 实际用, 本轮不动 schema)
 *   2. apps/api/.../notification.service.ts:21-27  NOTIFICATION_TYPES (API 实际用)
 *   3. packages/shared-types/src/index.ts:57        NotificationType (无人用)
 *   4. apps/web/src/lib/notificationsApi.ts:14       `| string` 放宽版 (web 侧, 本轮不动)
 *
 * 现在 API 与 shared-types 共用本文件; 加一种通知类型只需改 schema enum + 这里。
 * 写库前的兜底过滤 (非法 type → 'announcement') 仍保留在 notification.service.ts。
 */
export declare const NOTIFICATION_TYPES: readonly ["announcement", "comment", "hackathon", "order"];
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
//# sourceMappingURL=notifications.d.ts.map
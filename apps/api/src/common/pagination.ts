/**
 * pagination.ts — 列表接口的分页参数上限 / 默认值
 *
 * P2-5 2026-11-27: 分页上限之前散在 5 处且不一致 (learning-events 100 /
 * notification 100 / learning-projects 50 / ai-operations 100), 加一处新的列表
 * 接口就可能再漂一次。现在统一到这里。
 *
 * 取值说明:
 *   - MAX_PAGE_SIZE 统一到多数派 100。只有 learning-projects 的 DTO 上限从
 *     50 放宽到 100 —— 是**放宽**不是收紧, 既有请求行为不变。
 *   - 默认页大小保持各接口原值: 通用列表 50 条, 密集列表 (通知中心 /
 *     学习项目列表) 20 条。改默认值会改变"客户端不传 limit 时"的返回条数,
 *     属于对外行为变更, 本轮不动。
 */

/** 所有列表接口的分页上限 */
export const MAX_PAGE_SIZE = 100;

/** 通用列表接口的默认页大小 */
export const DEFAULT_PAGE_SIZE = 50;

/** 密集列表接口 (通知中心 / 学习项目列表) 的默认页大小 */
export const DEFAULT_COMPACT_PAGE_SIZE = 20;

export function parsePage(raw: unknown, fallback = 1): number {
  const n = typeof raw === 'number' ? raw : parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.floor(n);
}

export function parseLimit(raw: unknown, fallback = 20, max = MAX_PAGE_SIZE): number {
  const safeMax = Math.max(1, max);
  const safeFallback = Math.min(safeMax, Math.max(1, fallback));
  const n = typeof raw === 'number' ? raw : parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(n) || n < 1) return safeFallback;
  return Math.min(safeMax, Math.floor(n));
}

import type { HackathonStatus } from '@secondplanet/shared-types';
import { useEnum } from '../../lib/cms';

// Fallback(API 失败时) —— 跟 review/cms-audit-labels.md §3 hackathon_status 当前值一致
// 白底徽章在暗色模式下保持白底 + 深色文字(brutalist 白块),不翻转文字色。
const FALLBACK_STYLE: Record<HackathonStatus, string> = {
  upcoming: 'bg-neutral-900 text-neutral-0 border-neutral-900 dark:border-neutral-700',
  active: 'bg-neutral-0 text-neutral-900 border-neutral-900 dark:border-neutral-700',
  judging: 'bg-neutral-900 text-neutral-0 border-neutral-900 dark:border-neutral-700',
  finished: 'bg-neutral-0 text-neutral-600 border-neutral-600',
  cancelled: 'bg-neutral-0 text-neutral-900 border-neutral-900 dark:border-neutral-700 line-through',
};

interface HackathonStatusBadgeProps {
  status: HackathonStatus;
  className?: string;
}

export function HackathonStatusBadge({ status, className = '' }: HackathonStatusBadgeProps) {
  const { getLabel, getColor } = useEnum('hackathon_status');
  const apiColor = getColor(status);
  // 优先 API colorClass(可能有 dark mode),fallback 走原 brutalist 硬编码
  const styleClass = apiColor ?? FALLBACK_STYLE[status];
  return (
    <span
      className={`inline-flex items-center text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 border ${styleClass} ${className}`}
    >
      {getLabel(status)}
    </span>
  );
}

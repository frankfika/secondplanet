import type { HackathonStatus } from '@secondplanet/shared-types';
import { useEnum } from '../../lib/cms';

// 按赛事阶段赋予清晰的语义色，避免全站单调同色
const STYLE: Record<HackathonStatus, { cls: string; dot: string }> = {
  active: { cls: 'bg-brand-50 text-brand-700', dot: 'bg-brand-500' },
  upcoming: { cls: 'bg-info-100 text-info-700', dot: 'bg-info-500' },
  judging: { cls: 'bg-neutral-100 text-neutral-600', dot: 'bg-neutral-400' },
  finished: { cls: 'bg-neutral-100 text-neutral-600', dot: 'bg-neutral-400' },
  cancelled: { cls: 'bg-neutral-100 text-neutral-400', dot: 'bg-neutral-300' },
};

const FALLBACK_LABEL: Record<HackathonStatus, string> = {
  upcoming: '即将开始',
  active: '进行中',
  judging: '已结束',
  finished: '已结束',
  cancelled: '已取消',
};

interface HackathonStatusBadgeProps {
  status: HackathonStatus;
  className?: string;
}

export function HackathonStatusBadge({ status, className = '' }: HackathonStatusBadgeProps) {
  const { getLabel } = useEnum('hackathon_status');
  const normalizedStatus: HackathonStatus = status === 'judging' ? 'finished' : status;
  const style = STYLE[normalizedStatus] ?? STYLE.finished;
  const label = getLabel(normalizedStatus) || FALLBACK_LABEL[normalizedStatus] || normalizedStatus;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${style.cls} ${className}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      {label}
    </span>
  );
}

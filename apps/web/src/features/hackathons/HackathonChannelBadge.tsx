import type { HackathonChannel } from '@secondplanet/shared-types';
import { cn } from '../../lib/cn';

// 合作黑客松用强调色, 自由报名用次要中性色
const STYLE: Record<HackathonChannel, { cls: string; label: string }> = {
  partner: { cls: 'bg-brand-700 text-ink-fg', label: '合作' },
  open: { cls: 'bg-neutral-100 text-neutral-600', label: '自由报名' },
};

interface HackathonChannelBadgeProps {
  channel?: HackathonChannel | null;
  className?: string;
}

export function HackathonChannelBadge({ channel, className = '' }: HackathonChannelBadgeProps) {
  if (!channel || !STYLE[channel]) return null;
  const style = STYLE[channel];
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
        style.cls,
        className,
      )}
    >
      {style.label}
    </span>
  );
}

import { Link } from 'react-router-dom';
import { Calendar, MapPin, Users, ArrowRight } from 'lucide-react';
import type { HackathonListItem, HackathonStatus } from '@secondplanet/shared-types';
import { HackathonStatusBadge } from './HackathonStatusBadge';
import { CountdownChip } from '../../components/CountdownChip';
import { I18nText } from '../../components/I18nText';
import { useLocaleDate } from '../../hooks/useLocaleDate';
import { useI18n } from '../../lib/cms';
import { cn } from '../../lib/cn';

interface HackathonCardProps {
  hackathon: HackathonListItem;
  isOrganizer?: boolean;
}

const DATE_BOX_TINT: Record<HackathonStatus, { box: string; month: string; day: string }> = {
  active: { box: 'bg-brand-50/80 border-brand-100', month: 'text-brand-700', day: 'text-neutral-900' },
  upcoming: { box: 'bg-info-100/70 border-info-100', month: 'text-info-700', day: 'text-neutral-900' },
  judging: { box: 'bg-neutral-50 border-neutral-200', month: 'text-neutral-500', day: 'text-neutral-700' },
  finished: { box: 'bg-neutral-50 border-neutral-200', month: 'text-neutral-500', day: 'text-neutral-700' },
  cancelled: { box: 'bg-neutral-50 border-neutral-200', month: 'text-neutral-400', day: 'text-neutral-500' },
};

export function HackathonCard({ hackathon, isOrganizer }: HackathonCardProps) {
  const { t } = useI18n();
  const { locale } = useLocaleDate();
  const formatRange = (d: Date | string) =>
    new Date(d).toLocaleDateString(locale, { month: 'short', day: 'numeric' });

  const countdownTarget =
    hackathon.status === 'upcoming' && hackathon.registerDeadline
      ? hackathon.registerDeadline
      : hackathon.startDate;
  const countdownPrefix =
    hackathon.status === 'upcoming' && hackathon.registerDeadline
      ? '距报名截止'
      : hackathon.status === 'upcoming'
        ? t('hackathon.countdown.to_start', '距开赛')
        : t('hackathon.countdown.to_begin', '距开始');

  const isRegistered = hackathon.myRegistration?.status === 'registered';
  const canRegister = hackathon.status === 'active' || hackathon.status === 'upcoming';
  const tint = DATE_BOX_TINT[hackathon.status] ?? DATE_BOX_TINT.finished;

  return (
    <Link
      to={`/hackathons/${hackathon.id}`}
      className="group grid grid-cols-1 md:grid-cols-12 items-center gap-4 md:gap-6 p-5 md:p-6 bg-neutral-0 hover:bg-neutral-50/70 transition-colors"
    >
      {/* 日期卡（按赛事阶段着色） */}
      <div className={cn('hidden md:flex md:col-span-2 flex-col rounded-xl border p-3 text-center', tint.box)}>
        <span className={cn('text-[11px] font-semibold', tint.month)}>
          {new Date(hackathon.startDate).toLocaleDateString(locale, { month: 'short' })}
        </span>
        <span className={cn('text-2xl font-bold tabular-nums tracking-tight leading-none mt-1', tint.day)}>
          {new Date(hackathon.startDate).getDate()}
        </span>
        <span className="text-[11px] text-neutral-500 mt-0.5">
          - {new Date(hackathon.endDate).getDate()} 日
        </span>
      </div>

      {/* 内容区 */}
      <div className="md:col-span-7 min-w-0">
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <HackathonStatusBadge status={hackathon.status} />
          {isRegistered && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full border border-brand-300 text-brand-700 text-xs font-medium">
              <I18nText k="hackathon.registered" default="已报名" />
            </span>
          )}
          {isOrganizer && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full border border-neutral-300 text-neutral-700 text-xs font-medium">
              <I18nText k="hackathon.organizer_badge" default="我主办的" />
            </span>
          )}
        </div>

        <h3 className="text-lg font-semibold tracking-tight leading-snug truncate mb-1 text-neutral-900 group-hover:text-brand-700 transition-colors">
          {hackathon.title}
        </h3>
        <p className="text-sm text-neutral-600 line-clamp-1 mb-2.5 leading-relaxed">
          {hackathon.description}
        </p>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-neutral-500">
          <span className="flex md:hidden items-center gap-1">
            <Calendar className="w-3.5 h-3.5" />
            {formatRange(hackathon.startDate)} - {formatRange(hackathon.endDate)}
          </span>
          {hackathon.location && (
            <span className="flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" /> {hackathon.location}
            </span>
          )}
          <span className="flex items-center gap-1">
            <Users className="w-3.5 h-3.5" /> {hackathon.minTeamSize}-{hackathon.maxTeamSize}{' '}
            <I18nText k="hackathon.people" default="人" />
          </span>
          {(hackathon.status === 'upcoming' || hackathon.status === 'active') && (
            <CountdownChip
              deadline={countdownTarget}
              prefix={countdownPrefix}
              className="!bg-transparent !px-0 !text-cert-700 !font-medium"
            />
          )}
        </div>
      </div>

      {/* 右侧清晰行动出口 */}
      <div className="md:col-span-3 flex items-center md:justify-end">
        {isRegistered ? (
          <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-brand-50 text-brand-700 text-xs font-semibold">
            <span>进入参赛</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </span>
        ) : canRegister ? (
          <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-brand-700 text-ink-fg text-xs font-semibold group-hover:bg-brand-900 transition-colors">
            <span>立即报名</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-neutral-500 group-hover:text-neutral-900">
            <span>查看详情</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </span>
        )}
      </div>
    </Link>
  );
}

import { Link } from 'react-router-dom';
import { Calendar, MapPin, Users, ArrowUpRight } from 'lucide-react';
import type { HackathonListItem } from '@secondplanet/shared-types';
import { HackathonStatusBadge } from './HackathonStatusBadge';
import { CountdownChip } from '../../components/CountdownChip';
import { I18nText } from '../../components/I18nText';
import { useLocaleDate } from '../../hooks/useLocaleDate';
import { useI18n } from '../../lib/cms';

interface HackathonCardProps {
  hackathon: HackathonListItem;
  isOrganizer?: boolean;
}

export function HackathonCard({ hackathon, isOrganizer }: HackathonCardProps) {
  const { t } = useI18n();
  const { locale } = useLocaleDate();
  const formatRange = (d: Date | string) =>
    new Date(d).toLocaleDateString(locale, { month: 'short', day: 'numeric' });

  // 倒计时目标优先级:registerDeadline > startDate
  // status === 'upcoming' 时优先显示报名截止
  // 其他状态显示距开赛
  const countdownTarget =
    hackathon.status === 'upcoming' && hackathon.registerDeadline
      ? hackathon.registerDeadline
      : hackathon.startDate;
  const countdownPrefix =
    hackathon.status === 'upcoming' && hackathon.registerDeadline
      ? t('hackathon.countdown.register_deadline', '报名截止')
      : hackathon.status === 'upcoming'
        ? t('hackathon.countdown.to_start', '距开赛')
        : t('hackathon.countdown.to_begin', '距开始');

  return (
    <Link
      to={`/hackathons/${hackathon.id}`}
      className="group grid grid-cols-12 items-center gap-4 md:gap-6 p-5 md:p-6 bg-neutral-0 hover:bg-neutral-50 transition-colors"
    >
      {/* Date stamp */}
      <div className="col-span-3 md:col-span-2 flex flex-col rounded-lg border border-neutral-200 p-3 text-center bg-neutral-50">
        <span className="text-[11px] font-medium text-brand-900">
          {new Date(hackathon.startDate).toLocaleDateString(locale, { month: 'short' })}
        </span>
        <span className="text-2xl font-bold font-mono tracking-tight leading-none mt-1 text-neutral-900">
          {new Date(hackathon.startDate).getDate()}
        </span>
        <span className="text-[11px] text-neutral-500 mt-0.5">
          - {new Date(hackathon.endDate).getDate()} 日
        </span>
      </div>

      {/* Content */}
      <div className="col-span-8 md:col-span-9 min-w-0">
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <HackathonStatusBadge status={hackathon.status} />
          {hackathon.myRegistration?.status === 'registered' && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-brand-900 text-ink-fg dark:bg-brand-700 dark:text-neutral-950 text-[11px] font-medium">
              <I18nText k="hackathon.registered" default="已报名" />
            </span>
          )}
          {isOrganizer && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full border border-neutral-300 text-neutral-700 text-[11px] font-medium">
              <I18nText k="hackathon.organizer_badge" default="我主办的" />
            </span>
          )}
        </div>

        <h3 className="text-lg md:text-xl font-semibold tracking-tight leading-tight truncate mb-1 text-neutral-900 group-hover:text-brand-700 transition-colors">
          {hackathon.title}
        </h3>
        <p className="text-sm text-neutral-600 line-clamp-1 mb-2 leading-relaxed">
          {hackathon.description}
        </p>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-500">
          <span className="flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" />
            {formatRange(hackathon.startDate)} - {formatRange(hackathon.endDate)}
          </span>
          {hackathon.location && (
            <span className="flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" /> {hackathon.location}
            </span>
          )}
          <span className="flex items-center gap-1">
            <Users className="w-3.5 h-3.5" /> {hackathon.minTeamSize}-{hackathon.maxTeamSize} <I18nText k="hackathon.people" default="人" />
          </span>
          {(hackathon.status === 'upcoming' || hackathon.status === 'active') && (
            <CountdownChip
              deadline={countdownTarget}
              prefix={countdownPrefix}
              className="ml-1"
            />
          )}
        </div>
      </div>

      {/* Arrow */}
      <div className="col-span-1 flex items-center justify-end">
        <ArrowUpRight className="w-5 h-5 text-neutral-400 group-hover:text-brand-700 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
      </div>
    </Link>
  );
}

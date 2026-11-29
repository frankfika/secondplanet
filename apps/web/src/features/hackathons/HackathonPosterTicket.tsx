import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import type { HackathonChannel, HackathonStatus } from '@secondplanet/shared-types';
import { cn } from '../../lib/cn';
import { HackathonChannelBadge } from './HackathonChannelBadge';
import {
  isRealCoverImage,
  resolveHackathonArtwork,
  resolveHackathonPortraitArtwork,
} from '../home/WorkspaceCovers';

export interface HackathonPosterItem {
  id: string;
  title: string;
  tagline?: string | null;
  description?: string | null;
  bannerUrl?: string | null;
  portraitBannerUrl?: string | null;
  status: HackathonStatus;
  channel?: HackathonChannel;
  startDate: string | Date;
  endDate: string | Date;
  registerDeadline?: string | Date | null;
  location?: string | null;
  prizes?: string | null;
  _count?: { registrations?: number };
  myRegistration?: { id?: string; status: string; reviewStatus?: string | null } | null;
}

export function HackathonPosterTicket({
  hackathon,
  seed = 0,
  className,
}: {
  hackathon: HackathonPosterItem;
  seed?: number;
  className?: string;
}) {
  const [landscapeFallback, setLandscapeFallback] = useState(false);
  const [portraitFallback, setPortraitFallback] = useState(false);

  useEffect(() => {
    setLandscapeFallback(false);
    setPortraitFallback(false);
  }, [hackathon.bannerUrl, hackathon.portraitBannerUrl, hackathon.id]);

  const customBanner = isRealCoverImage(hackathon.bannerUrl) ? hackathon.bannerUrl.trim() : null;
  const customPortrait = isRealCoverImage(hackathon.portraitBannerUrl)
    ? hackathon.portraitBannerUrl.trim()
    : null;
  const portraitSrc =
    !portraitFallback && customPortrait
      ? customPortrait
      : resolveHackathonPortraitArtwork(hackathon.title, seed);
  const landscapeSrc =
    !landscapeFallback && customBanner ? customBanner : resolveHackathonArtwork(hackathon.title, seed);

  const startDate = new Date(hackathon.startDate);
  const endDate = new Date(hackathon.endDate);
  const calMonth = `${startDate.getMonth() + 1}月`;
  const calDay = String(startDate.getDate()).padStart(2, '0');
  const dateRange = `${startDate.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })} – ${endDate.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}`;

  const registered = hackathon.myRegistration?.status === 'registered';
  const isOpen = hackathon.status === 'active' || hackathon.status === 'upcoming';
  const registrations = hackathon._count?.registrations ?? 0;
  const deadlineTarget = hackathon.registerDeadline ? new Date(hackathon.registerDeadline) : startDate;
  const diffMs = isOpen ? deadlineTarget.getTime() - Date.now() : -1;
  const countdown =
    diffMs > 0
      ? diffMs >= 86_400_000
        ? `距截止 ${Math.floor(diffMs / 86_400_000)} 天`
        : `仅剩 ${Math.max(1, Math.floor(diffMs / 3_600_000))} 小时`
      : null;

  const detailHref = `/hackathons/${hackathon.id}`;
  const ctaHref = registered
    ? `${detailHref}?tab=participation`
    : isOpen
      ? `${detailHref}?register=1`
      : detailHref;

  const metaParts = [
    dateRange,
    hackathon.location || '线上',
    registrations > 0 ? `${registrations} 人已报名` : null,
  ].filter(Boolean);

  return (
    <article
      className={cn(
        'group rounded-2xl bg-neutral-0 border border-neutral-200/80 shadow-sm hover:shadow-md hover:border-neutral-300 transition-all overflow-hidden flex flex-col',
        className,
      )}
    >
      {/* 1. 响应式双尺寸海报（移动端 3:4 竖版 / 桌面端 16:10 横版）+ 日期角标 + 状态胶囊 */}
      <Link
        to={detailHref}
        className="block relative aspect-[3/4] max-h-[380px] sm:aspect-[16/10] sm:max-h-48 overflow-hidden bg-neutral-900"
      >
        <picture className="block w-full h-full">
          <source media="(max-width: 639px)" srcSet={portraitSrc} />
          <img
            src={landscapeSrc}
            alt={hackathon.title}
            onError={() => {
              if (!portraitFallback && customPortrait) setPortraitFallback(true);
              if (!landscapeFallback && customBanner) setLandscapeFallback(true);
            }}
            className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
          />
        </picture>

        <div className="absolute left-3 top-3 rounded-xl bg-neutral-0/95 backdrop-blur-sm px-2.5 py-1 text-center shadow-sm">
          <div className="text-[10px] font-bold text-brand-900 leading-none">{calMonth}</div>
          <div className="text-sm font-extrabold font-mono text-neutral-900 leading-tight mt-0.5">{calDay}</div>
        </div>

        <div className="absolute right-3 top-3">
          {registered ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-700 text-ink-fg px-2.5 py-0.5 text-[11px] font-semibold shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-ink-fg/90" aria-hidden="true" />
              已报名
            </span>
          ) : hackathon.status === 'active' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-700 text-ink-fg px-2.5 py-0.5 text-[11px] font-semibold shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-ink-fg animate-pulse" aria-hidden="true" />
              报名中
            </span>
          ) : hackathon.status === 'upcoming' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-info-700 text-ink-fg px-2.5 py-0.5 text-[11px] font-semibold shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-ink-fg animate-pulse" aria-hidden="true" />
              即将开赛
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full bg-neutral-0/90 backdrop-blur-sm text-neutral-600 px-2.5 py-0.5 text-[11px] font-medium shadow-sm">
              已结束
            </span>
          )}
        </div>
      </Link>

      {/* 2. 标题 + 倒计时与元信息 + 3. 高亮入场票 CTA */}
      <div className="p-4 flex-1 flex flex-col justify-between gap-4">
        <div>
          <Link to={detailHref} className="block">
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-neutral-900 group-hover:text-brand-900 transition-colors line-clamp-1">
              {hackathon.title}
            </h3>
          </Link>
          <div className="mt-1.5">
            <HackathonChannelBadge channel={hackathon.channel} />
          </div>
          {hackathon.tagline?.trim() && (
            <p className="mt-2 rounded-xl border-l-2 border-brand-500 bg-brand-50 px-3 py-2 text-xs font-semibold text-neutral-900 leading-snug line-clamp-2 flex items-start gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-brand-900 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{hackathon.tagline.trim()}</span>
            </p>
          )}
          <div className="mt-2 flex items-center gap-2 min-w-0">
            {countdown && (
              <span className="shrink-0 rounded-full bg-brand-50 text-brand-900 px-2 py-0.5 text-[10px] font-semibold">
                {countdown}
              </span>
            )}
            <p className="text-xs text-neutral-500 truncate tabular-nums">{metaParts.join(' · ')}</p>
          </div>
        </div>

        {registered ? (
          <Link
            to={ctaHref}
            className="inline-flex w-full h-10 items-center justify-center rounded-full bg-brand-50 text-brand-900 hover:bg-brand-100 text-xs font-semibold transition-colors"
          >
            已报名 · 查看详情
          </Link>
        ) : isOpen ? (
          <Link
            to={ctaHref}
            className="inline-flex w-full h-10 items-center justify-center rounded-full bg-brand-700 text-ink-fg hover:bg-brand-900 text-xs font-semibold transition-colors"
          >
            立即报名
          </Link>
        ) : (
          <Link
            to={ctaHref}
            className="inline-flex w-full h-10 items-center justify-center rounded-full bg-neutral-100 text-neutral-700 hover:bg-neutral-200 text-xs font-semibold transition-colors"
          >
            查看回顾
          </Link>
        )}
      </div>
    </article>
  );
}

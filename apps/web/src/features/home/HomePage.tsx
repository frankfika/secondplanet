/**
 * HomePage — 黑客松（现场活动舞台）与 课程（沉静书架式课程网格）视觉强区分首页
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BookOpen, Sparkles } from 'lucide-react';
import { Seo } from '../../components/Seo';
import { Card } from '../../components/ui/Card';
import { Skeleton } from '../../components/ui/Skeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { QueryErrorState } from '../../components/QueryErrorState';
import {
  CourseCoverArt,
  isRealCoverImage,
  resolveHackathonArtwork,
  resolveHackathonPortraitArtwork,
} from './WorkspaceCovers';
import type { HackathonPosterItem } from '../hackathons/HackathonPosterTicket';
import api from '../../lib/api';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { useAuthStore } from '../../stores/authStore';
import { useSiteSettings, useI18n, pickSite } from '../../lib/cms';
import { cn } from '../../lib/cn';

interface Course {
  id: string;
  title: string;
  description: string;
  thumbnail: string;
  duration: string;
  instructor: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';
  costType: 'free' | 'paid' | 'charity';
  price: number;
  tags: string;
  rating: number;
  reviewCount: number;
}

function formatCoursePrice(costType: 'free' | 'paid' | 'charity', price: number): string {
  if (costType === 'free') return '免费';
  if (costType === 'charity') return '公益';
  return `¥${Number(price).toFixed(0)}`;
}

function formatDateRange(start: string | Date, end: string | Date): string {
  const s = new Date(start);
  const e = new Date(end);
  return `${s.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })} – ${e.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}`;
}

function formatCalendarStub(input: string | Date): { month: string; day: string } {
  const d = new Date(input);
  return {
    month: `${d.getMonth() + 1}月`,
    day: String(d.getDate()).padStart(2, '0'),
  };
}

function formatCountdownTag(deadline?: string | Date | null, fallbackStart?: string | Date): string | null {
  const target = deadline ? new Date(deadline) : fallbackStart ? new Date(fallbackStart) : null;
  if (!target || Number.isNaN(target.getTime())) return null;
  const diffMs = target.getTime() - Date.now();
  if (diffMs <= 0) return null;
  const days = Math.floor(diffMs / 86_400_000);
  if (days >= 1) return `距截止 ${days} 天`;
  const hours = Math.max(1, Math.floor(diffMs / 3_600_000));
  return `仅剩 ${hours} 小时`;
}

function HackathonEventStatusPill({ hackathon }: { hackathon: HackathonPosterItem }) {
  const registered = hackathon.myRegistration?.status === 'registered';
  if (registered) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-700 text-ink-fg px-2.5 py-0.5 text-[11px] font-semibold shadow-sm">
        <span className="w-1.5 h-1.5 rounded-full bg-ink-fg/90" aria-hidden="true" />
        已报名
      </span>
    );
  }
  if (hackathon.status === 'active') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-700 text-ink-fg px-2.5 py-0.5 text-[11px] font-semibold shadow-sm">
        <span className="w-1.5 h-1.5 rounded-full bg-ink-fg animate-pulse" aria-hidden="true" />
        报名中
      </span>
    );
  }
  if (hackathon.status === 'upcoming') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-info-700 text-ink-fg px-2.5 py-0.5 text-[11px] font-semibold shadow-sm">
        <span className="w-1.5 h-1.5 rounded-full bg-ink-fg animate-pulse" aria-hidden="true" />
        即将开赛
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-neutral-100 text-neutral-600 px-2.5 py-0.5 text-[11px] font-medium">
      已结束
    </span>
  );
}

function EventPosterImage({
  title,
  bannerUrl,
  portraitBannerUrl,
  seed = 0,
  className,
}: {
  title: string;
  bannerUrl?: string | null;
  portraitBannerUrl?: string | null;
  seed?: number;
  className?: string;
}) {
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    setFallback(false);
  }, [bannerUrl, portraitBannerUrl, title]);

  const customBanner = isRealCoverImage(bannerUrl) ? bannerUrl.trim() : null;
  const customPortrait = isRealCoverImage(portraitBannerUrl) ? portraitBannerUrl.trim() : null;
  const landscapeSrc = !fallback && customBanner ? customBanner : resolveHackathonArtwork(title, seed);
  const portraitSrc =
    !fallback && customPortrait
      ? customPortrait
      : resolveHackathonPortraitArtwork(title, seed);

  return (
    <picture className="block w-full h-full">
      <source media="(max-width: 639px)" srcSet={portraitSrc} />
      <img
        src={landscapeSrc}
        alt={title}
        onError={() => {
          if (!fallback && (customBanner || customPortrait)) setFallback(true);
        }}
        className={className}
      />
    </picture>
  );
}

function SpotlightEventBanner({ hackathon }: { hackathon: HackathonPosterItem }) {
  const registered = hackathon.myRegistration?.status === 'registered';
  const isOpen = hackathon.status === 'active' || hackathon.status === 'upcoming';
  const detailHref = `/hackathons/${hackathon.id}`;
  const ctaHref = registered
    ? `${detailHref}?tab=participation`
    : isOpen
      ? `${detailHref}?register=1`
      : detailHref;
  const registrations = hackathon._count?.registrations ?? 0;
  const cal = formatCalendarStub(hackathon.startDate);
  const countdown = isOpen ? formatCountdownTag(hackathon.registerDeadline, hackathon.startDate) : null;
  const metaParts = [
    formatDateRange(hackathon.startDate, hackathon.endDate),
    hackathon.location || '线上',
    registrations > 0 ? `${registrations} 人已加入` : null,
  ].filter(Boolean);

  return (
    <article className="group rounded-3xl bg-neutral-950 text-ink-fg border border-neutral-800 overflow-hidden grid grid-cols-1 md:grid-cols-12 shadow-lg">
      <Link
        to={detailHref}
        className="md:col-span-6 relative w-full h-52 sm:h-60 md:h-auto md:min-h-[280px] bg-neutral-900 overflow-hidden block"
      >
        <EventPosterImage
          title={hackathon.title}
          bannerUrl={hackathon.bannerUrl}
          portraitBannerUrl={hackathon.portraitBannerUrl}
          seed={0}
          className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        />
        <div className="absolute left-3.5 top-3.5 rounded-xl bg-neutral-0/95 backdrop-blur-sm px-2.5 py-1.5 text-center shadow-md">
          <div className="text-[10px] font-bold text-brand-700 leading-none">{cal.month}</div>
          <div className="text-base font-extrabold font-mono text-neutral-900 leading-tight mt-0.5">{cal.day}</div>
        </div>
        <div className="absolute right-3.5 top-3.5">
          <HackathonEventStatusPill hackathon={hackathon} />
        </div>
      </Link>

      <div className="md:col-span-6 p-6 sm:p-8 flex flex-col justify-between gap-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {countdown && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-700 text-ink-fg px-2.5 py-0.5 text-[11px] font-semibold">
                {countdown}
              </span>
            )}
            <p className="text-xs font-medium text-ink-fg/75 tabular-nums">{metaParts.join(' · ')}</p>
          </div>
          <Link to={detailHref} className="block mt-3">
            <h3 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-ink-fg group-hover:text-brand-300 transition-colors leading-snug">
              {hackathon.title}
            </h3>
          </Link>
          {hackathon.tagline?.trim() && (
            <p className="mt-3 rounded-xl border border-brand-500/30 border-l-4 border-l-brand-500 bg-neutral-900 px-4 py-2.5 text-sm sm:text-base font-bold text-ink-fg leading-snug flex items-start gap-2">
              <Sparkles className="w-4 h-4 text-brand-300 shrink-0 mt-0.5" aria-hidden="true" />
              <span>「{hackathon.tagline.trim()}」</span>
            </p>
          )}
          {hackathon.description && (
            <p className="mt-2.5 text-sm text-ink-fg/75 line-clamp-2 leading-relaxed">
              {hackathon.description}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            to={ctaHref}
            className={cn(
              'inline-flex w-full sm:w-auto sm:min-w-[176px] h-11 items-center justify-center gap-1.5 rounded-full px-6 text-sm font-semibold transition-colors',
              registered
                ? 'bg-brand-50 text-brand-700 hover:bg-brand-100'
                : isOpen
                  ? 'bg-brand-700 text-ink-fg hover:bg-brand-500'
                  : 'bg-neutral-800 text-ink-fg hover:bg-neutral-700',
            )}
          >
            <span>{registered ? '已报名 · 查看详情' : isOpen ? '立即报名' : '查看回顾'}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
          <Link
            to={detailHref}
            className="inline-flex items-center px-2 py-1 text-xs font-medium text-ink-fg/75 hover:text-ink-fg transition-colors"
          >
            活动详情 →
          </Link>
        </div>
      </div>
    </article>
  );
}

function SecondaryEventStrip({ hackathon, seed }: { hackathon: HackathonPosterItem; seed: number }) {
  const registered = hackathon.myRegistration?.status === 'registered';
  const isOpen = hackathon.status === 'active' || hackathon.status === 'upcoming';
  const detailHref = `/hackathons/${hackathon.id}`;
  const ctaHref = registered
    ? `${detailHref}?tab=participation`
    : isOpen
      ? `${detailHref}?register=1`
      : detailHref;
  const cal = formatCalendarStub(hackathon.startDate);
  const metaParts = [
    formatDateRange(hackathon.startDate, hackathon.endDate),
    hackathon.location || '线上',
  ].filter(Boolean);

  return (
    <article
      className={cn(
        'group rounded-2xl bg-neutral-0 border border-neutral-200/90 p-3 flex items-center gap-3 shadow-sm hover:border-neutral-300 hover:shadow transition-all',
        !isOpen && 'hidden lg:flex',
      )}
    >
      <div className="w-11 h-14 rounded-xl bg-neutral-950 text-ink-fg flex flex-col items-center justify-center shrink-0">
        <span className="text-[10px] font-semibold text-brand-300 leading-none">{cal.month}</span>
        <span className="text-base font-extrabold font-mono leading-tight mt-0.5">{cal.day}</span>
      </div>

      <Link
        to={detailHref}
        className="w-20 h-16 sm:w-24 sm:h-20 rounded-xl overflow-hidden bg-neutral-100 shrink-0 block"
      >
        <EventPosterImage
          title={hackathon.title}
          bannerUrl={hackathon.bannerUrl}
          portraitBannerUrl={hackathon.portraitBannerUrl}
          seed={seed}
          className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
        />
      </Link>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <HackathonEventStatusPill hackathon={hackathon} />
          <span className="text-[11px] text-neutral-500 truncate tabular-nums">{metaParts.join(' · ')}</span>
        </div>

        <Link to={detailHref} className="block mt-1">
          <h3 className="text-sm sm:text-base font-bold tracking-tight text-neutral-900 group-hover:text-brand-700 transition-colors truncate">
            {hackathon.title}
          </h3>
        </Link>

        {hackathon.tagline?.trim() && (
          <p className="mt-0.5 text-xs font-medium text-brand-700 line-clamp-1">
            {hackathon.tagline.trim()}
          </p>
        )}

        <div className="mt-2">
          <Link
            to={ctaHref}
            className={cn(
              'inline-flex h-7 items-center justify-center gap-1 rounded-full px-3 text-[11px] font-semibold transition-colors',
              registered
                ? 'bg-brand-50 text-brand-700 hover:bg-brand-100'
                : isOpen
                  ? 'bg-brand-700 text-ink-fg hover:bg-brand-900'
                  : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200',
            )}
          >
            {registered ? '已报名 · 查看详情' : isOpen ? '立即报名' : '查看回顾'}
          </Link>
        </div>
      </div>
    </article>
  );
}

function useHackathonsFeed(userId?: string) {
  return useQuery({
    queryKey: ['home', 'hackathons', userId],
    queryFn: async () => {
      const now = Date.now();
      const [activeRaw, upcomingRaw] = await Promise.all([
        hackathonsApi.getAll({ status: 'active' }),
        hackathonsApi.getAll({ status: 'upcoming' }),
      ]);
      const active = activeRaw
        .filter((h) => h.status === 'active' && now <= new Date(h.endDate).getTime())
        .sort(
          (a, b) =>
            new Date(a.registerDeadline ?? a.startDate).getTime() -
            new Date(b.registerDeadline ?? b.startDate).getTime(),
        );
      const upcoming = upcomingRaw.filter((h) => h.status === 'upcoming');
      const open = [...active, ...upcoming];

      const seen = new Set(open.map((h) => h.id));
      const combined: HackathonPosterItem[] = [...open];

      if (combined.length < 3) {
        const finishedRaw = await hackathonsApi.getAll({ status: 'finished' });
        for (const h of finishedRaw) {
          if ((h.status === 'finished' || h.status === 'judging') && !seen.has(h.id)) {
            seen.add(h.id);
            combined.push(h);
          }
          if (combined.length >= 3) break;
        }
      }
      return combined.slice(0, 3);
    },
    retry: 1,
    staleTime: 60_000,
  });
}

function HackathonsSection() {
  const user = useAuthStore((s) => s.user);
  const { data, isLoading, isError, error, refetch } = useHackathonsFeed(user?.id);
  const items = data ?? [];
  const spotlight = items[0];
  const secondary = items.slice(1);

  // 一场活动都没有时整块隐藏:无论后台把黑客松排第几,都不会出现顶部空屏
  if (!isLoading && !isError && !spotlight) return null;

  return (
    <section className="bg-neutral-0 border-b border-neutral-200/80 pt-6 pb-8 sm:pt-8 sm:pb-10">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-3 mb-5">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-brand-700 mb-1">
              <span className="w-1.5 h-1.5 rounded-full bg-brand-500 animate-pulse" aria-hidden="true" />
              <span>LIVE EVENTS</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900">黑客松</h1>
            <p className="mt-0.5 text-xs sm:text-sm text-neutral-500">限时共创 · 拿票开干</p>
          </div>
          <Link
            to="/hackathons"
            className="text-sm font-medium text-neutral-600 hover:text-neutral-900 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            全部 <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {isLoading ? (
          <div className="space-y-4">
            <div className="rounded-3xl border border-neutral-200 bg-neutral-50 overflow-hidden grid grid-cols-1 md:grid-cols-12">
              <Skeleton variant="rectangle" className="md:col-span-5 h-48 md:h-60 rounded-none" />
              <div className="md:col-span-7 p-6 space-y-3">
                <Skeleton variant="text" count={3} />
              </div>
            </div>
          </div>
        ) : isError ? (
          <QueryErrorState error={error} onRetry={() => void refetch()} />
        ) : (
          <div>
            <SpotlightEventBanner hackathon={spotlight} />
            {secondary.length > 0 && (
              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                {secondary.map((h, idx) => (
                  <SecondaryEventStrip key={h.id} hackathon={h} seed={idx + 1} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function CoursesSection() {
  const { t } = useI18n();
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['home', 'courses'],
    queryFn: async () => {
      const { data: d } = await api.get<Course[]>('/api/v1/courses?sort=popular');
      return d;
    },
    retry: 1,
    staleTime: 60_000,
  });

  const courses = data ?? [];

  return (
    <section className="bg-neutral-50 pt-9 sm:pt-12 pb-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-3 mb-5">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-500 mb-1">
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>CURRICULUM</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900">课程</h2>
            <p className="mt-0.5 text-xs sm:text-sm text-neutral-500">体系化 AI 工程实战课</p>
          </div>
          <Link
            to="/courses"
            className="text-sm font-medium text-neutral-600 hover:text-neutral-900 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            全部 <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[0, 1, 2].map((i) => (
              <Card key={i} padding="none" className="rounded-2xl overflow-hidden border border-neutral-200/70 bg-neutral-0 p-3 shadow-none">
                <Skeleton variant="rectangle" className="aspect-[16/10] rounded-xl" />
                <div className="pt-3 space-y-2">
                  <Skeleton variant="text" count={2} />
                </div>
              </Card>
            ))}
          </div>
        ) : isError ? (
          <QueryErrorState error={error} onRetry={() => void refetch()} />
        ) : courses.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="w-6 h-6" />}
            title={t('course.empty.title', '暂无课程')}
            description={t('course.empty.desc', '课程正在准备中，稍后再来看看吧。')}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {courses.slice(0, 6).map((course) => (
              <Link
                key={course.id}
                to={`/courses/${course.id}`}
                className="group rounded-2xl bg-neutral-0 border border-neutral-200/70 p-3 hover:border-neutral-300 hover:shadow-sm transition-all flex flex-col"
              >
                <CourseCoverArt
                  variant="card"
                  title={course.title}
                  thumbnail={course.thumbnail}
                  tags={course.tags}
                  priceLabel={formatCoursePrice(course.costType, course.price)}
                  className="aspect-[16/10] h-auto max-h-40 sm:max-h-44 rounded-xl"
                />
                <div className="pt-3 px-1 flex-1 flex flex-col justify-between gap-2">
                  <h3 className="text-[15px] font-semibold text-neutral-900 group-hover:text-brand-700 transition-colors leading-snug line-clamp-2">
                    {course.title}
                  </h3>
                  <div className="flex items-center justify-between gap-2 text-xs text-neutral-500">
                    <span className="truncate">{course.instructor}</span>
                    {course.duration && <span className="shrink-0 tabular-nums">{course.duration}</span>}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * 首页模块顺序: 后台 CMS 站点设置 `home.moduleOrder` 控制。
 *
 * 支持两种写法:
 *   - JSON 数组: ["courses", "hackathons"]
 *   - 逗号分隔: "courses,hackathons"
 * 未配置或解析失败时回落到默认顺序(黑客松优先 —— 开放报名中的活动
 * 是站点上时效性最强、最"火"的内容; 课程作为常青内容殿后)。
 * 列表里没有出现的模块会按默认顺序追加在后面, 所以置空该配置
 * 即可恢复默认; 想把某个模块下线, 把它从列表中去掉即可。
 */
const HOME_MODULE_DEFAULTS = ['hackathons', 'courses'] as const;
type HomeModuleKey = (typeof HOME_MODULE_DEFAULTS)[number];

function parseHomeModuleOrder(raw: unknown): HomeModuleKey[] {
  let parsed: unknown = raw;
  if (typeof parsed === 'string') {
    const trimmed = parsed.trim();
    if (!trimmed) {
      parsed = null;
    } else if (trimmed.startsWith('[')) {
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        parsed = null;
      }
    } else {
      parsed = trimmed.split(',');
    }
  }
  if (!Array.isArray(parsed)) return [...HOME_MODULE_DEFAULTS];
  const valid = new Set<string>(HOME_MODULE_DEFAULTS);
  const order = parsed.filter((k): k is string => typeof k === 'string' && valid.has(k));
  for (const key of HOME_MODULE_DEFAULTS) {
    if (!order.includes(key)) order.push(key);
  }
  return order as HomeModuleKey[];
}

export function HomePage() {
  const { data: heroSite } = useSiteSettings([
    'brand.hero.headline',
    'brand.hero.subheadline',
    'home.moduleOrder',
  ]);
  const headline = pickSite(heroSite, 'brand.hero.headline', 'zh-CN', '与 AI 一起，构建未来').replace(/\n/g, ' ');
  const subheadline = pickSite(
    heroSite,
    'brand.hero.subheadline',
    'zh-CN',
    '一线工程师实战课程与黑客松，不用组队，拿票开干。',
  );
  // 直接取原始值: 该配置可能是 JSON 数组(后端已解析) 或字符串, pickSite 只认字符串
  const moduleOrder = parseHomeModuleOrder(heroSite?.['home.moduleOrder']);

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <Seo title={`SecondPlanet — ${headline}`} description={subheadline} path="/" />
      {moduleOrder.map((key) =>
        key === 'hackathons' ? <HackathonsSection key={key} /> : <CoursesSection key={key} />,
      )}
    </div>
  );
}

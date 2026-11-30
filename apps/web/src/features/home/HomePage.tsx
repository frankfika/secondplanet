import { useRegistrationClock } from '../hackathons/useRegistrationClock';
import { registrationClosedLabel, formatRegistrationDeadline, isHackathonRegistrationOpen } from '../hackathons/registrationAvailability';
/**
 * HomePage — 黑客松（现场活动舞台）与 课程（沉静书架式课程网格）视觉强区分首页
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BookOpen } from 'lucide-react';
import { Seo } from '../../components/Seo';
import { Card } from '../../components/ui/Card';
import { Skeleton } from '../../components/ui/Skeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { QueryErrorState } from '../../components/QueryErrorState';
import {
  CourseCoverArt,
  isRealCoverImage,
  resolveHackathonArtwork,
} from './WorkspaceCovers';
import { formatHackathonLocation, type HackathonPosterItem } from '../hackathons/HackathonPosterTicket';
import api from '../../lib/api';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { useAuthStore } from '../../stores/authStore';
import { useSiteSettings, useI18n, pickSite } from '../../lib/cms';
import { cn } from '../../lib/cn';
import './HomePage.css';
import { markdownSummary } from '../../lib/markdownSummary';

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
  return `${s.toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: 'numeric', day: 'numeric' })} – ${e.toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: 'numeric', day: 'numeric' })}`;
}

function hasEventRegistration(hackathon: HackathonPosterItem): boolean {
  return ['registered', 'checked_in', 'approved'].includes(hackathon.myRegistration?.status ?? '');
}

function formatCountdownTag(deadline?: string | Date | null): string | null {
  const target = deadline ? new Date(deadline) : null;
  if (!target || Number.isNaN(target.getTime())) return null;
  const diffMs = target.getTime() - Date.now();
  if (diffMs <= 0) return null;
  const days = Math.floor(diffMs / 86_400_000);
  if (days >= 1) return `距截止 ${days} 天`;
  const hours = Math.max(1, Math.floor(diffMs / 3_600_000));
  return `仅剩 ${hours} 小时`;
}

function HackathonEventStatusPill({ hackathon }: { hackathon: HackathonPosterItem }) {
  const registered = hasEventRegistration(hackathon);
  if (registered) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-700 text-ink-fg dark:text-neutral-950 px-2.5 py-0.5 text-[11px] font-semibold shadow-sm">
        <span className="w-1.5 h-1.5 rounded-full bg-ink-fg/90" aria-hidden="true" />
        已报名
      </span>
    );
  }
  if (isHackathonRegistrationOpen(hackathon)) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-700 text-ink-fg dark:text-neutral-950 px-2.5 py-0.5 text-[11px] font-semibold shadow-sm">
        <span className="w-1.5 h-1.5 rounded-full bg-ink-fg motion-safe:animate-pulse" aria-hidden="true" />
        报名中
      </span>
    );
  }
  if (hackathon.status === 'active' || hackathon.status === 'upcoming') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-info-700 text-ink-fg px-2.5 py-0.5 text-[11px] font-semibold shadow-sm">
        <span className="w-1.5 h-1.5 rounded-full bg-ink-fg motion-safe:animate-pulse" aria-hidden="true" />
        {registrationClosedLabel(hackathon)}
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
  const source = !fallback && (customBanner || customPortrait)
    ? customBanner || customPortrait!
    : resolveHackathonArtwork(title, seed);

  return (
    <img
      src={source}
      alt={title}
      onError={() => {
        if (!fallback && (customBanner || customPortrait)) setFallback(true);
      }}
      className={className}
    />
  );
}

function SpotlightEventBanner({ hackathon }: { hackathon: HackathonPosterItem }) {
  const registered = hasEventRegistration(hackathon);
  const isOpen = isHackathonRegistrationOpen(hackathon);
  const detailHref = `/hackathons/${hackathon.id}`;
  const ctaHref = registered
    ? `${detailHref}?tab=participation`
    : isOpen
      ? `${detailHref}?register=1`
      : detailHref;
  const registrations = hackathon._count?.registrations ?? 0;
  const countdown = isOpen ? formatCountdownTag(hackathon.registerDeadline) : null;
  const metaParts = [
    `活动时间：${formatDateRange(hackathon.startDate, hackathon.endDate)}`,
    formatRegistrationDeadline(hackathon),
    formatHackathonLocation(hackathon),
    registrations > 0 ? `${registrations} 人已加入` : null,
  ].filter(Boolean);

  return (
    <article className="home-spotlight group overflow-hidden rounded-xl border border-neutral-200 bg-neutral-0 grid grid-cols-1 md:grid-cols-12">
      <Link
        to={detailHref}
        className="home-spotlight-poster md:col-span-6 relative w-full bg-neutral-950 overflow-hidden block"
      >
        <EventPosterImage
          title={hackathon.title}
          bannerUrl={hackathon.bannerUrl}
          portraitBannerUrl={hackathon.portraitBannerUrl}
          seed={0}
          className="home-poster w-full h-full object-contain motion-safe:transition-transform motion-safe:duration-150 motion-safe:group-hover:scale-[1.02]"
        />
        <div className="absolute right-3.5 top-3.5">
          <HackathonEventStatusPill hackathon={hackathon} />
        </div>
      </Link>

      <div className="home-spotlight-copy md:col-span-6 p-6 sm:p-8 lg:p-10 flex flex-col justify-center gap-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {countdown && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-700 text-ink-fg dark:text-neutral-950 px-2.5 py-0.5 text-[11px] font-semibold">
                {countdown}
              </span>
            )}
            <p className="text-sm font-medium text-neutral-600 tabular-nums">{metaParts.join(' · ')}</p>
          </div>
          <Link to={detailHref} className="block mt-3">
            <h3 className="home-event-title font-bold tracking-tight text-neutral-900 group-hover:text-brand-700 transition-colors leading-snug">
              {hackathon.title}
            </h3>
          </Link>
          {hackathon.tagline?.trim() && (
            <p className="mt-3 text-sm sm:text-base text-neutral-700 leading-relaxed">{hackathon.tagline.trim()}</p>
          )}
          {hackathon.description && (
            <p className="mt-4 text-base text-neutral-600 line-clamp-3 leading-relaxed">
              {markdownSummary(hackathon.description)}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            to={ctaHref}
            className={cn(
              'home-primary-action inline-flex w-full sm:w-auto sm:min-w-[176px] h-12 items-center justify-center gap-2 rounded-lg px-6 text-base font-semibold transition-colors',
              registered
                ? 'bg-brand-50 text-brand-700 hover:bg-brand-100'
                : isOpen
                  ? 'bg-brand-700 text-ink-fg dark:text-neutral-950 hover:bg-brand-500'
                  : 'bg-neutral-800 text-neutral-0 hover:bg-neutral-700',
            )}
          >
            <span>{registered ? '已报名 · 查看详情' : isOpen ? '立即报名' : '查看详情（不可报名）'}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>

        </div>
      </div>
    </article>
  );
}

function SecondaryEventStrip({ hackathon, seed }: { hackathon: HackathonPosterItem; seed: number }) {
  const registered = hasEventRegistration(hackathon);
  const isOpen = isHackathonRegistrationOpen(hackathon);
  const detailHref = `/hackathons/${hackathon.id}`;
  const ctaHref = registered
    ? `${detailHref}?tab=participation`
    : isOpen
      ? `${detailHref}?register=1`
      : detailHref;
  const metaParts = [
    `活动时间：${formatDateRange(hackathon.startDate, hackathon.endDate)}`,
    formatRegistrationDeadline(hackathon),
    formatHackathonLocation(hackathon),
  ].filter(Boolean);

  return (
    <article
      className="home-secondary group border-t border-neutral-200 py-6 flex items-start gap-4"
    >
      <Link
        to={detailHref}
        className="w-24 h-24 sm:w-32 sm:h-24 rounded-lg overflow-hidden bg-neutral-950 shrink-0 block"
      >
        <EventPosterImage
          title={hackathon.title}
          bannerUrl={hackathon.bannerUrl}
          portraitBannerUrl={hackathon.portraitBannerUrl}
          seed={seed}
          className="w-full h-full object-cover motion-safe:transition-transform motion-safe:duration-150 motion-safe:group-hover:scale-[1.03]"
        />
      </Link>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <HackathonEventStatusPill hackathon={hackathon} />
          <span className="text-xs text-neutral-600 tabular-nums">{metaParts.join(' · ')}</span>
        </div>

        <Link to={detailHref} className="block mt-1">
          <h3 className="text-base font-semibold tracking-tight text-neutral-900 group-hover:text-brand-700 transition-colors line-clamp-2">
            {hackathon.title}
          </h3>
        </Link>

        {hackathon.tagline?.trim() && (
          <p className="mt-2 text-sm text-neutral-600 line-clamp-1">
            {hackathon.tagline.trim()}
          </p>
        )}

        <div className="mt-2">
          <Link
            to={ctaHref}
            className={cn(
              'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors',
              registered
                ? 'bg-brand-50 text-brand-700 hover:bg-brand-100'
                : isOpen
                  ? 'bg-brand-700 text-ink-fg hover:bg-brand-900'
                  : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200',
            )}
          >
            {registered ? '已报名 · 查看详情' : isOpen ? '立即报名' : '查看详情（不可报名）'}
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
      const open = [...active, ...upcoming].sort((a, b) =>
        Number(isHackathonRegistrationOpen(b)) - Number(isHackathonRegistrationOpen(a)) ||
        new Date(a.registerDeadline ?? a.startDate).getTime() - new Date(b.registerDeadline ?? b.startDate).getTime(),
      );

      const seen = new Set(open.map((h) => h.id));
      const combined = [...open];

      {
        const finishedRaw = await hackathonsApi.getAll({ status: 'finished' });
        for (const h of finishedRaw) {
          if ((h.status === 'finished' || h.status === 'judging') && !seen.has(h.id)) {
            seen.add(h.id);
            combined.push(h);
          }
        }
      }
      const featured = combined.filter((item) => item.isFeatured).sort((a, b) => (a.featuredOrder ?? 0) - (b.featuredOrder ?? 0));
      if (!featured.length) return combined.slice(0, 3);
      return [...featured, ...combined.filter((item) => !item.isFeatured)].slice(0, Math.max(3, Math.min(featured.length, 5)));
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
    <section className="home-events bg-neutral-50 pt-8 pb-4 sm:pt-10 sm:pb-6">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-4 mb-8">
          <div>
            <h1 className="home-stage-title font-bold tracking-tight text-neutral-900">黑客松</h1>
            <p className="mt-2 text-base text-neutral-600">把想法，做成作品。</p>

          </div>
          <Link
            to="/hackathons"
            className="text-neutral-600 hover:text-brand-700 text-sm font-medium inline-flex min-h-11 items-center gap-2 transition-colors whitespace-nowrap"
          >
            全部活动 <ArrowRight className="w-4 h-4" />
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
          <QueryErrorState error={error} onRetry={() => void refetch()} className="!bg-neutral-0" />
        ) : (
          <div>
            <SpotlightEventBanner hackathon={spotlight} />
            {secondary.length > 0 && (
              <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-x-8">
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
    <section className="home-courses bg-neutral-50 py-12 sm:py-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900">课程</h2>
            <p className="mt-2 text-base text-neutral-500">体系化 AI 工程实战课</p>
          </div>
          <Link
            to="/courses"
            className="text-neutral-600 hover:text-neutral-900 text-sm font-medium inline-flex min-h-11 items-center gap-2 transition-colors whitespace-nowrap"
          >
            全部课程 <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12">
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12">
            {courses.slice(0, 6).map((course) => (
              <Link
                key={course.id}
                to={`/courses/${course.id}`}
                className="home-course group flex flex-col"
              >
                <CourseCoverArt
                  variant="card"
                  title={course.title}
                  thumbnail={course.thumbnail}
                  tags={course.tags}
                  priceLabel={formatCoursePrice(course.costType, course.price)}
                  className="aspect-[16/10] h-auto rounded-lg"
                />
                <div className="pt-4 flex-1 flex flex-col justify-between gap-4">
                  <h3 className="text-lg font-semibold text-neutral-900 group-hover:text-brand-700 transition-colors leading-snug line-clamp-2">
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
  const order = [...new Set(parsed.filter((k): k is string => typeof k === 'string' && valid.has(k)))];
  for (const key of HOME_MODULE_DEFAULTS) {
    if (!order.includes(key)) order.push(key);
  }
  return order as HomeModuleKey[];
}

export function HomePage() {
  useRegistrationClock();
  const user = useAuthStore((state) => state.user);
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
    '学习 AI 实战课程，参加黑客松活动。',
  );
  // 直接取原始值: 该配置可能是 JSON 数组(后端已解析) 或字符串, pickSite 只认字符串
  const moduleOrder = parseHomeModuleOrder(heroSite?.['home.moduleOrder']);

  return (
    <div className="home-page min-h-screen bg-neutral-50 text-neutral-900">
      <Seo title={`SecondPlanet — ${headline}`} description={subheadline} path="/" />
      {user && (
        <div className="border-b border-neutral-200 bg-neutral-0">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium text-neutral-700">{user.name || '欢迎回来'}</p>
            <Link to="/dashboard" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline">
              我的学习与报名 <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}
      {moduleOrder.map((key) =>
        key === 'hackathons' ? <HackathonsSection key={key} /> : <CoursesSection key={key} />,
      )}
    </div>
  );
}

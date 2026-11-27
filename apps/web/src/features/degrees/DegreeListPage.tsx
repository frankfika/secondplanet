import { Fragment, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  GraduationCap,
  PlayCircle,
  Sparkles,
  Users,
} from 'lucide-react';
import { Seo } from '../../components/Seo';
import { EmptyState } from '../../components/ui/EmptyState';
import { QueryErrorState } from '../../components/QueryErrorState';
import { useAuthStore } from '../../stores/authStore';
import { cn } from '../../lib/cn';
import api from '../../lib/api';
import type { NanoDegreeWithPath } from '@secondplanet/shared-types';
import { getPathTheme, PATH_ICON_MAP } from './pathThemes';

type MyEnrollment = {
  id: string;
  courseId?: string | null;
  degreeId?: string | null;
};

export function DegreeListPage() {
  const user = useAuthStore((s) => s.user);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const { data: degrees, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['degrees'],
    queryFn: async () => {
      const { data } = await api.get<NanoDegreeWithPath[]>('/api/v1/degrees');
      return data;
    },
    retry: 0,
  });

  const { data: myEnrollments = [] } = useQuery({
    queryKey: ['enrollments', 'me', user?.id],
    queryFn: async () => {
      try {
        const { data } = await api.get<MyEnrollment[]>('/api/v1/enrollments/me');
        return Array.isArray(data) ? data : [];
      } catch {
        return [];
      }
    },
    enabled: !!user,
    retry: 0,
  });

  const enrolledDegreeIds = new Set(
    myEnrollments.map((e) => e.degreeId).filter((id): id is string => Boolean(id)),
  );
  const enrolledCourseIds = new Set(
    myEnrollments.map((e) => e.courseId).filter((id): id is string => Boolean(id)),
  );

  const handleJumpToTrack = (degreeId: string) => {
    setHighlightedId(degreeId);
    const el = document.getElementById(`roadmap-${degreeId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const headline = '学习路径';
  const sub =
    '区别于单门技能课：按阶段递进通关，一条路线打通岗位级能力栈。先看清阶段拓扑与结业交付，再沿路线逐阶攻克。';

  return (
    <div className="bg-neutral-50 text-neutral-900 min-h-screen">
      <Seo title={`${headline} — SecondPlanet`} description={sub} path="/degrees" />

      {/* 建筑感浅色蓝图页头 + 三轨快速切换矩阵 */}
      <section className="border-b border-neutral-200/80 bg-neutral-0">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-7">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 text-[11px] font-mono font-semibold uppercase tracking-wider text-brand-700 mb-2">
                <span>CAREER BLUEPRINTS · 体系化学习路径</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">
                {headline}
              </h1>
              <p className="mt-1.5 text-sm sm:text-base text-neutral-600 max-w-2xl leading-relaxed">
                {sub}
              </p>
            </div>
            {!isLoading && !isError && (degrees?.length ?? 0) > 0 && (
              <span className="inline-flex items-center self-start sm:self-auto rounded-full border border-neutral-200 bg-neutral-50 px-3.5 py-1.5 text-xs font-mono font-semibold text-neutral-700 tabular-nums shrink-0">
                共 {degrees?.length} 条工程路线
              </span>
            )}
          </div>

          {!isLoading && !isError && (degrees?.length ?? 0) > 0 && (
            <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-3">
              {degrees?.map((degree, idx) => {
                const theme = getPathTheme(degree.title, idx);
                const Icon = PATH_ICON_MAP[theme.iconKey];
                const isFree = degree.costType === 'free' || degree.costType === 'charity';
                const isSelected = highlightedId === degree.id;
                const stageCount = degree.stats?.courseCount ?? degree.courses.length;

                return (
                  <button
                    key={degree.id}
                    type="button"
                    onClick={() => handleJumpToTrack(degree.id)}
                    className={cn(
                      'group text-left rounded-xl border bg-neutral-50/70 hover:bg-neutral-0 p-3.5 transition-all flex items-start gap-3',
                      isSelected
                        ? cn('ring-2 bg-neutral-0 shadow-sm', theme.ringClass, theme.borderAccentClass)
                        : cn('border-neutral-200/80', theme.cardHoverClass),
                    )}
                  >
                    <div
                      className={cn(
                        'shrink-0 w-9 h-9 rounded-lg flex items-center justify-center',
                        theme.nodeClass,
                      )}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold',
                            theme.pillClass,
                          )}
                        >
                          {theme.tierLabel}
                        </span>
                        {isFree ? (
                          <span className="text-[11px] font-semibold text-brand-700">免费</span>
                        ) : (
                          <span className="text-[11px] font-semibold font-mono text-neutral-700 tabular-nums">
                            ¥{Number(degree.price).toFixed(0)}
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 text-sm font-bold text-neutral-900 truncate group-hover:text-neutral-950">
                        {degree.title}
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-neutral-500 tabular-nums">
                        <span>{stageCount} 阶段</span>
                        <span>·</span>
                        <span>约 {degree.stats?.estimatedHours ?? 0}h</span>
                        {(degree.stats?.totalLearners ?? 0) > 0 && (
                          <>
                            <span>·</span>
                            <span>{degree.stats.totalLearners} 人在学</span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 路线蓝图列表 */}
      <section className="py-8 sm:py-10 pb-20">
        {isError ? (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <QueryErrorState
              error={error}
              onRetry={() => refetch()}
              title="无法加载学习路径"
              description="请检查网络后重试"
            />
          </div>
        ) : isLoading ? (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="rounded-2xl border border-neutral-200/80 bg-neutral-0 overflow-hidden animate-pulse"
              >
                <div className="h-2 bg-neutral-200" />
                <div className="h-32 bg-neutral-100/70 border-b border-neutral-200/60" />
                <div className="p-6 grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="h-28 rounded-xl bg-neutral-100" />
                  <div className="h-28 rounded-xl bg-neutral-100" />
                  <div className="h-28 rounded-xl bg-neutral-100" />
                  <div className="h-28 rounded-xl bg-neutral-100" />
                </div>
              </div>
            ))}
          </div>
        ) : (degrees?.length ?? 0) === 0 ? (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <EmptyState
              icon={<GraduationCap className="w-5 h-5" />}
              title="暂无学习路径"
              description="学习路径即将上线，敬请期待。"
            />
          </div>
        ) : (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            {degrees?.map((degree, idx) => {
              const theme = getPathTheme(degree.title, idx);
              const Icon = PATH_ICON_MAP[theme.iconKey];
              const isFree = degree.costType === 'free' || degree.costType === 'charity';
              const isDegreeEnrolled = enrolledDegreeIds.has(degree.id);
              const isHighlighted = highlightedId === degree.id;

              return (
                <article
                  id={`roadmap-${degree.id}`}
                  key={degree.id}
                  className={cn(
                    'scroll-mt-24 rounded-2xl border border-neutral-200/80 bg-neutral-0 overflow-hidden shadow-sm transition-all',
                    isHighlighted && cn('ring-2', theme.ringClass, theme.borderAccentClass),
                  )}
                >
                  {/* 顶部全宽赛道色带 */}
                  <div className={cn('h-2 w-full', theme.topBarClass)} />

                  {/* 赛道身份头部 */}
                  <div
                    className={cn(
                      'border-b border-neutral-200/70 px-5 sm:px-6 py-5 sm:py-6 flex flex-col md:flex-row md:items-center justify-between gap-5',
                      theme.softBgClass,
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 mb-3">
                        <span
                          className={cn(
                            'inline-flex w-8 h-8 rounded-lg items-center justify-center shadow-sm',
                            theme.nodeClass,
                          )}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <span className="inline-flex items-center rounded-full bg-neutral-900 text-neutral-0 px-2.5 py-0.5 text-[11px] font-mono font-semibold">
                          {theme.code}
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                            theme.pillClass,
                          )}
                        >
                          {theme.tierLabel}
                        </span>
                        {isFree ? (
                          <span className="inline-flex items-center rounded-full bg-neutral-0 border border-brand-300 text-brand-700 px-2.5 py-0.5 text-[11px] font-semibold">
                            免费开放
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-neutral-0 border border-neutral-300 text-neutral-900 px-2.5 py-0.5 text-[11px] font-mono font-semibold tabular-nums">
                            ¥{Number(degree.price).toFixed(0)}
                          </span>
                        )}
                        {isDegreeEnrolled && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-brand-700 text-ink-fg px-2.5 py-0.5 text-[11px] font-semibold">
                            <CheckCircle2 className="w-3 h-3" /> 已加入
                          </span>
                        )}
                      </div>

                      <Link to={`/degrees/${degree.id}`} className="inline-block group">
                        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900 group-hover:text-neutral-950 transition-colors">
                          {degree.title}
                        </h2>
                      </Link>
                      <p className="mt-1.5 text-sm text-neutral-600 leading-relaxed max-w-3xl">
                        {degree.description}
                      </p>

                      {/* 适合人群 + 路线体量指标 */}
                      <div className="mt-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5">
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200/80 bg-neutral-0/90 px-3 py-1 text-xs text-neutral-700">
                          <Sparkles className={cn('w-3.5 h-3.5 shrink-0', theme.accentTextClass)} />
                          <span className="font-semibold text-neutral-900">适合人群:</span>
                          <span>{theme.audience}</span>
                        </span>

                        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-neutral-600 tabular-nums px-1">
                          <span className="inline-flex items-center gap-1">
                            <BookOpen className="w-3.5 h-3.5 text-neutral-500" />
                            {degree.stats.courseCount} 阶段
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <PlayCircle className="w-3.5 h-3.5 text-neutral-500" />
                            {degree.stats.totalLessons} 课时
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-neutral-500" />
                            约 {degree.stats.estimatedHours} 小时
                          </span>
                          {degree.stats.totalLearners > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Users className="w-3.5 h-3.5 text-neutral-500" />
                              {degree.stats.totalLearners} 人在学
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0">
                      <Link
                        to={`/degrees/${degree.id}`}
                        className="inline-flex w-full md:w-auto h-10 items-center justify-center gap-1.5 rounded-full bg-neutral-900 text-neutral-0 px-5 text-xs sm:text-sm font-semibold hover:bg-neutral-800 transition-colors"
                      >
                        <span>{isDegreeEnrolled ? '继续路径' : '查看完整路径'}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>

                  {/* 连接式里程碑阶段管道 */}
                  <div className="p-5 sm:p-6 bg-neutral-0">
                    {degree.courses.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-neutral-200 py-8 text-center text-xs text-neutral-500">
                        路线阶段课程正在编排中
                      </div>
                    ) : (
                      <>
                        {/* Desktop (lg+): 水平拓扑阶段管线 + 能力终点 */}
                        <div className="hidden lg:flex lg:items-stretch lg:gap-2 overflow-x-auto pb-1">
                          {degree.courses.map((c, cIdx) => {
                            const courseEnrolled = isDegreeEnrolled || enrolledCourseIds.has(c.id);
                            return (
                              <Fragment key={c.id}>
                                <div className="flex-1 min-w-[190px] flex flex-col">
                                  {/* 顶部节点与虚线连接轨 */}
                                  <div className="flex items-center mb-2.5">
                                    <span
                                      className={cn(
                                        'shrink-0 w-7 h-7 rounded-full flex items-center justify-center font-mono text-xs font-bold shadow-sm',
                                        theme.nodeClass,
                                      )}
                                    >
                                      {String(c.stepNumber ?? cIdx + 1).padStart(2, '0')}
                                    </span>
                                    <div className="flex-1 border-t-2 border-dashed border-neutral-300 mx-2" />
                                  </div>

                                  {/* 阶段课程卡 */}
                                  <Link
                                    to={`/courses/${c.id}`}
                                    className={cn(
                                      'group flex-1 rounded-xl border border-neutral-200/80 bg-neutral-50/70 hover:bg-neutral-0 hover:shadow-sm p-4 flex flex-col justify-between transition-all',
                                      theme.cardHoverClass,
                                    )}
                                  >
                                    <div>
                                      <div className="flex items-center justify-between gap-2">
                                        <span
                                          className={cn(
                                            'text-[11px] font-mono font-semibold',
                                            theme.accentTextClass,
                                          )}
                                        >
                                          第 {String(c.stepNumber ?? cIdx + 1).padStart(2, '0')} 阶
                                        </span>
                                        {courseEnrolled ? (
                                          <span className="inline-flex items-center gap-1 rounded-full bg-brand-100 text-brand-700 px-2 py-0.5 text-[10px] font-semibold">
                                            <CheckCircle2 className="w-3 h-3" /> 已加入
                                          </span>
                                        ) : (
                                          <ArrowRight
                                            className={cn(
                                              'w-3.5 h-3.5 text-neutral-300 group-hover:translate-x-0.5 transition-all',
                                              `group-hover:${theme.accentTextClass}`,
                                            )}
                                          />
                                        )}
                                      </div>
                                      <h3 className="mt-2 text-sm font-semibold text-neutral-900 group-hover:text-neutral-950 transition-colors line-clamp-2 leading-snug">
                                        {c.title}
                                      </h3>
                                    </div>

                                    <div className="mt-3 pt-2.5 border-t border-neutral-200/60 flex items-center justify-between gap-2 text-xs text-neutral-500 tabular-nums">
                                      <span>
                                        {c.lessonCount} 课时 · {c.duration}
                                      </span>
                                      <span className="truncate max-w-[84px]">{c.instructor}</span>
                                    </div>
                                  </Link>
                                </div>

                                {/* 阶段间流向箭头 */}
                                <div className="shrink-0 flex items-center pt-7">
                                  <span
                                    aria-hidden="true"
                                    className="w-6 h-6 rounded-full border border-neutral-200 bg-neutral-50 flex items-center justify-center text-neutral-400"
                                  >
                                    <ChevronRight className="w-3.5 h-3.5" />
                                  </span>
                                </div>
                              </Fragment>
                            );
                          })}

                          {/* 能力终点面板 (Capstone Outcome) */}
                          <div className="w-56 xl:w-64 shrink-0 flex flex-col">
                            <div className="flex items-center mb-2.5">
                              <span
                                className={cn(
                                  'shrink-0 w-7 h-7 rounded-full flex items-center justify-center shadow-sm',
                                  theme.nodeClass,
                                )}
                              >
                                <Award className="w-3.5 h-3.5" />
                              </span>
                              <div className="flex-1 border-t-2 border-dashed border-neutral-300 mx-2" />
                              <span className="text-[10px] font-mono font-semibold text-neutral-500 uppercase tracking-wider">
                                GOAL
                              </span>
                            </div>

                            <Link
                              to={`/degrees/${degree.id}`}
                              className={cn(
                                'flex-1 rounded-xl border p-4 flex flex-col justify-between transition-all hover:shadow-sm',
                                theme.softBgClass,
                                theme.borderAccentClass,
                              )}
                            >
                              <div>
                                <div
                                  className={cn(
                                    'text-[11px] font-mono font-semibold uppercase tracking-wider',
                                    theme.accentTextClass,
                                  )}
                                >
                                  能力终点 · CAPSTONE OUTCOME
                                </div>
                                <p className="mt-2 text-xs sm:text-sm font-semibold text-neutral-900 leading-relaxed">
                                  {theme.outcome}
                                </p>
                              </div>
                              <div
                                className={cn(
                                  'mt-3 pt-2.5 border-t border-neutral-200/70 inline-flex items-center gap-1 text-xs font-semibold',
                                  theme.accentTextClass,
                                )}
                              >
                                <span>查看路径详情</span>
                                <ArrowRight className="w-3 h-3" />
                              </div>
                            </Link>
                          </div>
                        </div>

                        {/* Mobile / Tablet (< lg): 垂直左侧脊柱时间线 */}
                        <div className="lg:hidden relative pl-9 space-y-3">
                          <div
                            aria-hidden="true"
                            className="absolute left-3.5 top-3 bottom-3 border-l-2 border-dashed border-neutral-300"
                          />
                          {degree.courses.map((c, cIdx) => {
                            const courseEnrolled = isDegreeEnrolled || enrolledCourseIds.has(c.id);
                            return (
                              <div key={c.id} className="relative">
                                <span
                                  className={cn(
                                    'absolute -left-9 top-3.5 w-7 h-7 rounded-full flex items-center justify-center font-mono text-xs font-bold ring-4 ring-neutral-0',
                                    theme.nodeClass,
                                  )}
                                >
                                  {String(c.stepNumber ?? cIdx + 1).padStart(2, '0')}
                                </span>

                                <Link
                                  to={`/courses/${c.id}`}
                                  className={cn(
                                    'group block rounded-xl border border-neutral-200/80 bg-neutral-50/70 hover:bg-neutral-0 p-3.5 transition-all',
                                    theme.cardHoverClass,
                                  )}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span
                                      className={cn(
                                        'text-[11px] font-mono font-semibold',
                                        theme.accentTextClass,
                                      )}
                                    >
                                      第 {String(c.stepNumber ?? cIdx + 1).padStart(2, '0')} 阶
                                    </span>
                                    {courseEnrolled ? (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-brand-100 text-brand-700 px-2 py-0.5 text-[10px] font-semibold">
                                        <CheckCircle2 className="w-3 h-3" /> 已加入
                                      </span>
                                    ) : (
                                      <ChevronRight className="w-4 h-4 text-neutral-400" />
                                    )}
                                  </div>
                                  <h3 className="mt-1 text-sm font-semibold text-neutral-900 leading-snug">
                                    {c.title}
                                  </h3>
                                  <div className="mt-2 flex items-center gap-2 text-xs text-neutral-500 tabular-nums">
                                    <span>{c.lessonCount} 课时</span>
                                    <span>·</span>
                                    <span>{c.duration}</span>
                                    <span>·</span>
                                    <span className="truncate">{c.instructor}</span>
                                  </div>
                                </Link>
                              </div>
                            );
                          })}

                          {/* 移动端能力终点 */}
                          <div className="relative">
                            <span
                              className={cn(
                                'absolute -left-9 top-3.5 w-7 h-7 rounded-full flex items-center justify-center ring-4 ring-neutral-0',
                                theme.nodeClass,
                              )}
                            >
                              <Award className="w-3.5 h-3.5" />
                            </span>
                            <div
                              className={cn(
                                'rounded-xl border p-3.5',
                                theme.softBgClass,
                                theme.borderAccentClass,
                              )}
                            >
                              <div
                                className={cn(
                                  'text-[11px] font-mono font-semibold uppercase tracking-wider',
                                  theme.accentTextClass,
                                )}
                              >
                                能力终点 · CAPSTONE OUTCOME
                              </div>
                              <p className="mt-1 text-xs sm:text-sm font-semibold text-neutral-900 leading-relaxed">
                                {theme.outcome}
                              </p>
                            </div>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

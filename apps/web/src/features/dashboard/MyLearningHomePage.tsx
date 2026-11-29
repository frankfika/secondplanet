import { useMemo } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ArrowRight, BookOpen, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { aiCoursesApi } from '../ai-courses/aiCoursesApi';
import { learningHomeKeys } from '../ai-courses/queryKeys';
import { Button, buttonClassName } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { useAiCourseCapability } from '../ai-courses/aiCourseCapability';
import { CourseCoverArt } from '../home/WorkspaceCovers';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { MyHackathonsSection } from './MyHackathonsSection';

export function MyLearningHomePage() {
  const aiCourseCapability = useAiCourseCapability();
  const aiCoursesEnabled = aiCourseCapability.data?.enabled === true;
  const home = useInfiniteQuery({
    queryKey: learningHomeKeys.all,
    queryFn: ({ pageParam }) => aiCoursesApi.getLearningHome(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  // 「我的黑客松」—— 独立 query, 自带加载/失败/空态, 不影响课程列表的三态
  const myHackathons = useQuery({
    queryKey: ['hackathons', 'my-registrations'],
    queryFn: async () => {
      const res = await hackathonsApi.getMyRegistrations();
      return Array.isArray(res) ? res : [];
    },
    staleTime: 60_000,
  });
  const items = useMemo(() => {
    const merged = home.data?.pages.flatMap((page) => page.items) ?? [];
    const visible = aiCoursesEnabled ? merged : merged.filter((item) => item.kind !== 'ai_personal');
    return [...new Map(visible.map((item) => [`${item.kind}:${item.id}`, item])).values()];
  }, [aiCoursesEnabled, home.data?.pages]);

  return (
    <main className="min-h-full bg-neutral-50 px-4 py-7 sm:px-6 md:px-8 md:py-10">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-col gap-4 border-b border-neutral-200/80 pb-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-semibold text-brand-700">我的学习</p>
            <h1 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">
              让学习变成你的下一个作品。
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-neutral-500">
              继续课程学习，查看活动报名与参赛进度。
            </p>
          </div>
          {aiCoursesEnabled && (
            <Link to="/ai-courses/new" className={buttonClassName()}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>创建自己的课程</span>
            </Link>
          )}
        </div>

        <div className="mt-6">
          <MyHackathonsSection
            registrations={myHackathons.data ?? []}
            isLoading={myHackathons.isPending}
            isError={myHackathons.isError}
            error={myHackathons.error}
            onRetry={() => void myHackathons.refetch()}
          />
        </div>

        <h2 className="mt-10 text-lg font-semibold text-neutral-900">我的课程</h2>
        {home.isPending ? (
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-36 rounded-2xl" />
            ))}
          </div>
        ) : home.isError ? (
          <section role="alert" className="mt-6 rounded-2xl border border-neutral-200 bg-neutral-0 p-8">
            <h2 className="font-semibold text-neutral-900">学习记录暂时无法加载</h2>
            <Button variant="secondary" className="mt-4" onClick={() => void home.refetch()}>
              重新加载
            </Button>
          </section>
        ) : items.length === 0 ? (
          <section className="mt-6 rounded-2xl border border-dashed border-neutral-300 bg-neutral-0 p-6 text-center sm:p-10">
            <BookOpen className="mx-auto h-8 w-8 text-neutral-400" aria-hidden="true" />
            <h2 className="mt-4 text-xl font-semibold text-neutral-900">还没有进行中的学习</h2>
            <p className="mt-2 text-sm text-neutral-600">
              {aiCoursesEnabled ? '选择平台课程，或者从一个问题开始创建你的第一门 AI 课程。' : '选择一门平台课程开始学习。'}
            </p>
            <div className="mx-auto mt-6 flex max-w-xs flex-col gap-3 sm:max-w-none sm:flex-row sm:justify-center">
              <Link to="/courses" className={buttonClassName({ variant: 'secondary', fullWidth: true })}>
                浏览课程
              </Link>
              {aiCoursesEnabled && (
                <Link to="/ai-courses/new" className={buttonClassName({ fullWidth: true })}>
                  问一个问题
                </Link>
              )}
            </div>
          </section>
        ) : (
          <>
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {items.map((item) => {
                const progress = Math.min(100, Math.max(0, item.progress));
                return (
                  <Link
                    key={`${item.kind}:${item.id}`}
                    to={item.continueHref}
                    className="group rounded-2xl border border-neutral-200/80 bg-neutral-0 p-4 sm:p-5 transition-colors motion-reduce:transition-none hover:border-neutral-300 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2"
                  >
                    <div className="flex items-start gap-3.5 sm:gap-4">
                      <div className="w-24 h-16 shrink-0 rounded-xl overflow-hidden">
                        <CourseCoverArt
                          variant="card"
                          title={item.title}
                          className="h-full w-full rounded-xl"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={
                              item.kind === 'ai_personal'
                                ? 'rounded-full bg-info-100 text-info-700 px-2.5 py-0.5 text-[11px] font-semibold'
                                : 'rounded-full bg-neutral-100 text-neutral-700 px-2.5 py-0.5 text-[11px] font-semibold'
                            }
                          >
                            {item.kind === 'ai_personal' ? 'AI 自建课程' : '平台课程'}
                          </span>
                          <ArrowRight className="h-4 w-4 text-neutral-400 transition-colors motion-reduce:transition-none group-hover:text-neutral-900" aria-hidden="true" />
                        </div>
                        <h2 className="mt-2 text-base sm:text-lg font-semibold tracking-tight text-neutral-900 group-hover:text-brand-700 transition-colors line-clamp-2">
                          {item.title}
                        </h2>
                      </div>
                    </div>
                    <div className="mt-4 flex items-center justify-between text-xs text-neutral-500">
                      <span>学习进度</span>
                      <span className="tabular-nums font-medium">{progress}%</span>
                    </div>
                    <div
                      className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-neutral-100"
                      role="progressbar"
                      aria-label={`${item.title}学习进度`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={progress}
                    >
                      <div className="h-full rounded-full bg-brand-500" style={{ width: `${progress}%` }} />
                    </div>
                  </Link>
                );
              })}
            </div>
            {home.hasNextPage && (
              <div className="mt-8 flex justify-center">
                <Button variant="secondary" isLoading={home.isFetchingNextPage} onClick={() => void home.fetchNextPage()}>
                  加载更多
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}

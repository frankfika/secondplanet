import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { BookOpen, GraduationCap, Sparkles, ArrowUpRight, PlayCircle } from 'lucide-react';
import { Seo } from '../../components/Seo';
import { EmptyState } from '../../components/ui/EmptyState';
import { QueryErrorState } from '../../components/QueryErrorState';
import api from '../../lib/api';
import type { NanoDegreeWithPath } from '@secondplanet/shared-types';
import { usePageSettings, useI18n, pickPage } from '../../lib/cms';

export function DegreeListPage() {
  const { data: degrees, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['degrees'],
    queryFn: async () => {
      const { data } = await api.get<NanoDegreeWithPath[]>('/api/v1/degrees');
      return data;
    },
    retry: 0,
  });

  // CMS-driven copy
  const { t } = useI18n();
  const { data: pageData } = usePageSettings('degrees', ['list.eyebrow', 'list.headline', 'list.sub']);
  const eyebrow = pickPage(pageData, 'list.eyebrow', 'zh-CN', t('degree.eyebrow.list', 'Nano Degrees'));
  const headline = pickPage(pageData, 'list.headline', 'zh-CN', t('degree.headline.list', 'LEARNING\nPATHS'));
  const sub = pickPage(pageData, 'list.sub', 'zh-CN', t('degree.list.sub', '体系化课程路径，从入门到进阶一站式打通，拿下 SecondPlanet 认证学位。'));
  const headlineLines = headline.split('\n');

  return (
    <div className="bg-neutral-50 text-neutral-900 animate-in fade-in duration-500">
      <Seo
        title={headline.replace(/\n/g, ' ')}
        description={sub}
        path="/degrees"
      />
      {/* Header banner */}
      <section className="border-b border-neutral-200 bg-neutral-0 dark:bg-neutral-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 md:py-16">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-neutral-100 text-xs font-medium text-neutral-700 mb-4">
            <GraduationCap className="w-3.5 h-3.5 text-brand-700" />
            <span>{eyebrow}</span>
          </div>
          <h1 className="text-3xl md:text-5xl font-bold tracking-tight leading-tight mb-4 text-neutral-900">
            {headlineLines[0] ?? headline}
            {headlineLines[1] && (
              <>
                <br />
                <span className="text-brand-700">{headlineLines[1]}</span>
              </>
            )}
          </h1>
          <p className="text-neutral-600 text-base md:text-lg max-w-2xl leading-relaxed">
            {sub}
          </p>
        </div>
      </section>

      {/* Degrees list */}
      <section className="py-10 md:py-14">
        {isError ? (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
            <QueryErrorState
              error={error}
              onRetry={() => refetch()}
              title="无法加载学位列表"
              description="请检查网络后重试"
            />
          </div>
        ) : isLoading ? (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 text-center text-neutral-600 font-medium">
            {t('common.loading', '加载中...')}
          </div>
        ) : (degrees?.length ?? 0) === 0 ? (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
            <EmptyState
              icon={<GraduationCap className="w-5 h-5" />}
              title={t('degree.empty.title', '暂无学位')}
              description={t('degree.empty.sub', '学位项目即将上线,敬请期待')}
            />
          </div>
        ) : (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
            {degrees?.map((degree, idx) => {
              const isFree = degree.costType === 'free' || degree.costType === 'charity';
              return (
                <Link
                  key={degree.id}
                  to={`/degrees/${degree.id}`}
                  className="group block rounded-lg border border-neutral-200 bg-neutral-0 hover:border-brand-300 hover:shadow-md transition-[border-color,box-shadow] overflow-hidden"
                >
                  <div className="grid grid-cols-1 lg:grid-cols-12">
                    {/* Number column */}
                    <div className="lg:col-span-1 p-6 border-b lg:border-b-0 lg:border-r border-neutral-200 flex items-center lg:items-start lg:justify-center">
                      <span className="text-xl md:text-2xl font-bold font-mono text-brand-700">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                    </div>

                    {/* Content column */}
                    <div className="lg:col-span-7 p-6 border-b lg:border-b-0 lg:border-r border-neutral-200">
                      <div className="flex items-center gap-2 mb-3">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-900 text-xs font-medium dark:bg-brand-100">
                          <Sparkles className="w-3 h-3 text-brand-700" /> {t('degree.badge', 'Nano Degree')}
                        </span>
                        {isFree ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-success-100 text-success-700 text-xs font-medium">
                            Free
                          </span>
                        ) : (
                          <span className="text-xs font-mono font-semibold text-neutral-700">
                            ¥{Number(degree.price).toFixed(0)}
                          </span>
                        )}
                      </div>
                      <h3 className="text-xl md:text-2xl font-bold tracking-tight leading-snug mb-2 group-hover:text-brand-700 transition-colors">
                        {degree.title}
                      </h3>
                      <p className="text-sm text-neutral-600 mb-5 leading-relaxed max-w-2xl">
                        {degree.description}
                      </p>

                      {/* Course path */}
                      <div className="flex items-center flex-wrap gap-2">
                        {degree.courses.slice(0, 4).map((c, i) => (
                          <div key={c.id} className="flex items-center gap-2">
                            <span className="text-xs font-mono font-semibold w-6 h-6 rounded-md bg-neutral-100 text-neutral-900 flex items-center justify-center shrink-0">
                              {c.stepNumber}
                            </span>
                            <span className="text-sm font-medium text-neutral-800 truncate max-w-[200px]">{c.title}</span>
                            {i < Math.min(degree.courses.length, 4) - 1 && (
                              <span className="text-neutral-400">→</span>
                            )}
                          </div>
                        ))}
                        {degree.courses.length > 4 && (
                          <span className="text-xs text-neutral-500 font-medium">
                            +{degree.courses.length - 4}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Stats column */}
                    <div className="lg:col-span-3 p-6 border-b lg:border-b-0 lg:border-r border-neutral-200 flex flex-col justify-center gap-2.5">
                      <div className="flex items-center gap-2 text-xs text-neutral-600">
                        <BookOpen className="w-3.5 h-3.5 text-neutral-500" /> {degree.stats.courseCount} {t('degree.stats.courses', 'Courses')}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-neutral-600">
                        <PlayCircle className="w-3.5 h-3.5 text-neutral-500" /> {degree.stats.totalLessons} {t('degree.stats.lessons', '课时')}
                      </div>
                      <div className="text-2xl font-bold font-mono tracking-tight text-neutral-900">
                        {degree.stats.estimatedHours}
                        <span className="text-xs font-sans font-normal text-neutral-600 ml-1">{t('degree.stats.hours', '小时')}</span>
                      </div>
                    </div>

                    {/* Arrow column */}
                    <div className="lg:col-span-1 p-6 flex items-center justify-end">
                      <ArrowUpRight className="w-5 h-5 text-neutral-500 group-hover:text-brand-700 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Sparkles } from 'lucide-react';
import type { HackathonStatus } from '@secondplanet/shared-types';
import { Seo } from '../../components/Seo';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { HackathonPosterTicket } from './HackathonPosterTicket';
import { useI18n } from '../../lib/cms';
import { Tabs } from '../../components/ui/Tabs';
import { SearchInput } from '../../components/ui/SearchInput';
import { QueryErrorState } from '../../components/QueryErrorState';
import { usePagination } from '../../hooks/usePagination';

type SimpleFilter = 'all' | 'open' | 'past';

const SIMPLE_TABS: { key: SimpleFilter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'open', label: '正在报名' },
  { key: 'past', label: '往期活动' },
];

const STATUS_PRIORITY: Record<HackathonStatus, number> = {
  active: 0,
  upcoming: 1,
  judging: 2,
  finished: 3,
  cancelled: 4,
};

export function HackathonListPage() {
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<SimpleFilter>('all');
  const { t } = useI18n();

  const { data: hackathons, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['hackathons', search],
    queryFn: async () => {
      const params: { search?: string } = {};
      if (search.trim()) params.search = search.trim();
      return hackathonsApi.getAll(params);
    },
  });

  const filteredHackathons = useMemo(() => {
    const list = (hackathons ?? []).filter((h) => {
      if (h.status === 'cancelled') return false;
      if (activeTab === 'all') return true;
      if (activeTab === 'open') return h.status === 'active' || h.status === 'upcoming';
      return h.status === 'judging' || h.status === 'finished';
    });
    return [...list].sort(
      (a, b) => (STATUS_PRIORITY[a.status] ?? 9) - (STATUS_PRIORITY[b.status] ?? 9),
    );
  }, [activeTab, hackathons]);

  const openCount = useMemo(
    () => (hackathons ?? []).filter((h) => h.status === 'active' || h.status === 'upcoming').length,
    [hackathons],
  );

  const featuredLive = useMemo(
    () =>
      (hackathons ?? []).find(
        (h) => (h.status === 'active' || h.status === 'upcoming') && h.tagline?.trim(),
      ) ??
      (hackathons ?? []).find((h) => h.status === 'active' || h.status === 'upcoming') ??
      null,
    [hackathons],
  );

  const pagination = usePagination(filteredHackathons, { pageSize: 24 });

  useEffect(() => {
    pagination.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, search]);

  return (
    <div className="bg-neutral-50 text-neutral-900 min-h-screen">
      <Seo
        title="黑客松 — SecondPlanet"
        description="不用组队，挑一场感兴趣的 AI 黑客松直接拿票开干。"
        path="/hackathons"
      />

      <section className="bg-neutral-950 text-ink-fg">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-brand-300 mb-2">
                <span className="w-1.5 h-1.5 rounded-full bg-brand-300 animate-pulse" aria-hidden="true" />
                <span>LIVE EVENTS</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-ink-fg">黑客松</h1>
              <p className="mt-1.5 text-sm sm:text-base text-ink-fg/75">
                限时共创 · 把想法做成可运行作品，不用组队，拿票就开干
              </p>
            </div>
            {openCount > 0 && (
              <div className="inline-flex items-center gap-2 self-start sm:self-auto rounded-full border border-neutral-800 bg-neutral-900 px-3.5 py-1.5 text-xs font-semibold text-ink-fg tabular-nums">
                <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse" aria-hidden="true" />
                <span>{openCount} 场正在开放报名</span>
              </div>
            )}
          </div>

          {featuredLive?.tagline?.trim() && (
            <div className="mt-5 rounded-2xl border border-neutral-800 border-l-4 border-l-brand-500 bg-neutral-900 px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-700 text-ink-fg px-2 py-0.5 uppercase tracking-wider">
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                    HOT · 主赛场焦点
                  </span>
                  <span className="text-ink-fg/75 truncate">{featuredLive.title}</span>
                </div>
                <p className="mt-1.5 text-sm sm:text-base font-bold text-ink-fg leading-snug">
                  「{featuredLive.tagline.trim()}」
                </p>
              </div>
              <Link
                to={`/hackathons/${featuredLive.id}`}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 self-start sm:self-center rounded-full bg-brand-700 text-ink-fg hover:bg-brand-500 px-4 py-2 text-xs font-semibold transition-colors"
              >
                <span>直达主赛场</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}
        </div>
      </section>

      <section className="bg-neutral-0 border-b border-neutral-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <Tabs<SimpleFilter>
            value={activeTab}
            onChange={setActiveTab}
            ariaLabel="黑客松筛选"
            items={SIMPLE_TABS}
            className="flex items-center gap-2"
            itemClassName={(_, active) =>
              `px-4 py-1.5 rounded-full whitespace-nowrap text-xs font-semibold transition-colors ${
                active
                  ? 'bg-neutral-900 text-neutral-0'
                  : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 hover:text-neutral-900'
              }`
            }
          />

          <div className="flex-1 max-w-sm">
            <SearchInput
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('common.search.placeholder.hackathon', '搜索黑客松...')}
              ariaLabel={t('common.search.placeholder.hackathon', '搜索黑客松...')}
            />
          </div>
        </div>
      </section>

      <section className="pt-8 pb-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          {isError ? (
            <QueryErrorState error={error} onRetry={refetch} />
          ) : isLoading ? (
            <div className="py-24 text-center text-neutral-600 text-sm">{t('common.loading', '加载中...')}</div>
          ) : pagination.pageItems.length ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {pagination.pageItems.map((h, idx) => (
                  <HackathonPosterTicket key={h.id} hackathon={h} seed={idx} />
                ))}
              </div>
              {pagination.totalPages > 1 && (
                <div className="mt-8 pt-5 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200">
                  <div className="text-sm text-neutral-600">
                    第 <span className="font-medium text-neutral-900">{pagination.currentPage}</span> /{' '}
                    {pagination.totalPages} 页
                    <span className="ml-2">· 共 {pagination.total} 条</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={pagination.prev}
                      disabled={!pagination.hasPrev}
                      className="px-3.5 py-1.5 rounded-full text-xs font-medium bg-neutral-0 border border-neutral-300 text-neutral-900 hover:bg-neutral-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      上一页
                    </button>
                    <button
                      type="button"
                      onClick={pagination.next}
                      disabled={!pagination.hasNext}
                      className="px-3.5 py-1.5 rounded-full text-xs font-medium bg-neutral-0 border border-neutral-300 text-neutral-900 hover:bg-neutral-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      下一页
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="py-20 text-center">
              <p className="text-lg font-semibold text-neutral-900">没有找到符合条件的黑客松</p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setActiveTab('all');
                }}
                className="inline-flex items-center gap-1.5 mt-4 text-sm font-medium text-brand-900 hover:underline"
              >
                清除筛选 <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

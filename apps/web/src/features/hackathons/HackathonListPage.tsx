import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Rocket, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { HackathonStatus } from '@secondplanet/shared-types';
import { Seo } from '../../components/Seo';
import { useAuthStore } from '../../stores/authStore';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { HackathonCard } from './HackathonCard';
import { useEnum, usePageSettings, useI18n, pickPage } from '../../lib/cms';
import { Tabs } from '../../components/ui/Tabs';
import { SearchInput } from '../../components/ui/SearchInput';
import { usePagination } from '../../hooks/usePagination';

export function HackathonListPage() {
  const user = useAuthStore((s) => s.user);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<HackathonStatus | 'all'>('all');

  const { t } = useI18n();
  const { data: statusItems = [] } = useEnum('hackathon_status');
  const TABS: { key: HackathonStatus | 'all'; label: string }[] = [
    { key: 'all', label: t('hackathon.tab.all', '全部') },
    ...statusItems.map((item) => ({
      key: item.value as HackathonStatus,
      label: item.label,
    })),
  ];

  const { data: hackathons, isLoading } = useQuery({
    queryKey: ['hackathons', activeTab, search],
    queryFn: async () => {
      const params: { status?: string; search?: string } = {};
      if (activeTab !== 'all') params.status = activeTab;
      if (search.trim()) params.search = search.trim();
      return hackathonsApi.getAll(params);
    },
  });

  // P1-4: 客户端分页(每页 24)
  const pagination = usePagination(hackathons ?? [], { pageSize: 24 });

  // 切 tab / 搜索条件变化后回到第 1 页 (hook 内部有越界 clamp, 这里主要是 UX 归位)
  useEffect(() => {
    pagination.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, search]);

  // CMS-driven copy
  const { data: pageData } = usePageSettings('hackathons', [
    'list.eyebrow', 'list.headline', 'list.sub', 'list.empty_eyebrow', 'list.empty_title',
  ]);
  const eyebrow = pickPage(pageData, 'list.eyebrow', 'zh-CN', t('hackathon.eyebrow.list', '/ Hackathons'));
  const headline = pickPage(pageData, 'list.headline', 'zh-CN', t('hackathon.headline.list', 'BUILD.\nSHIP.\nWIN.'));
  const sub = pickPage(pageData, 'list.sub', 'zh-CN', t('hackathon.sub.list', '加入开放式创新挑战赛，与社区一起构建 AI 与大模型应用，在限定时间内交付可演示的解决方案。'));
  const emptyEyebrow = pickPage(pageData, 'list.empty_eyebrow', 'zh-CN', t('hackathon.empty.eyebrow', '/ EMPTY'));
  const emptyTitle = pickPage(pageData, 'list.empty_title', 'zh-CN', t('hackathon.list.empty_title', '没有找到符合条件的黑客松'));
  const headlineLines = headline.split('\n');

  return (
    <div className="bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-900">
      <Seo
        title={headline.replace(/\n/g, ' ')}
        description={sub}
        path="/hackathons"
      />
      {/* Hero */}
      <section className="border-b border-neutral-200 bg-neutral-0 dark:bg-neutral-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 md:py-16">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-neutral-100 mb-4 text-xs font-medium text-neutral-700">
            <Rocket className="w-3.5 h-3.5 text-brand-700" />
            <span>{eyebrow}</span>
          </div>
          <h1 className="text-3xl md:text-5xl font-bold tracking-tight leading-tight mb-4 text-neutral-900">
            {headlineLines[0] ?? headline}
            {headlineLines[1] && (
              <>
                <br />{headlineLines[1]}
              </>
            )}
            {headlineLines[2] && (
              <>
                <br />
                <span className="text-brand-700">{headlineLines[2]}</span>
              </>
            )}
          </h1>
          <p className="text-neutral-600 text-base md:text-lg leading-relaxed max-w-2xl">
            {sub}
          </p>
        </div>
      </section>

      {/* Toolbar */}
      <section className="border-b border-neutral-200 bg-neutral-0 dark:bg-neutral-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col md:flex-row gap-4 items-stretch md:items-center justify-between">
          <Tabs<HackathonStatus | 'all'>
            value={activeTab}
            onChange={setActiveTab}
            ariaLabel="黑客松状态筛选"
            items={TABS.map((tab) => ({ key: tab.key, label: tab.label }))}
            className="flex flex-nowrap md:flex-wrap items-center gap-1.5 overflow-x-auto md:overflow-visible scrollbar-hide"
            itemClassName={(_, active) =>
              `px-3.5 py-1.5 rounded-full whitespace-nowrap text-xs font-medium transition-colors ${
                active ? 'bg-neutral-900 text-neutral-0' : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 hover:text-neutral-900'
              }`
            }
          />

          <div className="flex-1 max-w-md">
            <SearchInput
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('common.search.placeholder.hackathon', '搜索黑客松...')}
              ariaLabel={t('common.search.placeholder.hackathon', '搜索黑客松...')}
            />
          </div>
        </div>
      </section>

      {/* List */}
      <section className="py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {isLoading ? (
            <div className="py-24 text-center text-neutral-600 font-medium">{t('common.loading', '加载中...')}</div>
          ) : pagination.pageItems.length ? (
            <>
              <div className="space-y-4">
                {pagination.pageItems.map((h) => (
                  <div
                    key={h.id}
                    className="rounded-lg border border-neutral-200 bg-neutral-0 overflow-hidden hover:border-brand-300 transition-colors"
                  >
                    <HackathonCard
                      hackathon={h}
                      isOrganizer={!!user && h.organizerId === user.id}
                    />
                  </div>
                ))}
              </div>
              {pagination.totalPages > 1 && (
                <div className="mt-8 pt-5 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200">
                  <div className="text-sm text-neutral-600">
                    第 <span className="font-mono font-medium text-neutral-900">{pagination.currentPage}</span> / {pagination.totalPages} 页
                    <span className="ml-2 font-mono">· 共 {pagination.total} 条</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={pagination.prev}
                      disabled={!pagination.hasPrev}
                      className="px-3 py-1.5 rounded-md text-xs font-medium bg-neutral-0 border border-neutral-300 text-neutral-900 hover:bg-neutral-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      上一页
                    </button>
                    <button
                      type="button"
                      onClick={pagination.next}
                      disabled={!pagination.hasNext}
                      className="px-3 py-1.5 text-xs font-bold uppercase tracking-widest bg-neutral-50 dark:bg-neutral-100 border border-neutral-900 text-neutral-900 dark:text-neutral-900 hover:bg-neutral-950 hover:text-ink-fg disabled:opacity-40 disabled:cursor-not-allowed transition-colors focus:outline-none focus:ring-2 focus:ring-neutral-900"
                    >
                      下一页
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="py-24 text-center">
              <div className="text-[10px] font-bold uppercase tracking-[0.3em] text-neutral-600 mb-3">
                {emptyEyebrow}
              </div>
              <p className="text-2xl font-bold tracking-tighter text-neutral-900">{emptyTitle}</p>
              <Link
                to="/hackathons"
                className="inline-flex items-center gap-2 mt-6 text-xs font-bold uppercase tracking-widest text-neutral-900 hover:underline"
              >
                {t('common.clear_filter', '清除筛选')} <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

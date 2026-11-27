/**
 * AdminAuditLogsPage — 审计日志
 *
 * 列表 + 过滤(entity / action / userId)+ 分页
 * 数据源:GET /api/v1/audit-logs
 *
 * 4 tab 切换常见 entity:
 *   - all        (无过滤)
 *   - order      (entity=Order)
 *   - review     (entity=Review)
 *   - course     (entity=Course | Chapter | Lesson)
 */
import { useState, useMemo } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { Search, FileText, ShoppingCart, Star, BookOpen, Loader2 } from 'lucide-react';
import { auditLogsApi } from '../../lib/auditLogsApi';
import { AdminPageHeader, ADMIN_CARD_CLASS } from './components/AdminForm';

const TABS: {
  id: 'all' | 'order' | 'review' | 'course';
  label: string;
  entity?: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'all', label: '全部', icon: FileText },
  { id: 'order', label: '订单', entity: 'Order', icon: ShoppingCart },
  { id: 'review', label: '评价', entity: 'Review', icon: Star },
  { id: 'course', label: '课程', entity: 'Course', icon: BookOpen },
];

const PAGE_SIZE = 20;

export function AdminAuditLogsPage() {
  const [tab, setTab] = useState<'all' | 'order' | 'review' | 'course'>('all');
  const [userIdFilter, setUserIdFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [page, setPage] = useState(1);

  const activeTab = TABS.find((t) => t.id === tab)!;

  const queryParams = useMemo(
    () => ({
      entity: activeTab.entity,
      userId: userIdFilter || undefined,
      action: actionFilter || undefined,
      page,
      limit: PAGE_SIZE,
    }),
    [activeTab.entity, userIdFilter, actionFilter, page],
  );

  const { data, isLoading, isError, error, isFetching } = useQuery({
    queryKey: ['admin-audit-logs', queryParams],
    queryFn: () => auditLogsApi.list(queryParams),
    placeholderData: keepPreviousData,
  });

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div>
      {/* Header */}
      <AdminPageHeader
        eyebrow="Admin · Audit Logs"
        title="审计日志"
        description="全部敏感操作记录 · 仅 admin 可读 · 后端 guard 校验角色"
      />

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 mb-4">
        {TABS.map((t) => {
          const active = t.id === tab;
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setPage(1);
              }}
              className={`rounded-full px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                active
                  ? 'bg-neutral-900 text-neutral-0'
                  : 'bg-neutral-100 text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className={`${ADMIN_CARD_CLASS} p-4 mb-4 flex flex-col md:flex-row gap-3`}>
        <div className="flex-1 flex items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50/70 px-3.5 focus-within:border-brand-500 focus-within:bg-neutral-0 focus-within:ring-2 focus-within:ring-brand-500/20 transition-colors">
          <Search className="w-4 h-4 text-neutral-400 shrink-0" />
          <input
            type="text"
            value={userIdFilter}
            onChange={(e) => {
              setUserIdFilter(e.target.value);
              setPage(1);
            }}
            placeholder="按 userId 过滤"
            className="flex-1 py-2 bg-transparent text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none font-mono"
          />
        </div>
        <div className="flex-1 flex items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50/70 px-3.5 focus-within:border-brand-500 focus-within:bg-neutral-0 focus-within:ring-2 focus-within:ring-brand-500/20 transition-colors">
          <Search className="w-4 h-4 text-neutral-400 shrink-0" />
          <input
            type="text"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            placeholder="按 action 过滤（如 course.create）"
            className="flex-1 py-2 bg-transparent text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none font-mono"
          />
        </div>
      </div>

      {/* Table */}
      <div className={`${ADMIN_CARD_CLASS} overflow-hidden`}>
        <div className="hidden md:grid md:grid-cols-12 gap-4 px-5 py-3.5 bg-neutral-50 border-b border-neutral-200/80 text-xs font-semibold text-neutral-500">
          <div className="col-span-3">时间</div>
          <div className="col-span-2">操作人</div>
          <div className="col-span-2">动作</div>
          <div className="col-span-2">实体</div>
          <div className="col-span-3">详情</div>
        </div>
        {isLoading ? (
          <div className="p-16 text-center text-sm text-neutral-500 flex flex-col items-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-neutral-400" />
            加载中…
          </div>
        ) : isError ? (
          <div className="p-16 text-center text-sm text-danger-700">
            加载失败：{(error as any)?.message ?? '未知错误'}
          </div>
        ) : !data || data.data.length === 0 ? (
          <div className="p-16 text-center text-sm text-neutral-500">暂无日志</div>
        ) : (
          data.data.map((log) => (
            <div
              key={log.id}
              className="grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 px-5 py-4 text-sm border-b border-neutral-100 last:border-b-0 hover:bg-neutral-50/70 transition-colors items-center"
            >
              <div className="col-span-12 md:col-span-3 text-xs font-mono text-neutral-500">
                {new Date(log.createdAt).toLocaleString('zh-CN')}
              </div>
              <div className="col-span-12 md:col-span-2 font-mono text-xs truncate text-neutral-800">
                {log.userId ? (
                  <span title={log.userId}>
                    {log.userId.slice(0, 8)}…
                  </span>
                ) : (
                  <span className="text-neutral-400">system</span>
                )}
              </div>
              <div className="col-span-12 md:col-span-2">
                <span className="inline-flex items-center rounded-full px-2.5 py-0.5 bg-neutral-100 text-neutral-700 text-[11px] font-semibold font-mono">
                  {log.action}
                </span>
              </div>
              <div className="col-span-12 md:col-span-2 text-xs">
                <span className="font-semibold text-neutral-900">{log.entity}</span>
                {log.entityId && (
                  <span className="text-neutral-500 font-mono text-[11px] ml-1">
                    · {log.entityId.slice(0, 6)}…
                  </span>
                )}
              </div>
              <div className="col-span-12 md:col-span-3 text-xs font-mono text-neutral-500 truncate">
                {log.details ? JSON.stringify(log.details) : '—'}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Pagination */}
      {data && data.total > 0 && (
        <div className="flex items-center justify-between mt-4 text-xs">
          <div className="text-neutral-500">
            共 <span className="font-semibold text-neutral-900">{data.total}</span> 条 · 第{' '}
            <span className="font-semibold text-neutral-900">{page}</span> / {totalPages} 页
            {isFetching && <Loader2 className="w-3 h-3 inline ml-2 animate-spin" />}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="rounded-full border border-neutral-200 bg-neutral-0 px-4 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors disabled:opacity-40"
            >
              上一页
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="rounded-full border border-neutral-200 bg-neutral-0 px-4 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors disabled:opacity-40"
            >
              下一页
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

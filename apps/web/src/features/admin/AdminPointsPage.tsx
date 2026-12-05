/**
 * AdminPointsPage — 积分流水
 *
 * 用户详情页只有最近 20 条流水，做「取消报名回收邀请积分」这类账务调整时无法对账。
 * 这里提供全站流水 + 按来源类型筛选 + 导出 CSV，并可显示已回收（软删）的记录。
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import api from '../../lib/api';
import { AdminPageHeader, ADMIN_CARD_CLASS } from './components/AdminForm';
import { QueryErrorState } from '../../components/QueryErrorState';
import { useToast } from '../../components/auth/Toast';
import { extractBlobErrorMessage } from '../../lib/apiError';

interface PointTransactionRow {
  id: string;
  userId: string;
  amount: number;
  reason: string;
  refType?: string | null;
  refId?: string | null;
  deletedAt?: string | null;
  createdAt: string;
  user?: { id: string; name?: string | null; email?: string | null } | null;
}

const REF_TYPE_OPTIONS = [
  { value: '', label: '全部来源' },
  { value: 'hackathon_invite', label: '黑客松邀请' },
  { value: 'lesson', label: '课时' },
  { value: 'practice', label: '练习' },
  { value: 'badge', label: '徽章' },
  { value: 'enrollment', label: '报名' },
] as const;

const PAGE_SIZE = 50;

export function AdminPointsPage() {
  const { showToast } = useToast();
  const [refType, setRefType] = useState('');
  const [includeRevoked, setIncludeRevoked] = useState(true);
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin-point-transactions', refType, includeRevoked, page],
    queryFn: async () => {
      const { data } = await api.get('/api/v1/points/transactions', {
        params: {
          ...(refType ? { refType } : {}),
          includeRevoked: includeRevoked ? 'true' : 'false',
          page,
          limit: PAGE_SIZE,
        },
      });
      return data as { items: PointTransactionRow[]; total: number; page: number; limit: number };
    },
  });

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  async function handleExport() {
    setExporting(true);
    try {
      const { data: blob } = await api.get('/api/v1/points/transactions/export', {
        params: {
          ...(refType ? { refType } : {}),
          includeRevoked: includeRevoked ? 'true' : 'false',
        },
        responseType: 'blob',
        timeout: 120_000,
      });
      if (!blob || (blob as Blob).size === 0) {
        showToast('导出内容为空', 'error');
        return;
      }
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `积分流水-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      showToast('积分流水已导出', 'success');
    } catch (err) {
      showToast(await extractBlobErrorMessage(err, '导出失败，请重试'), 'error');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader
        eyebrow="Admin · Points"
        title="积分流水"
        description="全站积分发放与回收记录。已回收的流水保留痕迹（状态列标注），用于对账。"
      />

      <div className={`${ADMIN_CARD_CLASS} flex flex-wrap items-center gap-3`}>
        <select
          aria-label="按来源类型筛选"
          value={refType}
          onChange={(event) => {
            setRefType(event.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-neutral-300 bg-neutral-0 px-3 py-2 text-sm"
        >
          {REF_TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-neutral-700">
          <input
            type="checkbox"
            checked={includeRevoked}
            onChange={(event) => {
              setIncludeRevoked(event.target.checked);
              setPage(1);
            }}
          />
          显示已回收的流水
        </label>
        <div className="ml-auto">
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 rounded-full border border-neutral-300 bg-neutral-0 px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" /> {exporting ? '导出中…' : '按当前筛选导出 CSV'}
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="py-12 text-center text-sm text-neutral-500">加载积分流水...</div>
      ) : isError ? (
        <QueryErrorState error={error} onRetry={refetch} title="积分流水加载失败" />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-neutral-0">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-neutral-50 text-xs text-neutral-600">
              <tr>
                {['用户', '积分', '原因', '来源', '状态', '时间'].map((label) => (
                  <th key={label} className="px-4 py-3">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {items.map((row) => (
                <tr key={row.id} className={row.deletedAt ? 'bg-neutral-50/70 text-neutral-500' : ''}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-neutral-900">{row.user?.name || row.userId}</div>
                    <div className="text-xs text-neutral-500">{row.user?.email}</div>
                  </td>
                  <td className={`px-4 py-3 tabular-nums font-medium ${row.deletedAt ? 'line-through' : ''}`}>
                    {row.amount > 0 ? `+${row.amount}` : row.amount}
                  </td>
                  <td className="px-4 py-3 text-xs">{row.reason}</td>
                  <td className="px-4 py-3 text-xs text-neutral-600">
                    {REF_TYPE_OPTIONS.find((option) => option.value === row.refType)?.label ?? row.refType ?? '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        row.deletedAt ? 'bg-neutral-200 text-neutral-600' : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {row.deletedAt ? '已回收' : '有效'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs tabular-nums">{new Date(row.createdAt).toLocaleString('zh-CN')}</td>
                </tr>
              ))}
              {!items.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-neutral-500">暂无积分流水</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {total > PAGE_SIZE && (
        <div className="flex items-center justify-between text-xs text-neutral-600">
          <span>第 {page} / {totalPages} 页 · 共 {total} 条</span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              className="rounded-full border border-neutral-300 px-3 py-1 disabled:opacity-40"
            >
              上一页
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
              className="rounded-full border border-neutral-300 px-3 py-1 disabled:opacity-40"
            >
              下一页
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

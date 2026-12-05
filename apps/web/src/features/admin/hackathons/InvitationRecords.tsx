import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { hackathonsApi } from '../../../lib/hackathonsApi';
import { useToast } from '../../../components/auth/Toast';
import { Button } from '../../../components/ui/Button';
import { QueryErrorState } from '../../../components/QueryErrorState';

const REGISTRATION_LABELS: Record<string, string> = {
  registered: '有效报名',
  checked_in: '已签到',
  cancelled: '已取消',
};

// 引号转义、公式防护及 UTF-8 BOM 保证姓名和邮箱在表格软件中安全显示。
function csvCell(value: string | number): string {
  const text = String(value);
  const safe = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function InvitationRecords({ hackathonId }: { hackathonId: string }) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [selectedInviterId, setSelectedInviterId] = useState<string | null>(null);
  const { data: statistics = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin-hackathon-invitation-statistics', hackathonId],
    queryFn: () => hackathonsApi.getInvitationStatistics(hackathonId),
    enabled: !!hackathonId,
  });
  const searchTerm = search.trim().toLocaleLowerCase();
  const visibleInviters = statistics.filter(({ inviter }) =>
    `${inviter.name} ${inviter.email} ${inviter.id}`.toLocaleLowerCase().includes(searchTerm),
  );
  const selectedInviter = statistics.find(({ inviter }) => inviter.id === selectedInviterId);
  const activeCount = statistics.reduce((sum, row) => sum + row.registeredCount, 0);

  function exportCsv(detail: boolean) {
    const rows: Array<Array<string | number>> = detail
      ? [['邀请人ID', '邀请人', '邀请人邮箱', '报名人ID', '报名人', '报名人邮箱', '报名状态', '报名时间']]
      : [['邀请人ID', '邀请人', '邀请人邮箱', '有效报名人数', '已取消人数', '已发积分笔数', '已发积分']];
    for (const row of statistics) {
      const identity = [row.inviter.id, row.inviter.name, row.inviter.email ?? ''];
      if (detail) {
        for (const registration of row.registrations) {
          rows.push([...identity, registration.userId, registration.name, registration.email ?? '',
            REGISTRATION_LABELS[registration.status] ?? registration.status,
            // 之前直接写 ISO 原文（2026-11-29T10:52:19.562Z），表格里既难读又占宽
            new Date(registration.registeredAt).toLocaleString('zh-CN')]);
        }
      } else {
        rows.push([...identity, row.registeredCount, row.cancelledCount, row.rewardedCount, row.awardedPoints]);
      }
    }
    try {
      const blob = new Blob(['\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `邀请${detail ? '报名明细' : '统计'}-${hackathonId.replace(/[^a-zA-Z0-9_-]/g, '_')}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('导出完成', 'success');
    } catch {
      showToast('导出失败，请重试', 'error');
    }
  }

  if (isLoading) return <div className="py-8 text-center text-sm text-neutral-500">加载邀请统计...</div>;
  if (isError) return <QueryErrorState error={error} onRetry={refetch} title="邀请统计加载失败" />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-neutral-700">
          {statistics.length} 位邀请人，共带来 <strong>{activeCount}</strong> 位有效报名者
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" disabled={!statistics.length} onClick={() => exportCsv(false)}>导出邀请统计</Button>
          <Button variant="secondary" size="sm" disabled={!statistics.length} onClick={() => exportCsv(true)}>导出报名明细</Button>
          {!statistics.length && (
            <span className="self-center text-xs text-neutral-500">暂无邀请数据，导出按钮不可用</span>
          )}
        </div>
      </div>
      <p className="text-xs leading-relaxed text-neutral-500">
        有效报名包含已报名和已签到，已取消者单独统计。
        每位报名者只归属一位邀请人，历史重复记录按最早的邀请记录归因。积分列记录系统已发积分，线下奖励可依据导出名单核对。导出包含全部邀请人。
      </p>
      <input
        type="search"
        aria-label="搜索邀请人"
        placeholder="搜索邀请人姓名、邮箱或 ID"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        className="w-full sm:max-w-sm rounded-lg border border-neutral-300 bg-neutral-0 px-3 py-2 text-sm"
      />
      <div className="overflow-x-auto rounded-xl border border-neutral-200">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-neutral-50 text-xs text-neutral-600">
            <tr>
              {['邀请人', '有效报名', '已取消', '已发积分', ''].map((label) => <th key={label} className="px-4 py-3">{label}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {visibleInviters.map((row) => (
              <tr key={row.inviter.id}>
                <td className="px-4 py-3">
                  <div className="font-medium">{row.inviter.name || row.inviter.id}</div>
                  <div className="text-xs text-neutral-500">{row.inviter.email}</div>
                </td>
                <td className="px-4 py-3 tabular-nums">{row.registeredCount}</td>
                <td className="px-4 py-3 tabular-nums">{row.cancelledCount}</td>
                <td className="px-4 py-3 tabular-nums">{row.awardedPoints} 分（{row.rewardedCount} 笔）</td>
                <td className="px-4 py-3"><button type="button" className="text-brand-700 hover:underline" onClick={() => setSelectedInviterId(row.inviter.id)}>查看名单<span className="sr-only"> · {row.inviter.name}</span></button></td>
              </tr>
            ))}
            {!visibleInviters.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-neutral-500">{searchTerm ? '未找到匹配的邀请人' : '暂无通过邀请报名的人员'}</td></tr>}
          </tbody>
        </table>
      </div>
      {selectedInviter && (
        <section className="space-y-3" aria-label="邀请报名明细">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{selectedInviter.inviter.name} 邀请的报名人员</h3>
            <button type="button" onClick={() => setSelectedInviterId(null)} className="text-xs text-neutral-600 hover:underline">收起名单</button>
          </div>
          <div className="overflow-x-auto rounded-xl border border-neutral-200">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="bg-neutral-50 text-xs text-neutral-600"><tr>{['报名人', '邮箱', '报名状态', '报名时间'].map((label) => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead>
              <tbody className="divide-y divide-neutral-100">
                {selectedInviter.registrations.map((registration) => (
                  <tr key={registration.userId}>
                    <td className="px-4 py-3">{registration.name || registration.userId}</td>
                    <td className="px-4 py-3">{registration.email}</td>
                    <td className="px-4 py-3">{REGISTRATION_LABELS[registration.status] ?? registration.status}</td>
                    <td className="px-4 py-3">{new Date(registration.registeredAt).toLocaleString('zh-CN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

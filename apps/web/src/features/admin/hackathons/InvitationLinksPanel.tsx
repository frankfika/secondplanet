/**
 * 邀请记录表（管理员视角）
 *
 * 原先后台只有「按邀请人聚合的统计」，看不到邀请记录本身，也没法撤销；
 * getInvitationSummary / listInvitations(scope=all) / revokeInvitation 三个后端能力
 * 在 web 端只有定义、从不调用。这里把它们接上。
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { hackathonsApi } from '../../../lib/hackathonsApi';
import { useApiMutation } from '../../../hooks/useApiMutation';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { QueryErrorState } from '../../../components/QueryErrorState';

const STATUS_LABELS: Record<string, string> = {
  pending: '待接受',
  accepted: '已接受',
  revoked: '已撤销',
};

export function InvitationLinksPanel({ hackathonId }: { hackathonId: string }) {
  const [pendingRevoke, setPendingRevoke] = useState<{ id: string; label: string } | null>(null);

  const summaryQuery = useQuery({
    queryKey: ['admin-hackathon-invitation-summary', hackathonId],
    queryFn: () => hackathonsApi.getInvitationSummary(hackathonId, 'all'),
    enabled: !!hackathonId,
  });

  const recordsQuery = useQuery({
    queryKey: ['admin-hackathon-invitation-records', hackathonId],
    queryFn: () => hackathonsApi.listInvitations(hackathonId, 'all'),
    enabled: !!hackathonId,
  });

  const revokeMutation = useApiMutation({
    mutationFn: (invitationId: string) => hackathonsApi.revokeInvitation(hackathonId, invitationId),
    successMessage: '邀请记录已撤销',
    invalidateKeys: [
      ['admin-hackathon-invitation-records', hackathonId],
      ['admin-hackathon-invitation-summary', hackathonId],
      ['admin-hackathon-invitation-statistics', hackathonId],
    ],
    onSuccess: () => setPendingRevoke(null),
  });

  if (recordsQuery.isLoading || summaryQuery.isLoading) {
    return <div className="py-8 text-center text-sm text-neutral-500">加载邀请记录...</div>;
  }
  if (recordsQuery.isError) {
    return <QueryErrorState error={recordsQuery.error} onRetry={recordsQuery.refetch} title="邀请记录加载失败" />;
  }

  const records = recordsQuery.data ?? [];
  const summary = summaryQuery.data;

  return (
    <section className="space-y-3" aria-label="邀请记录">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-neutral-900">邀请记录</h3>
        {summary && (
          <p className="text-xs text-neutral-600">
            记录 <strong>{summary.total}</strong> 条（不含已撤销 {summary.revoked} 条）· 待接受{' '}
            <strong>{summary.pending}</strong> · 已接受 <strong>{summary.accepted}</strong> · 邀请成功去重人数{' '}
            <strong>{summary.invitees}</strong> · 净发放积分 <strong>{summary.awardedPoints}</strong>
          </p>
        )}
      </div>
      <p className="text-xs leading-relaxed text-neutral-500">
        通用分享链接保持可复用：每有一位受邀者通过它报名成功，系统会新建一条「已接受」记录，
        所以记录条数 ≠ 邀请人数。「净发放积分」已扣掉受邀者取消报名后回收的部分。
      </p>

      <div className="overflow-x-auto rounded-xl border border-neutral-200">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="bg-neutral-50 text-xs text-neutral-600">
            <tr>
              {['邀请人', '类型', '状态', '受邀人', '积分', '创建时间', '操作'].map((label) => (
                <th key={label} className="px-4 py-3">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {records.map((record) => {
              const isShareLink = !record.inviteeEmail && !record.inviteeUserId;
              const inviteeLabel =
                record.inviteeUser?.name ||
                record.inviteeName ||
                record.inviteeEmail ||
                (isShareLink ? '—（通用链接）' : '—');
              const canRevoke = record.status === 'pending';
              return (
                <tr key={record.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium">{record.inviter?.name || record.inviterId}</div>
                    <div className="text-xs text-neutral-500">{record.inviter?.email}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-neutral-600">
                    {isShareLink ? '通用链接' : '指定受邀人'}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        record.status === 'accepted'
                          ? 'bg-emerald-50 text-emerald-700'
                          : record.status === 'revoked'
                            ? 'bg-neutral-100 text-neutral-500'
                            : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {STATUS_LABELS[record.status] ?? record.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-neutral-700">{inviteeLabel}</td>
                  <td className="px-4 py-3 tabular-nums text-xs">
                    {record.rewardPointsAwarded ? `${record.rewardPointsAwarded} 分` : '—'}
                  </td>
                  <td className="px-4 py-3 text-xs text-neutral-600 tabular-nums">
                    {new Date(record.createdAt).toLocaleString('zh-CN')}
                  </td>
                  <td className="px-4 py-3">
                    {canRevoke ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        isLoading={revokeMutation.isPending && pendingRevoke?.id === record.id}
                        onClick={() => setPendingRevoke({ id: record.id, label: inviteeLabel })}
                      >
                        撤销
                      </Button>
                    ) : (
                      <span className="text-xs text-neutral-400">
                        {record.status === 'accepted' ? '已归因，不可撤销' : '已撤销'}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
            {!records.length && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-neutral-500">暂无邀请记录</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={!!pendingRevoke}
        onClose={() => setPendingRevoke(null)}
        onConfirm={() => {
          if (pendingRevoke) revokeMutation.mutate(pendingRevoke.id);
        }}
        title="确认撤销这条邀请？"
        description="撤销后该邀请链接/推荐码立即失效，已通过它报名的记录不受影响。"
        confirmText="确认撤销"
      />
    </section>
  );
}

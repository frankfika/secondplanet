import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Check,
  Copy,
  Gift,
  Link2,
  Save,
  Send,
  Settings2,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { hackathonsApi } from '../../../lib/hackathonsApi';
import { useToast } from '../../../components/auth/Toast';
import { ADMIN_ACTION_BUTTON_CLASS } from '../components/AdminForm';
import { adminHackathonsApi } from './types';

/**
 * 管理员看全活动的邀请统计(不只是自己发起的那些)。
 */
const INVITATION_SCOPE = 'all' as const;

interface InvitationsPanelProps {
  hackathonId: string;
  hackathonTitle?: string;
  allowInvitations?: boolean;
  inviteRewardEnabled?: boolean;
  inviteRewardPoints?: number;
  inviteRewardText?: string | null;
  inviteRewardMaxCount?: number | null;
  onConfigSaved?: () => void;
}

export function InvitationsPanel({
  hackathonId,
  hackathonTitle,
  allowInvitations: initialAllow = false,
  inviteRewardEnabled: initialRewardEnabled = false,
  inviteRewardPoints: initialRewardPoints = 0,
  inviteRewardText: initialRewardText = '',
  inviteRewardMaxCount: initialRewardMaxCount = null,
  onConfigSaved,
}: InvitationsPanelProps) {
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const [allowInvitations, setAllowInvitations] = useState(initialAllow);
  const [inviteRewardEnabled, setInviteRewardEnabled] = useState(initialRewardEnabled);
  const [inviteRewardPoints, setInviteRewardPoints] = useState(String(initialRewardPoints ?? 0));
  const [inviteRewardMaxCount, setInviteRewardMaxCount] = useState(
    initialRewardMaxCount != null ? String(initialRewardMaxCount) : '',
  );
  const [inviteRewardText, setInviteRewardText] = useState(initialRewardText ?? '');

  useEffect(() => {
    setAllowInvitations(initialAllow);
    setInviteRewardEnabled(initialRewardEnabled);
    setInviteRewardPoints(String(initialRewardPoints ?? 0));
    setInviteRewardMaxCount(initialRewardMaxCount != null ? String(initialRewardMaxCount) : '');
    setInviteRewardText(initialRewardText ?? '');
  }, [
    hackathonId,
    initialAllow,
    initialRewardEnabled,
    initialRewardPoints,
    initialRewardMaxCount,
    initialRewardText,
  ]);

  const [inviteeEmail, setInviteeEmail] = useState('');
  const [inviteeName, setInviteeName] = useState('');
  const [message, setMessage] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const {
    data: invitations = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['admin-hackathon-invitations', hackathonId],
    queryFn: () => hackathonsApi.listInvitations(hackathonId, 'all'),
    enabled: !!hackathonId,
  });

  // 邀请统计概览 —— 走独立端点, 不从下方表格反推。
  //
  // 口径提醒: 「邀请记录条数」≠「邀请人数」。通用分享链接被受邀者接受时,
  // 系统会为每位受邀者新建一条 status='accepted' 的记录(通用链接本身保持可复用),
  // 所以真正「通过邀请报名成功的人数」= 已接受 且 inviteeUserId 非空的去重用户数,
  // 也就是 summary.invitees; 表格行数只是记录条数。
  //
  // 失败隔离: 统计接口挂了(网络错误/旧版后端没有这个端点)时, useQuery 只把错误
  // 收进 query 状态, 不会抛到渲染层 —— 表现仅仅是统计区不显示, 下方邀请列表照常渲染。
  const { data: summary } = useQuery({
    queryKey: ['admin-hackathon-invitation-summary', hackathonId, INVITATION_SCOPE],
    queryFn: () => adminHackathonsApi.getInvitationSummary(hackathonId, INVITATION_SCOPE),
    // 接口不存在时直接不发请求, 避免拿一个必然失败的 promise 去刷错误日志
    enabled: !!hackathonId && typeof adminHackathonsApi.getInvitationSummary === 'function',
  });

  const saveConfigMutation = useMutation({
    mutationFn: () =>
      hackathonsApi.update(hackathonId, {
        allowInvitations,
        inviteRewardEnabled: allowInvitations ? inviteRewardEnabled : false,
        inviteRewardPoints: Number(inviteRewardPoints) || 0,
        inviteRewardMaxCount: inviteRewardMaxCount.trim()
          ? Number(inviteRewardMaxCount) || 0
          : null,
        inviteRewardText: inviteRewardText.trim() || null,
      }),
    onSuccess: () => {
      showToast('邀请与奖励设置已保存', 'success');
      queryClient.invalidateQueries({ queryKey: ['admin-hackathons'] });
      queryClient.invalidateQueries({ queryKey: ['hackathons'] });
      queryClient.invalidateQueries({ queryKey: ['hackathon', hackathonId] });
      onConfigSaved?.();
    },
    onError: (err: { response?: { data?: { message?: string | string[] } } }) => {
      const msg = err?.response?.data?.message;
      showToast(Array.isArray(msg) ? msg[0] : msg ?? '保存失败', 'error');
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: { inviteeEmail?: string; inviteeName?: string; message?: string }) =>
      hackathonsApi.createInvitation(hackathonId, payload),
    onSuccess: (_, variables) => {
      showToast(variables.inviteeEmail ? '已发送邀请' : '已生成专属分享链接', 'success');
      setInviteeEmail('');
      setInviteeName('');
      setMessage('');
      queryClient.invalidateQueries({ queryKey: ['admin-hackathon-invitations', hackathonId] });
      // 统计区跟着列表一起刷新, 否则新建的邀请不会计入上方数字
      queryClient.invalidateQueries({
        queryKey: ['admin-hackathon-invitation-summary', hackathonId, INVITATION_SCOPE],
      });
    },
    onError: (err: { response?: { data?: { message?: string | string[] } } }) => {
      const msg = err?.response?.data?.message;
      showToast(Array.isArray(msg) ? msg[0] : msg ?? '邀请创建失败', 'error');
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (invitationId: string) => hackathonsApi.revokeInvitation(hackathonId, invitationId),
    onSuccess: () => {
      showToast('已撤销邀请', 'success');
      queryClient.invalidateQueries({ queryKey: ['admin-hackathon-invitations', hackathonId] });
      // 撤销会让记录移出列表(列表不含已撤销), 统计区的「已撤销」数要跟着变
      queryClient.invalidateQueries({
        queryKey: ['admin-hackathon-invitation-summary', hackathonId, INVITATION_SCOPE],
      });
    },
    onError: () => showToast('撤销失败', 'error'),
  });

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  async function handleCopy(token: string, key: string) {
    const url = `${origin}/hackathons/${hackathonId}?invite=${encodeURIComponent(token)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(key);
      showToast('邀请链接已复制', 'success');
      window.setTimeout(() => setCopiedId((cur) => (cur === key ? null : cur)), 2000);
    } catch {
      showToast('复制失败，请手动复制', 'error');
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = inviteeEmail.trim();
    if (!email) {
      showToast('请填写受邀人邮箱', 'error');
      return;
    }
    createMutation.mutate({
      inviteeEmail: email,
      inviteeName: inviteeName.trim() || undefined,
      message: message.trim() || undefined,
    });
  }

  return (
    <div className="space-y-6">
      {/* 活动邀请与奖励配置 */}
      <div className="rounded-xl border border-neutral-200 bg-neutral-0 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
            <Settings2 className="w-4 h-4 text-brand-900" />
            <span>本场活动邀请与奖励规则</span>
          </div>
          <button
            type="button"
            disabled={saveConfigMutation.isPending}
            onClick={() => saveConfigMutation.mutate()}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-neutral-900 text-neutral-0 px-4 text-xs font-semibold hover:bg-neutral-800 transition-colors disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saveConfigMutation.isPending ? '保存中…' : '保存邀请设置'}</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-5 pt-1">
          <label className="inline-flex items-center gap-2 cursor-pointer text-sm font-medium text-neutral-900">
            <input
              type="checkbox"
              checked={allowInvitations}
              onChange={(e) => setAllowInvitations(e.target.checked)}
              className="w-4 h-4 rounded border-neutral-300 text-brand-900 focus:ring-brand-500"
            />
            <span>开启人员邀请功能（允许选手生成链接、专属海报并按邮箱邀请）</span>
          </label>

          {allowInvitations && (
            <label className="inline-flex items-center gap-2 cursor-pointer text-sm font-medium text-neutral-900">
              <input
                type="checkbox"
                checked={inviteRewardEnabled}
                onChange={(e) => setInviteRewardEnabled(e.target.checked)}
                className="w-4 h-4 rounded border-neutral-300 text-brand-900 focus:ring-brand-500"
              />
              <span className="inline-flex items-center gap-1">
                <Gift className="w-3.5 h-3.5 text-brand-900" />
                开启邀请激励奖励
              </span>
            </label>
          )}
        </div>

        {allowInvitations && inviteRewardEnabled && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-neutral-100">
            <label className="md:col-span-3 block space-y-1">
              <span className="text-xs font-medium text-neutral-700">每成功邀请 1 人奖励积分</span>
              <input
                type="number"
                min={0}
                max={10000}
                value={inviteRewardPoints}
                onChange={(e) => setInviteRewardPoints(e.target.value)}
                className="w-full h-10 rounded-lg border border-neutral-300 bg-neutral-0 px-3 text-sm text-neutral-900"
              />
            </label>
            <label className="md:col-span-3 block space-y-1">
              <span className="text-xs font-medium text-neutral-700">单人奖励人数上限（空=不限）</span>
              <input
                type="number"
                min={0}
                max={1000}
                value={inviteRewardMaxCount}
                onChange={(e) => setInviteRewardMaxCount(e.target.value)}
                placeholder="例如：10"
                className="w-full h-10 rounded-lg border border-neutral-300 bg-neutral-0 px-3 text-sm text-neutral-900"
              />
            </label>
            <label className="md:col-span-6 block space-y-1">
              <span className="text-xs font-medium text-neutral-700">奖励说明文案（展示在邀请抽屉与海报中）</span>
              <input
                type="text"
                maxLength={1000}
                value={inviteRewardText}
                onChange={(e) => setInviteRewardText(e.target.value)}
                placeholder="例如：每成功邀请 1 位好友报名即得 50 积分，满 3 人送周边"
                className="w-full h-10 rounded-lg border border-neutral-300 bg-neutral-0 px-3 text-sm text-neutral-900"
              />
            </label>
          </div>
        )}
      </div>

      {/* 邀请发送区 */}
      {!allowInvitations ? (
        <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-5 text-sm text-neutral-600">
          当前活动尚未开启人员邀请功能，勾选上方「开启人员邀请功能」并点击「保存邀请设置」后，即可支持选手自助邀请和管理员代发邀请。
        </div>
      ) : (
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
              <UserPlus className="w-4 h-4 text-brand-900" />
              <span>邀请参与者加入{hackathonTitle ? `「${hackathonTitle}」` : ''}</span>
            </div>
            <button
              type="button"
              disabled={createMutation.isPending}
              onClick={() => createMutation.mutate({})}
              className="inline-flex items-center gap-1.5 rounded-full border border-neutral-300 bg-neutral-0 px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100 transition-colors"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>生成通用邀请链接</span>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <label className="md:col-span-4 block space-y-1">
              <span className="text-xs font-medium text-neutral-700">受邀人邮箱 *</span>
              <input
                type="email"
                required
                value={inviteeEmail}
                onChange={(e) => setInviteeEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full h-10 rounded-lg border border-neutral-300 bg-neutral-0 px-3 text-sm text-neutral-900"
              />
            </label>
            <label className="md:col-span-3 block space-y-1">
              <span className="text-xs font-medium text-neutral-700">受邀人称呼</span>
              <input
                type="text"
                maxLength={80}
                value={inviteeName}
                onChange={(e) => setInviteeName(e.target.value)}
                placeholder="可选"
                className="w-full h-10 rounded-lg border border-neutral-300 bg-neutral-0 px-3 text-sm text-neutral-900"
              />
            </label>
            <label className="md:col-span-3 block space-y-1">
              <span className="text-xs font-medium text-neutral-700">附言</span>
              <input
                type="text"
                maxLength={300}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="欢迎参加本次黑客松"
                className="w-full h-10 rounded-lg border border-neutral-300 bg-neutral-0 px-3 text-sm text-neutral-900"
              />
            </label>
            <div className="md:col-span-2">
              <button type="submit" disabled={createMutation.isPending} className={ADMIN_ACTION_BUTTON_CLASS}>
                <Send className="w-3.5 h-3.5" />
                <span>发送邀请</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {summary && (
        <div className="rounded-xl border border-neutral-200 bg-neutral-0 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
              <BarChart3 className="w-4 h-4 text-brand-900" />
              <span>邀请与报名概览</span>
            </div>
            <span className="text-xs text-neutral-500">全活动范围</span>
          </div>

          <div className="flex flex-wrap items-end gap-x-6 gap-y-3 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2.5">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-medium text-neutral-700">
                <Users className="w-3.5 h-3.5 text-brand-900" />
                邀请成功人数
              </div>
              <div className="mt-0.5 flex items-baseline gap-1">
                <span className="text-xl font-bold text-neutral-900 tabular-nums">
                  {summary.invitees}
                </span>
                <span className="text-xs text-neutral-500">人</span>
              </div>
            </div>
            <div>
              <div className="text-xs font-medium text-neutral-700">邀请记录条数</div>
              <div className="mt-0.5 flex items-baseline gap-1">
                <span className="text-xl font-bold text-neutral-900 tabular-nums">
                  {summary.total}
                </span>
                <span className="text-xs text-neutral-500">条</span>
              </div>
            </div>
            <p className="min-w-[240px] flex-1 text-xs leading-relaxed text-neutral-500">
              通用分享链接被受邀者接受时，系统会为每位受邀者新建一条「已接受」记录（链接本身仍可复用），
              所以「记录条数」不等于「邀请人数」——上面「邀请成功人数」才是真正通过邀请报名成功的去重人数。
              已撤销记录不在下方列表中（列表只显示未撤销记录），仅在此处计数。
            </p>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: '已接受', value: summary.accepted, unit: '条' },
              { label: '待接受', value: summary.pending, unit: '条' },
              { label: '已撤销', value: summary.revoked, unit: '条' },
              { label: '通用分享链接', value: summary.shareLinks, unit: '条' },
              { label: '已发奖励', value: summary.rewarded, unit: '笔' },
              { label: '已发积分', value: summary.awardedPoints, unit: '分' },
            ].map((metric) => (
              <div
                key={metric.label}
                className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2"
              >
                <div className="text-xs font-medium text-neutral-700">{metric.label}</div>
                <div className="mt-0.5 flex items-baseline gap-1">
                  <span className="text-sm font-semibold text-neutral-900 tabular-nums">
                    {metric.value}
                  </span>
                  <span className="text-xs text-neutral-500">{metric.unit}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold text-neutral-600">
            全部邀请记录 ({invitations.length} 条
            {summary ? ` · 邀请成功 ${summary.invitees} 人` : ''})
          </h4>
        </div>
        {isLoading ? (
          <div className="py-8 text-center text-sm text-neutral-500">加载中...</div>
        ) : isError ? (
          <div className="rounded-xl border border-danger-500/30 bg-danger-100/70 px-4 py-6 text-center space-y-2">
            <p className="text-sm text-danger-700">邀请记录加载失败</p>
            <button
              type="button"
              onClick={() => refetch()}
              className="inline-flex items-center rounded-full border border-neutral-300 bg-neutral-0 px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 transition-colors"
            >
              重试
            </button>
          </div>
        ) : invitations.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-200 py-10 text-center text-sm text-neutral-500">
            暂无人员邀请记录
          </div>
        ) : (
          <div className="overflow-x-auto border border-neutral-200/80 rounded-2xl bg-neutral-0 shadow-sm">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b border-neutral-200/80 bg-neutral-50 text-xs font-semibold text-neutral-500">
                <tr>
                  <th className="px-4 py-3">受邀人</th>
                  <th className="px-4 py-3">发起人</th>
                  <th className="px-4 py-3">状态</th>
                  <th className="px-4 py-3">已发奖励</th>
                  <th className="px-4 py-3">创建时间</th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {invitations.map((inv) => {
                  const inviteeLabel = inv.inviteeEmail
                    ? inv.inviteeName || inv.inviteeUser?.name || inv.inviteeEmail
                    : '通用分享链接';
                  const isAccepted = inv.status === 'accepted';
                  return (
                    <tr key={inv.id} className="hover:bg-neutral-50/70 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-medium text-neutral-900">{inviteeLabel}</div>
                        {inv.inviteeEmail && (
                          <div className="text-xs text-neutral-500">{inv.inviteeEmail}</div>
                        )}
                        {inv.message && (
                          <div className="text-xs text-neutral-500 mt-0.5 line-clamp-1">“{inv.message}”</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-neutral-600">
                        {inv.inviter?.name ?? '成员'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            isAccepted
                              ? 'bg-brand-50 text-brand-900'
                              : 'bg-neutral-100 text-neutral-700'
                          }`}
                        >
                          {isAccepted ? '已接受' : '待接受'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums">
                        {(inv.rewardPointsAwarded ?? 0) > 0 ? (
                          <span className="inline-flex items-center rounded-full bg-brand-50 text-brand-900 px-2.5 py-0.5 text-[11px] font-semibold">
                            +{inv.rewardPointsAwarded} 积分
                          </span>
                        ) : (
                          <span className="text-neutral-500">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-neutral-500 tabular-nums">
                        {new Date(inv.createdAt).toLocaleDateString('zh-CN')}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleCopy(inv.token, inv.id)}
                            title="复制邀请链接"
                            className="p-1.5 rounded-lg text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"
                          >
                            {copiedId === inv.id ? (
                              <Check className="w-3.5 h-3.5 text-brand-900" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={revokeMutation.isPending}
                            onClick={() => revokeMutation.mutate(inv.id)}
                            title="撤销邀请"
                            className="p-1.5 rounded-lg text-neutral-500 hover:bg-danger-100 hover:text-danger-700 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

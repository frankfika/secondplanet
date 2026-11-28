import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Gift, Image as ImageIcon, Link2, Mail, Send, Trash2, UserPlus } from 'lucide-react';
import type { HackathonWithDetails } from '@secondplanet/shared-types';
import { Drawer } from '../../components/ui/Drawer';
import { useToast } from '../../components/auth/Toast';
import { useAuthStore } from '../../stores/authStore';
import { hackathonsApi, type HackathonInvitationItem } from '../../lib/hackathonsApi';
import { HackathonInvitePoster } from './HackathonInvitePoster';

interface HackathonInviteDrawerProps {
  hackathon: HackathonWithDetails;
  posterSrc: string;
  dateRange: string;
  open: boolean;
  onClose: () => void;
}

type InviteDrawerTab = 'link' | 'poster';

export function HackathonInviteDrawer({
  hackathon,
  posterSrc,
  dateRange,
  open,
  onClose,
}: HackathonInviteDrawerProps) {
  const user = useAuthStore((state) => state.user);
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const location = useLocation();

  const [tab, setTab] = useState<InviteDrawerTab>('link');
  const [inviteeEmail, setInviteeEmail] = useState('');
  const [inviteeName, setInviteeName] = useState('');
  const [message, setMessage] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [shareInvitation, setShareInvitation] = useState<HackathonInvitationItem | null>(null);

  useEffect(() => {
    if (!open) setTab('link');
  }, [open]);

  const {
    data: invitations = [],
    isLoading,
    isError: isListError,
    refetch: refetchInvitations,
  } = useQuery({
    queryKey: ['hackathon-invitations', hackathon.id],
    queryFn: () => hackathonsApi.listInvitations(hackathon.id, 'mine'),
    enabled: open && !!user && !!hackathon.id && !!hackathon.allowInvitations,
  });

  const existingLinkInvite = useMemo(
    () =>
      invitations.find((item) => !item.inviteeEmail && item.status === 'pending') ??
      shareInvitation,
    [invitations, shareInvitation],
  );

  const ensureLinkMutation = useMutation({
    mutationFn: () => hackathonsApi.createInvitation(hackathon.id, {}),
    onSuccess: (created) => {
      setShareInvitation(created);
      queryClient.invalidateQueries({ queryKey: ['hackathon-invitations', hackathon.id] });
    },
  });
  const {
    mutate: ensureShareLink,
    reset: resetShareLink,
    isPending: isCreatingLink,
    isError: isCreateLinkError,
  } = ensureLinkMutation;

  useEffect(() => {
    if (!open) {
      resetShareLink();
    }
  }, [open, resetShareLink]);

  useEffect(() => {
    if (
      !open ||
      !user ||
      !hackathon.allowInvitations ||
      isLoading ||
      isListError ||
      existingLinkInvite ||
      isCreatingLink ||
      isCreateLinkError
    ) {
      return;
    }
    ensureShareLink();
  }, [
    open,
    user,
    hackathon.allowInvitations,
    isLoading,
    isListError,
    existingLinkInvite,
    isCreatingLink,
    isCreateLinkError,
    ensureShareLink,
  ]);

  const emailInviteMutation = useMutation({
    mutationFn: (payload: { inviteeEmail: string; inviteeName?: string; message?: string }) =>
      hackathonsApi.createInvitation(hackathon.id, payload),
    onSuccess: () => {
      showToast('邀请已发送', 'success');
      setInviteeEmail('');
      setInviteeName('');
      setMessage('');
      queryClient.invalidateQueries({ queryKey: ['hackathon-invitations', hackathon.id] });
    },
    onError: (err: { response?: { data?: { message?: string | string[] } } }) => {
      const msg = err?.response?.data?.message;
      showToast(Array.isArray(msg) ? msg[0] : msg ?? '发送邀请失败', 'error');
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (invitationId: string) => hackathonsApi.revokeInvitation(hackathon.id, invitationId),
    onSuccess: () => {
      showToast('邀请已撤销', 'success');
      queryClient.invalidateQueries({ queryKey: ['hackathon-invitations', hackathon.id] });
    },
    onError: () => showToast('撤销失败，请重试', 'error'),
  });

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const shareUrl = existingLinkInvite
    ? `${origin}/hackathons/${hackathon.id}?invite=${encodeURIComponent(existingLinkInvite.token)}`
    : `${origin}/hackathons/${hackathon.id}`;

  const sentEmailInvitations = useMemo(
    () => invitations.filter((item) => item.inviteeEmail !== null || item.status === 'accepted'),
    [invitations],
  );

  const acceptedCount = useMemo(
    () => invitations.filter((item) => item.status === 'accepted').length,
    [invitations],
  );
  const earnedRewardPoints = useMemo(
    () => invitations.reduce((sum, item) => sum + (item.rewardPointsAwarded ?? 0), 0),
    [invitations],
  );

  async function handleCopy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showToast('邀请链接已复制', 'success');
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      showToast('请手动全选复制链接', 'error');
    }
  }

  function handleSendEmail(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = inviteeEmail.trim();
    if (!email) {
      showToast('请输入好友邮箱', 'error');
      return;
    }
    emailInviteMutation.mutate({
      inviteeEmail: email,
      inviteeName: inviteeName.trim() || undefined,
      message: message.trim() || undefined,
    });
  }

  const loginHref = `/auth/login?from=${encodeURIComponent(location.pathname + location.search)}`;
  const rewardPoints = hackathon.inviteRewardPoints ?? 0;
  const rewardMaxCount = hackathon.inviteRewardMaxCount ?? 0;

  return (
    <Drawer open={open} onClose={onClose} title={`邀请好友 · ${hackathon.title}`} width={520}>
      <div className="p-5 space-y-5">
        {hackathon.inviteRewardEnabled && (
          <div className="rounded-2xl border border-brand-300/60 bg-brand-50/85 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
                <Gift className="w-4 h-4 text-brand-900 shrink-0" />
                <span>
                  {rewardPoints > 0 ? `邀请好友报名 · 每人奖励 +${rewardPoints} 积分` : '邀请有奖活动'}
                </span>
              </div>
              {rewardMaxCount > 0 && (
                <span className="rounded-full bg-neutral-0 px-2.5 py-0.5 text-[11px] font-medium text-brand-900">
                  单人上限 {rewardMaxCount} 人
                </span>
              )}
            </div>
            {hackathon.inviteRewardText && (
              <p className="text-xs text-neutral-700 leading-relaxed">{hackathon.inviteRewardText}</p>
            )}
            {user && (
              <div className="pt-1 flex flex-wrap items-center gap-3 text-xs font-medium text-brand-900 tabular-nums">
                <span>已成功邀请 {acceptedCount} 人</span>
                {rewardPoints > 0 && <span>累计获得 {earnedRewardPoints} 积分</span>}
              </div>
            )}
          </div>
        )}

        {/* 模式切换：链接与邮箱邀请 / 专属邀请海报 */}
        <div
          role="tablist"
          aria-label="邀请方式"
          className="inline-flex rounded-full bg-neutral-100 p-1 w-full sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'link'}
            onClick={() => setTab('link')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'link'
                ? 'bg-neutral-0 text-neutral-900 shadow-sm'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>链接与好友</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'poster'}
            onClick={() => setTab('poster')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'poster'
                ? 'bg-neutral-0 text-neutral-900 shadow-sm'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>专属邀请海报</span>
          </button>
        </div>

        {tab === 'poster' ? (
          <HackathonInvitePoster
            hackathonTitle={hackathon.title}
            tagline={hackathon.tagline}
            posterSrc={posterSrc}
            dateRange={dateRange}
            location={hackathon.location || '线上'}
            inviterName={user?.name || 'SecondPlanet 社区'}
            inviteUrl={shareUrl}
            inviteRewardEnabled={hackathon.inviteRewardEnabled}
            inviteRewardPoints={hackathon.inviteRewardPoints}
            inviteRewardText={hackathon.inviteRewardText}
          />
        ) : (
          <div className="space-y-6">
            {/* 专属邀请链接 */}
            <section className="rounded-2xl border border-neutral-200/80 bg-neutral-50 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Link2 className="w-4 h-4 text-brand-900 shrink-0" />
                <h3 className="text-sm font-semibold text-neutral-900">
                  {user ? '你的专属邀请链接' : '分享活动链接'}
                </h3>
              </div>
              <p className="text-xs text-neutral-600 leading-relaxed">
                {user
                  ? hackathon.inviteRewardEnabled && rewardPoints > 0
                    ? `好友通过你的专属链接或海报报名后，系统将自动发放 +${rewardPoints} 积分奖励。`
                    : '好友通过该链接打开活动并完成报名后，系统会自动关联并通知你。'
                  : '复制下方链接即可分享给好友；登录后还可生成专属邀请海报、追踪链接并赢取奖励。'}
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  aria-label="邀请链接"
                  value={isCreatingLink && !existingLinkInvite ? '正在生成邀请链接…' : shareUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="flex-1 min-w-0 h-10 rounded-xl border border-neutral-200 bg-neutral-0 px-3 text-xs font-mono text-neutral-700 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
                />
                <button
                  type="button"
                  onClick={() => handleCopy(shareUrl, 'share-link')}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-neutral-900 text-neutral-0 px-4 text-xs font-semibold hover:bg-neutral-800 transition-colors"
                >
                  {copiedKey === 'share-link' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>已复制</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>{user ? '复制链接' : '复制活动链接'}</span>
                    </>
                  )}
                </button>
              </div>
              {user && isCreateLinkError && !existingLinkInvite && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-danger-500/30 bg-danger-100/70 px-3 py-2 text-xs text-danger-700">
                  <span>专属邀请链接生成失败，当前暂显示活动基础链接。</span>
                  <button
                    type="button"
                    onClick={() => {
                      resetShareLink();
                      ensureShareLink();
                    }}
                    className="shrink-0 font-semibold underline underline-offset-2 hover:text-neutral-900"
                  >
                    重试生成
                  </button>
                </div>
              )}
              {!user && (
                <div className="pt-1">
                  <Link
                    to={loginHref}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-900 hover:underline"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>登录后生成专属邀请海报与追踪链接</span>
                  </Link>
                </div>
              )}
            </section>

            {/* 按邮箱邀请 */}
            {user && (
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-brand-900 shrink-0" />
                  <h3 className="text-sm font-semibold text-neutral-900">按邮箱邀请好友</h3>
                </div>
                <form onSubmit={handleSendEmail} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-neutral-700">好友邮箱 *</span>
                      <input
                        type="email"
                        required
                        value={inviteeEmail}
                        onChange={(e) => setInviteeEmail(e.target.value)}
                        placeholder="friend@example.com"
                        className="w-full h-10 rounded-xl border border-neutral-200 bg-neutral-0 px-3 text-sm text-neutral-900 placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-neutral-700">好友称呼（可选）</span>
                      <input
                        type="text"
                        maxLength={80}
                        value={inviteeName}
                        onChange={(e) => setInviteeName(e.target.value)}
                        placeholder="例如：张三"
                        className="w-full h-10 rounded-xl border border-neutral-200 bg-neutral-0 px-3 text-sm text-neutral-900 placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
                      />
                    </label>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-neutral-700">邀请附言（可选）</span>
                    <textarea
                      rows={2}
                      maxLength={300}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="一起做个有趣的作品吧！"
                      className="w-full rounded-xl border border-neutral-200 bg-neutral-0 px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30 resize-none"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={emailInviteMutation.isPending}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-neutral-900 text-neutral-0 px-5 text-sm font-semibold hover:bg-neutral-800 transition-colors disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{emailInviteMutation.isPending ? '发送中…' : '发送邀请'}</span>
                  </button>
                </form>
              </section>
            )}

            {/* 我发出的邀请列表 */}
            {user && (
              <section className="space-y-3 pt-2 border-t border-neutral-200/80">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-neutral-900">我发出的邀请</h3>
                  {sentEmailInvitations.length > 0 && (
                    <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-mono text-neutral-600">
                      {sentEmailInvitations.length}
                    </span>
                  )}
                </div>
                {isLoading ? (
                  <p className="text-xs text-neutral-500 py-3">加载邀请记录…</p>
                ) : isListError ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-danger-500/30 bg-danger-100/70 px-3.5 py-2.5 text-xs text-danger-700">
                    <span>邀请记录加载失败，请稍后重试。</span>
                    <button
                      type="button"
                      onClick={() => refetchInvitations()}
                      className="shrink-0 font-semibold underline underline-offset-2 hover:text-neutral-900"
                    >
                      重试
                    </button>
                  </div>
                ) : sentEmailInvitations.length === 0 ? (
                  <p className="text-xs text-neutral-500 py-3">
                    暂无记录，发送邮件邀请、复制链接或生成专属海报分享给好友即可开始。
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {sentEmailInvitations.map((item) => {
                      const displayName =
                        item.inviteeUser?.name || item.inviteeName || item.inviteeEmail || '受邀参与者';
                      const itemLink = `${origin}/hackathons/${hackathon.id}?invite=${encodeURIComponent(item.token)}`;
                      const isAccepted = item.status === 'accepted';
                      return (
                        <li
                          key={item.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200/80 bg-neutral-0 px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-medium text-neutral-900 truncate">
                                {displayName}
                              </span>
                              <span
                                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium shrink-0 ${
                                  isAccepted
                                    ? 'bg-brand-50 text-brand-900'
                                    : 'bg-neutral-100 text-neutral-600'
                                }`}
                              >
                                {isAccepted ? '已接受' : '待接受'}
                              </span>
                              {(item.rewardPointsAwarded ?? 0) > 0 && (
                                <span className="inline-flex items-center rounded-full bg-brand-700 text-ink-fg px-2 py-0.5 text-[10px] font-semibold shrink-0">
                                  +{item.rewardPointsAwarded} 积分
                                </span>
                              )}
                            </div>
                            {item.inviteeEmail && (
                              <p className="text-xs text-neutral-500 truncate">{item.inviteeEmail}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {!isAccepted && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleCopy(itemLink, item.id)}
                                  title="复制该邀请链接"
                                  className="p-2 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 transition-colors"
                                >
                                  {copiedKey === item.id ? (
                                    <Check className="w-3.5 h-3.5 text-brand-900" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={revokeMutation.isPending}
                                  onClick={() => revokeMutation.mutate(item.id)}
                                  title="撤销邀请"
                                  className="p-2 rounded-lg text-neutral-500 hover:text-danger-700 hover:bg-danger-100 transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}
          </div>
        )}
      </div>
    </Drawer>
  );
}

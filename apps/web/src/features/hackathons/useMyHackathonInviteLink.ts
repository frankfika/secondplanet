/**
 * useMyHackathonInviteLink —— 「我的专属邀请链接」单一数据源
 *
 * 黑客松邀请功能里的通用分享链接(无邮箱、可复用)是 find-or-create 语义:
 * 先拉取我创建的邀请列表, 找到那条「无邮箱 + 待接受」的通用链接就复用;
 * 没有则自动创建一条(后端幂等)。抽屉与报名成功后的「邀请好友」区块共用本 hook,
 * 保证只有一份实现, 并通过共享的 queryKey 复用缓存。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../../stores/authStore';
import { hackathonsApi, type HackathonInvitationItem } from '../../lib/hackathonsApi';

/** 自动创建通用分享链接时使用的缓存 key(保证多个组件实例只发一次请求) */
const ensureLinkKey = (hackathonId: string, userId: string | undefined) => ['hackathon-invite-link', hackathonId, userId] as const;

export interface UseMyHackathonInviteLinkOptions {
  hackathonId: string;
  /** 未登录 / 活动未开启邀请 / 组件未展开时关闭一切请求 */
  enabled: boolean;
}

export interface UseMyHackathonInviteLinkResult {
  /** 我创建的全部邀请 */
  invitations: HackathonInvitationItem[];
  /** 可复用的通用分享链接(无邮箱 + 待接受) */
  linkInvite: HackathonInvitationItem | null;
  /** 分享链接(无 token 时退化为活动基础链接) */
  shareUrl: string;
  /** 邀请列表加载中 */
  isLoading: boolean;
  /** 邀请列表加载失败 */
  isError: boolean;
  error: unknown;
  /** 正在创建通用分享链接 */
  isEnsuring: boolean;
  /** 创建通用分享链接失败 */
  isCreateError: boolean;
  createError: unknown;
  /** 手动创建(重试)通用分享链接 */
  ensureLink: () => void;
  /** 重新拉取邀请列表 */
  retry: () => void;
}

export function useMyHackathonInviteLink({
  hackathonId,
  enabled,
}: UseMyHackathonInviteLinkOptions): UseMyHackathonInviteLinkResult {
  const queryClient = useQueryClient();
  const userId = useAuthStore((state) => state.user?.id);
  const identity = JSON.stringify([hackathonId, userId]);
  // 刚创建成功但列表尚未刷新时, 用它兜底展示链接
  const [createdInvite, setCreatedInvite] = useState<{ identity: string; invitation: HackathonInvitationItem } | null>(null);
  // 保证「自动创建」每个会话只尝试一次, 失败后交给用户手动重试
  const autoAttemptedRef = useRef<string | null>(null);

  const {
    data: invitations = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['hackathon-invitations', hackathonId, userId],
    queryFn: () => hackathonsApi.listInvitations(hackathonId, 'mine'),
    enabled: enabled && !!hackathonId,
  });

  const linkInvite = useMemo(() => {
    if (!enabled) return null;
    const fromList = invitations.find((item) => !item.inviteeEmail && item.status === 'pending');
    if (fromList) return fromList;
    // 刚创建的那条还没进列表时用它兜底; 列表里已有同 id 记录(例如被撤销)则不再兜底
    if (!createdInvite || createdInvite.identity !== identity || createdInvite.invitation.status !== 'pending') return null;
    if (invitations.some((item) => item.id === createdInvite.invitation.id)) return null;
    return createdInvite.invitation;
  }, [invitations, createdInvite, identity, enabled]);

  const createMutation = useMutation({
    mutationFn: async () => {
      const key = ensureLinkKey(hackathonId, userId);
      const createInvitation = () => hackathonsApi.createInvitation(hackathonId, {});
      // ensureQueryData: 「抽屉」与「报名区块」两个实例共享同一次在途/已完成的创建请求,
      // 后端对「无邮箱邀请」是幂等的, 只会复用同一条通用链接
      let created = await queryClient.ensureQueryData({
        queryKey: key,
        queryFn: createInvitation,
        staleTime: Infinity,
      });
      // 缓存里的链接已被好友接受/撤销时, 丢掉缓存重新取一条可用的
      const cachedList = queryClient.getQueryData<HackathonInvitationItem[]>([
        'hackathon-invitations',
        hackathonId,
        userId,
      ]);
      const stale =
        created.status !== 'pending' ||
        !!cachedList?.some((item) => item.id === created.id && item.status !== 'pending');
      if (stale) {
        queryClient.removeQueries({ queryKey: key });
        created = await queryClient.fetchQuery({
          queryKey: key,
          queryFn: createInvitation,
          staleTime: 0,
        });
      }
      setCreatedInvite({ identity, invitation: created });
      queryClient.invalidateQueries({ queryKey: ['hackathon-invitations', hackathonId] });
      return created;
    },
  });

  const {
    mutate: ensureLink,
    reset: resetCreate,
    isPending: isEnsuring,
    isError: isCreateError,
    error: createError,
  } = createMutation;

  // 关闭(退出抽屉 / 隐藏区块)时清空一次性状态, 下次打开重新走 find-or-create
  useEffect(() => {
    if (enabled) return;
    autoAttemptedRef.current = null;
    resetCreate();
  }, [enabled, resetCreate]);

  // 一键可得: 没有通用链接时自动创建, 不需要用户点任何按钮
  useEffect(() => {
    if (!enabled || !hackathonId) return;
    if (isLoading || isError || linkInvite || isEnsuring) return;
    if (autoAttemptedRef.current === identity) return;
    autoAttemptedRef.current = identity;
    ensureLink();
  }, [enabled, hackathonId, isLoading, isError, linkInvite, isEnsuring, ensureLink, identity]);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const shareUrl = linkInvite
    ? `${origin}/hackathons/${hackathonId}?invite=${encodeURIComponent(linkInvite.token)}`
    : `${origin}/hackathons/${hackathonId}`;

  return {
    invitations,
    linkInvite,
    shareUrl,
    isLoading,
    isError,
    error,
    isEnsuring,
    isCreateError,
    createError,
    ensureLink: () => ensureLink(),
    retry: () => {
      void refetch();
    },
  };
}

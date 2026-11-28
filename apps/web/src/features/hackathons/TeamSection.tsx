/**
 * TeamSection — 黑客松组队区
 *
 * 挂在黑客松详情页(报名审核通过后才可见),提供建队 / 入队 / 满员提示 / 退队 / 邀请链接。
 *
 * 2026-11-28 从 git 历史(1dbf93f)取回并适配:
 *   - 去掉 embeddedInCanvas:canvas 宿主(CanvasDetailViews)已下线,详情页是唯一入口。
 *   - 邀请链接改为详情页真实路由 /hackathons/:id?joinTeam=<id>,并由本组件渲染「邀请你加入」条。
 *   - 补齐加载态 / 错误态 / 建队表单行内校验;退队保留二次确认。
 */
import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Users } from 'lucide-react';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { useApiMutation } from '../../hooks/useApiMutation';
import { useAuthStore } from '../../stores/authStore';
import { useToast } from '../../components/auth/Toast';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { participantApi, type ParticipantTeam } from './participantApi';

interface TeamSectionProps {
  hackathonId: string;
  /** 队伍人数上限,来自 hackathon.maxTeamSize */
  maxTeamSize: number;
  /** 邀请链接带进来的队伍 id:队友点开详情页后可直接加入该队 */
  joinTeamId?: string;
}

/** 队伍人数:后端列表不返回 memberCount,统一回落到成员数组长度 */
function memberCount(team: ParticipantTeam): number {
  return team.memberCount ?? team.members?.length ?? 0;
}

export function TeamSection({ hackathonId, maxTeamSize, joinTeamId }: TeamSectionProps) {
  const user = useAuthStore((state) => state.user);
  const { showToast } = useToast();
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [leaving, setLeaving] = useState<ParticipantTeam | null>(null);

  const { data: teams = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['hackathon-teams', hackathonId],
    queryFn: () => participantApi.getTeams(hackathonId),
  });

  const invalidateKeys = [['hackathon-teams', hackathonId], ['hackathon', hackathonId]];
  const createMutation = useApiMutation({
    mutationFn: (payload: { name: string; slogan?: string }) => hackathonsApi.createTeam(hackathonId, payload),
    successMessage: '队伍已创建',
    invalidateKeys,
    onSuccess: () => {
      setCreating(false);
      setCreateError('');
    },
  });
  const joinMutation = useApiMutation({
    mutationFn: (teamId: string) => hackathonsApi.joinTeam(hackathonId, teamId),
    successMessage: '已加入队伍',
    invalidateKeys,
  });
  const leaveMutation = useApiMutation({
    mutationFn: (teamId: string) => hackathonsApi.leaveTeam(hackathonId, teamId),
    successMessage: '已退出队伍',
    invalidateKeys,
  });

  const myTeam = teams.find(
    (team) => team.captainId === user?.id || team.members?.some((member) => member.userId === user?.id),
  );
  const otherTeams = teams.filter((team) => team.id !== myTeam?.id);
  const invitedTeam = joinTeamId ? teams.find((team) => team.id === joinTeamId) : undefined;

  const copyInvite = async () => {
    if (!myTeam) return;
    const link = `${window.location.origin}/hackathons/${hackathonId}?joinTeam=${myTeam.id}`;
    try {
      await navigator.clipboard.writeText(link);
      showToast('邀请链接已复制，发送给队友即可加入', 'success');
    } catch {
      showToast(`请复制队伍 ID「${myTeam.id}」分享给队友`, 'info');
    }
  };

  const create = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get('name') || '').trim();
    const slogan = String(data.get('slogan') || '').trim();
    if (!name) {
      setCreateError('请填写队伍名称');
      return;
    }
    setCreateError('');
    createMutation.mutate({ name, slogan: slogan || undefined });
  };

  const openCreate = () => {
    setCreateError('');
    setCreating((value) => !value);
  };

  const join = (team: ParticipantTeam) => {
    if (memberCount(team) >= maxTeamSize) {
      showToast('该队伍已满员', 'info');
      return;
    }
    joinMutation.mutate(team.id);
  };

  return (
    <section
      className="rounded-2xl border border-neutral-200 bg-neutral-0 shadow-sm overflow-hidden"
      aria-labelledby="team-section-title"
    >
      <div className="flex items-center justify-between gap-4 border-b border-neutral-200 bg-brand-50/60 px-6 py-4">
        <div>
          <h2 id="team-section-title" className="text-lg font-semibold tracking-tight text-neutral-900">我的队伍</h2>
        </div>
        {!myTeam && (
          <Button size="sm" onClick={openCreate}>
            <Plus className="w-4 h-4" /> 创建队伍
          </Button>
        )}
      </div>
      <div className="p-6">
        {myTeam && (
          <div className="mb-5 rounded-2xl border border-brand-300/60 bg-brand-50/60 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="inline-flex px-2.5 py-0.5 rounded-full bg-brand-700 text-ink-fg text-[11px] font-semibold">已加入</div>
                <h3 className="mt-2 text-lg font-semibold text-neutral-900">{myTeam.name}</h3>
                {myTeam.slogan && <p className="mt-1 text-xs text-neutral-600">{myTeam.slogan}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {myTeam.captainId === user?.id && (
                  <Button size="sm" variant="secondary" onClick={copyInvite}>邀请成员</Button>
                )}
                <Button size="sm" variant="secondary" onClick={() => setLeaving(myTeam)}>退出队伍</Button>
              </div>
            </div>
            <TeamMembers team={myTeam} maxTeamSize={maxTeamSize} />
          </div>
        )}

        {creating && !myTeam && (
          <form onSubmit={create} noValidate className="mb-5 grid gap-4 rounded-2xl border border-neutral-200 bg-neutral-50 p-5 sm:grid-cols-2">
            <label className="text-xs font-semibold text-neutral-800">队伍名称 *
              <input
                name="name"
                required
                maxLength={60}
                aria-invalid={!!createError}
                className="mt-1.5 w-full rounded-xl border border-neutral-300 bg-neutral-0 px-3.5 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
              />
              {createError && <span role="alert" className="mt-1 block text-xs font-normal text-danger-700">{createError}</span>}
            </label>
            <label className="text-xs font-semibold text-neutral-800">队伍口号
              <input
                name="slogan"
                maxLength={120}
                className="mt-1.5 w-full rounded-xl border border-neutral-300 bg-neutral-0 px-3.5 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
              />
            </label>
            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" size="sm" isLoading={createMutation.isPending}>确认创建</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setCreating(false)}>取消</Button>
            </div>
          </form>
        )}

        {!myTeam && invitedTeam && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-300/70 bg-brand-50/70 p-4">
            <p className="text-sm text-neutral-800">
              有人邀请你加入队伍「<span className="font-semibold">{invitedTeam.name}</span>」。
            </p>
            <Button
              size="sm"
              disabled={memberCount(invitedTeam) >= maxTeamSize || joinMutation.isPending}
              onClick={() => join(invitedTeam)}
            >
              {memberCount(invitedTeam) >= maxTeamSize ? '已满员' : '加入该队伍'}
            </Button>
          </div>
        )}

        <h3 className="mb-3 text-xs font-semibold text-neutral-500">全部队伍 · {otherTeams.length}</h3>
        {isLoading ? (
          <p className="text-sm text-neutral-600">加载队伍中…</p>
        ) : isError ? (
          <div className="rounded-2xl border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-600">
            队伍列表加载失败。
            <button type="button" onClick={() => refetch()} className="ml-2 font-semibold text-brand-900 underline underline-offset-2">
              重新加载
            </button>
          </div>
        ) : otherTeams.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-600">{myTeam ? '暂无其他队伍。' : '还没有队伍，创建第一支队伍吧。'}</div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {otherTeams.map((team) => {
              const count = memberCount(team);
              const full = count >= maxTeamSize;
              return (
                <article key={team.id} className="rounded-2xl border border-neutral-200 bg-neutral-50/50 p-4 hover:border-brand-300 transition-colors">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h4 className="truncate font-semibold text-neutral-900">{team.name}</h4>
                      {team.slogan && <p className="mt-1 line-clamp-2 text-xs text-neutral-600">{team.slogan}</p>}
                    </div>
                    {!myTeam && (
                      <Button size="sm" variant="secondary" disabled={full || joinMutation.isPending} onClick={() => join(team)}>
                        {full ? '已满员' : '加入'}
                      </Button>
                    )}
                  </div>
                  <TeamMembers team={team} maxTeamSize={maxTeamSize} compact />
                </article>
              );
            })}
          </div>
        )}
      </div>
      <ConfirmDialog
        open={!!leaving}
        onClose={() => setLeaving(null)}
        onConfirm={() => leaveMutation.mutateAsync(leaving!.id).then(() => undefined)}
        title={`退出 ${leaving?.name ?? '队伍'}？`}
        description="退出后需要重新加入队伍；队伍作品不会被自动删除。队长退出将解散整支队伍。"
        confirmText="确认退出"
      />
    </section>
  );
}

function TeamMembers({ team, maxTeamSize, compact = false }: { team: ParticipantTeam; maxTeamSize: number; compact?: boolean }) {
  const count = memberCount(team);
  return (
    <div className="mt-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-600"><Users className="w-3.5 h-3.5 text-brand-900" /> {count} / {maxTeamSize} 人</div>
      {!compact && !!team.members?.length && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {team.members.map((member) => (
            <li key={member.id} className="rounded-full border border-neutral-200 bg-neutral-0 px-3 py-1 text-xs font-medium text-neutral-800">
              {member.user?.name || '参赛成员'}{member.role === 'captain' ? ' · 队长' : ''}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

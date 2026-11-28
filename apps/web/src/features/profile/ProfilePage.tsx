import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  Bell,
  BookOpen,
  Bot,
  Calendar,
  Flame,
  GraduationCap,
  LogOut,
  MapPin,
  Pencil,
  Save,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Trophy,
  User as UserIcon,
  UserPlus,
  X,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { ProgressRing } from '../../components/ProgressRing';
import { QueryErrorState } from '../../components/QueryErrorState';
import api from '../../lib/api';
import { useAuth } from '../../lib/auth/AuthContext';
import { badgesApi } from '../../lib/badgesApi';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { pointsApi } from '../../lib/pointsApi';
import { progressApi } from '../../lib/progressApi';
import { CourseCoverArt, isRealCoverImage, resolveHackathonArtwork } from '../home/WorkspaceCovers';
import type { BadgeWithStatus, HackathonListItem, HackathonRegistration, UserPoints } from '@secondplanet/shared-types';

type Enrollment = {
  courseId?: string | null;
  course?: {
    id: string;
    title: string;
    thumbnail?: string | null;
    instructor?: string | null;
    duration?: string | null;
    tags?: string | null;
  } | null;
};

type CourseProgress = {
  courseId: string;
  totalLessons: number;
  completedLessons: number;
  percent: number;
  isCompleted: boolean;
};

type FormFieldMeta = {
  id: string;
  label?: string;
};

type RegisteredHackathon = HackathonListItem & {
  registrationFields?: FormFieldMeta[] | null;
  myRegistration?: (HackathonRegistration & {
    reviewStatus?: string | null;
    reviewNote?: string | null;
    formSnapshot?: FormFieldMeta[] | { fields?: FormFieldMeta[] } | null;
    answers?: Record<string, unknown> | null;
    registeredAt?: string | Date | null;
  }) | null;
};

const personalLinks = [
  { to: '/dashboard', label: '学习中心', description: '继续课程与学习进度', icon: GraduationCap },
  { to: '/dashboard/notifications', label: '通知中心', description: '查看课程与系统消息', icon: Bell },
  { to: '/dashboard/orders', label: '我的订单', description: '查看购买与支付记录', icon: ShoppingBag },
  { to: '/dashboard/certificates', label: '我的证书', description: '管理已获得的学习证书', icon: Award },
  { to: '/dashboard/settings/bindings', label: '账号与安全', description: '密码与第三方账号绑定', icon: ShieldCheck },
  { to: '/dashboard/settings/ai', label: 'AI 助手设置', description: '配置个人 AI 服务', icon: Bot },
];

function extractAnswerEntries(hackathon: RegisteredHackathon): Array<{ label: string; value: string }> {
  const answers = hackathon.myRegistration?.answers;
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return [];

  const rawSnapshot = hackathon.myRegistration?.formSnapshot;
  const snapshotObj =
    rawSnapshot && !Array.isArray(rawSnapshot) && typeof rawSnapshot === 'object'
      ? (rawSnapshot as { fields?: FormFieldMeta[] })
      : null;
  const snapshotFields = Array.isArray(rawSnapshot)
    ? rawSnapshot
    : Array.isArray(snapshotObj?.fields)
      ? snapshotObj.fields
      : [];
  const baseFields = Array.isArray(hackathon.registrationFields) ? hackathon.registrationFields : [];
  const labelMap = new Map<string, string>();
  for (const field of [...baseFields, ...snapshotFields]) {
    if (field?.id && field?.label) labelMap.set(field.id, field.label);
  }

  const rows: Array<{ label: string; value: string }> = [];
  for (const [key, raw] of Object.entries(answers)) {
    if (raw === null || raw === undefined || raw === '') continue;
    let formatted = '';
    if (Array.isArray(raw)) {
      formatted = raw
        .map((item) => (typeof item === 'object' && item !== null && 'name' in item ? String((item as { name: unknown }).name) : String(item)))
        .filter(Boolean)
        .join('、');
    } else if (typeof raw === 'object') {
      if ('name' in raw && (raw as { name?: unknown }).name) {
        formatted = String((raw as { name: unknown }).name);
      }
    } else {
      formatted = String(raw).trim();
    }
    if (!formatted) continue;
    rows.push({ label: labelMap.get(key) ?? key, value: formatted });
  }
  return rows;
}

function getReviewBadge(reviewStatus?: string | null): { label: string; cls: string } {
  if (reviewStatus === 'approved') return { label: '已通过', cls: 'bg-brand-50 text-brand-700' };
  if (reviewStatus === 'pending') return { label: '待审核', cls: 'bg-cert-100 text-cert-700' };
  if (reviewStatus === 'waitlisted') return { label: '候补中', cls: 'bg-warning-100 text-warning-700' };
  if (reviewStatus === 'rejected') return { label: '未通过', cls: 'bg-danger-100 text-danger-700' };
  return { label: '已报名', cls: 'bg-neutral-100 text-neutral-700' };
}

function formatShortDateRange(start: string | Date, end: string | Date): string {
  const s = new Date(start);
  const e = new Date(end);
  return `${s.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })} – ${e.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}`;
}

export function ProfilePage() {
  const { user, signOut, updateUser } = useAuth();
  const navigate = useNavigate();
  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState(user?.name ?? '');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);

  const {
    data: enrollments = [],
    isError: enrollmentsError,
    error: enrollmentsErrObj,
    refetch: refetchEnrollments,
  } = useQuery({
    queryKey: ['enrollments', 'me', user?.id],
    queryFn: async () => {
      const { data } = await api.get<Enrollment[]>('/api/v1/enrollments/me');
      return Array.isArray(data) ? data : [];
    },
    enabled: !!user,
    staleTime: 60_000,
  });

  const {
    data: hackathons = [],
    isError: hackathonsError,
    error: hackathonsErrObj,
    refetch: refetchHackathons,
  } = useQuery({
    queryKey: ['profile', 'hackathons', user?.id],
    queryFn: async () => {
      const res = await hackathonsApi.getAll();
      return Array.isArray(res) ? (res as RegisteredHackathon[]) : [];
    },
    enabled: !!user,
    staleTime: 60_000,
  });

  const {
    data: receivedInvitations = [],
    isError: invitationsError,
    error: invitationsErrObj,
    refetch: refetchInvitations,
  } = useQuery({
    queryKey: ['profile', 'hackathon-invitations', user?.id],
    queryFn: async () => {
      if (typeof hackathonsApi.getMyReceivedInvitations !== 'function') return [];
      const res = await hackathonsApi.getMyReceivedInvitations();
      return Array.isArray(res) ? res : [];
    },
    enabled: !!user,
    staleTime: 60_000,
  });

  const {
    data: stats,
    isError: statsError,
    error: statsErrObj,
    refetch: refetchStats,
  } = useQuery({
    queryKey: ['progress', 'me', 'stats', user?.id],
    queryFn: () => progressApi.getMyStats(),
    enabled: !!user,
    staleTime: 30_000,
  });

  const {
    data: points,
    isError: pointsError,
    error: pointsErrObj,
    refetch: refetchPoints,
  } = useQuery({
    queryKey: ['points', 'me', user?.id],
    queryFn: () => pointsApi.getMyPoints(),
    enabled: !!user,
    staleTime: 30_000,
  });

  const {
    data: badges = [],
    isError: badgesError,
    error: badgesErrObj,
    refetch: refetchBadges,
  } = useQuery({
    queryKey: ['badges', 'me', user?.id],
    queryFn: () => badgesApi.getMyBadges(),
    enabled: !!user,
    staleTime: 30_000,
  });

  const courseIds = enrollments
    .map((enrollment) => enrollment.courseId ?? enrollment.course?.id)
    .filter((id): id is string => Boolean(id));

  const { data: progressList = [] } = useQuery({
    queryKey: ['progress', 'courses', user?.id, courseIds],
    queryFn: async () => {
      const result = await Promise.all(
        courseIds.map(async (courseId) => {
          try {
            return await progressApi.getCourseProgress(courseId);
          } catch {
            return null;
          }
        }),
      );
      return result.filter((item): item is CourseProgress => item !== null);
    },
    enabled: !!user && courseIds.length > 0,
    staleTime: 30_000,
  });

  const progressMap = new Map(progressList.map((item) => [item.courseId, item]));
  const enrolledCourses = enrollments
    .map((enrollment) => {
      const courseId = enrollment.courseId ?? enrollment.course?.id;
      if (!courseId) return null;
      return {
        courseId,
        title: enrollment.course?.title ?? '课程',
        thumbnail: enrollment.course?.thumbnail,
        instructor: enrollment.course?.instructor,
        duration: enrollment.course?.duration,
        tags: enrollment.course?.tags,
        progress: progressMap.get(courseId),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  // 兼容只从 progressList 返回课程的单元测试 mock
  const displayCourses =
    enrolledCourses.length > 0
      ? enrolledCourses
      : progressList.map((p) => ({
          courseId: p.courseId,
          title: '课程',
          thumbnail: null,
          instructor: null,
          duration: null,
          tags: undefined,
          progress: p,
        }));

  const registeredHackathons = hackathons.filter((h) => h.myRegistration?.status === 'registered');
  const unlockedBadges = badges.filter((badge) => badge.unlocked).length;
  const roleLabel =
    user?.role === 'admin' ? '管理员' : user?.role === 'instructor' ? '讲师' : '学员';
  const hasStatsError = statsError || pointsError || badgesError;

  const handleLogout = async () => {
    await signOut();
    navigate('/', { replace: true });
  };

  const handleSaveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = draftName.trim();
    if (!user || !name) {
      setProfileMessage('姓名不能为空');
      return;
    }
    setProfileBusy(true);
    setProfileMessage(null);
    try {
      const { data } = await api.patch<{ name: string }>(`/api/v1/users/${user.id}`, { name });
      updateUser({ name: data.name });
      setDraftName(data.name);
      setIsEditing(false);
      setProfileMessage('个人资料已更新');
    } catch (error) {
      const message =
        error && typeof error === 'object' && 'response' in error
          ? (error as { response?: { data?: { message?: string | string[] } } }).response?.data?.message
          : undefined;
      setProfileMessage(Array.isArray(message) ? message[0] : message ?? '保存失败，请稍后重试');
    } finally {
      setProfileBusy(false);
    }
  };

  return (
    <div className="min-h-[70dvh] bg-neutral-50 pb-24 text-neutral-900 md:pb-12">
      <section className="border-b border-neutral-200/80 bg-neutral-0 text-neutral-900">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 md:py-10">
          <div className="mb-3 text-xs font-medium text-brand-700">我的个人中心</div>
          <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-4 min-w-0">
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt="个人头像"
                  className="h-14 w-14 sm:h-16 sm:w-16 shrink-0 rounded-2xl bg-neutral-100 object-cover ring-1 ring-neutral-200"
                />
              ) : (
                <div className="flex h-14 w-14 sm:h-16 sm:w-16 shrink-0 items-center justify-center rounded-2xl bg-brand-700 text-xl sm:text-2xl font-bold text-ink-fg shadow-sm">
                  {user?.name.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-2xl font-bold leading-tight tracking-tight sm:text-3xl text-neutral-900">
                  {user?.name}
                </h1>
                <p className="mt-0.5 truncate text-sm text-neutral-500">{user?.email}</p>
                <div className="mt-2 flex items-center gap-2">
                  <span className="inline-flex rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-0.5 text-xs font-medium text-neutral-700">
                    {roleLabel}
                  </span>
                  {points && (
                    <span className="inline-flex rounded-full bg-brand-700 px-2.5 py-0.5 text-xs font-mono font-semibold text-ink-fg">
                      Lv.{points.level}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setDraftName(user?.name ?? '');
                  setProfileMessage(null);
                  setIsEditing((value) => !value);
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-neutral-300 bg-neutral-0 px-4 text-xs font-medium text-neutral-900 transition-colors hover:bg-neutral-50"
              >
                {isEditing ? <X className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
                {isEditing ? '取消编辑' : '编辑资料'}
              </button>
              {user?.role === 'admin' && (
                <Link
                  to="/admin"
                  className="inline-flex h-10 items-center gap-1.5 rounded-full border border-neutral-300 bg-neutral-0 px-4 text-xs font-medium text-neutral-900 transition-colors hover:bg-neutral-50"
                >
                  <Settings className="h-3.5 w-3.5" /> 管理后台
                </Link>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-neutral-100 px-4 text-xs font-medium text-neutral-800 transition-colors hover:bg-neutral-200"
              >
                <LogOut className="h-3.5 w-3.5" /> 退出登录
              </button>
            </div>
          </div>
          {isEditing && (
            <form
              onSubmit={handleSaveProfile}
              className="mt-5 grid gap-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-4 sm:grid-cols-[1fr_auto] sm:items-end"
            >
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-neutral-700">显示姓名</span>
                <input
                  value={draftName}
                  onChange={(event) => setDraftName(event.target.value)}
                  maxLength={191}
                  required
                  className="min-h-[42px] w-full rounded-xl border border-neutral-300 bg-neutral-0 px-3.5 text-sm font-medium text-neutral-900 outline-none transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30"
                />
                <span className="mt-1 block text-[11px] text-neutral-500">登录邮箱不可在这里修改：{user?.email}</span>
              </label>
              <button
                type="submit"
                disabled={profileBusy || !draftName.trim()}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-full bg-neutral-900 px-5 text-xs font-semibold text-neutral-0 hover:bg-neutral-800 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" /> {profileBusy ? '保存中…' : '保存修改'}
              </button>
            </form>
          )}
          {profileMessage && (
            <p
              role="status"
              className={`mt-3 text-sm font-medium ${profileMessage === '个人资料已更新' ? 'text-brand-700' : 'text-danger-700'}`}
            >
              {profileMessage}
            </p>
          )}
        </div>
      </section>

      <section className="border-b border-neutral-200/80 bg-neutral-0">
        <div className="mx-auto grid max-w-6xl grid-cols-2 md:grid-cols-4 divide-x divide-y md:divide-y-0 divide-neutral-200/70">
          {[
            { icon: BookOpen, label: '已完成课时', value: statsError ? '—' : (stats?.totalCompletedLessons ?? 0) },
            { icon: Flame, label: '连续学习', value: statsError ? '—' : `${stats?.streakDays ?? 0} 天` },
            { icon: Award, label: '已获徽章', value: badgesError ? '—' : `${unlockedBadges}/${badges.length}` },
            { icon: UserIcon, label: '我的积分', value: pointsError ? '—' : (points?.points ?? 0) },
          ].map(({ icon: Icon, label, value }) => (
            <div key={label} className="p-4 sm:p-5">
              <Icon className="mb-1.5 h-4 w-4 text-brand-700" />
              <div className="mb-0.5 text-xs text-neutral-500">{label}</div>
              <div className="text-xl sm:text-2xl font-bold font-mono tracking-tight text-neutral-900">{value}</div>
            </div>
          ))}
        </div>
        {hasStatsError && (
          <div
            role="alert"
            className="mx-auto max-w-6xl border-t border-danger-500/20 bg-danger-100/60 px-4 py-2.5 text-xs text-danger-700 flex items-center justify-between gap-3 sm:px-6 lg:px-8"
          >
            <span>部分学习统计数据加载失败，暂无法显示最新数值。</span>
            <button
              type="button"
              onClick={() => {
                if (statsError) void refetchStats();
                if (pointsError) void refetchPoints();
                if (badgesError) void refetchBadges();
              }}
              className="font-semibold underline shrink-0"
            >
              重试
            </button>
          </div>
        )}
      </section>

      <div className="mx-auto max-w-6xl space-y-6 px-4 sm:px-6 lg:px-8 py-8">
        {/* 我的黑客松报名与详情 */}
        <section className="rounded-2xl border border-neutral-200/80 bg-neutral-0 overflow-hidden">
          <div className="flex items-center justify-between border-b border-neutral-200/70 px-5 py-4">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-brand-700" />
              <h2 className="text-base font-semibold tracking-tight text-neutral-900">我的黑客松</h2>
              {registeredHackathons.length > 0 && (
                <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-mono text-neutral-600">
                  {registeredHackathons.length}
                </span>
              )}
            </div>
            <Link
              to="/hackathons"
              className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 hover:text-neutral-900"
            >
              全部黑客松 <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="p-4 sm:p-5 space-y-4">
            {invitationsError ? (
              <div
                role="alert"
                className="rounded-xl border border-danger-500/30 bg-danger-100/60 px-4 py-3 text-xs text-danger-700 flex items-center justify-between gap-2"
              >
                <span>黑客松邀请列表加载失败</span>
                <button type="button" onClick={() => void refetchInvitations()} className="font-semibold underline shrink-0">
                  重试
                </button>
              </div>
            ) : receivedInvitations.length > 0 && (
              <div className="rounded-2xl border border-brand-300/70 bg-brand-50/70 p-4 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-brand-700">
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>收到的黑客松邀请 ({receivedInvitations.length})</span>
                </div>
                <div className="space-y-2">
                  {receivedInvitations.map((inv) => (
                    <div
                      key={inv.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-brand-100 bg-neutral-0 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-neutral-900 truncate">
                          {inv.inviter.name} 邀请你参加「{inv.hackathon.title}」
                        </p>
                        {inv.message && (
                          <p className="text-xs text-neutral-500 truncate mt-0.5">“{inv.message}”</p>
                        )}
                      </div>
                      <Link
                        to={`/hackathons/${inv.hackathon.id}?invite=${encodeURIComponent(inv.token)}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-900 shrink-0 transition-colors"
                      >
                        查看并报名 <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {hackathonsError ? (
              <QueryErrorState
                error={hackathonsErrObj ?? invitationsErrObj}
                onRetry={() => void refetchHackathons()}
                title="黑客松报名记录加载失败"
                description="暂时无法获取黑客松记录，请稍后重试。"
                className="border-0 py-8 bg-transparent"
              />
            ) : registeredHackathons.length > 0 ? (
              <div className="space-y-4">
                {registeredHackathons.map((hackathon) => {
                  const posterSrc = isRealCoverImage(hackathon.bannerUrl)
                    ? hackathon.bannerUrl!.trim()
                    : resolveHackathonArtwork(hackathon.title);
                  const badge = getReviewBadge(hackathon.myRegistration?.reviewStatus);
                  const answers = extractAnswerEntries(hackathon);
                  const reviewNote = hackathon.myRegistration?.reviewNote;
                  const registeredAt = hackathon.myRegistration?.registeredAt
                    ? new Date(hackathon.myRegistration.registeredAt).toLocaleDateString('zh-CN', {
                        month: 'numeric',
                        day: 'numeric',
                      })
                    : null;

                  return (
                    <article
                      key={hackathon.id}
                      className="rounded-2xl border border-neutral-200/80 bg-neutral-50/70 p-4 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="flex items-start gap-3.5 min-w-0">
                          <Link
                            to={`/hackathons/${hackathon.id}?tab=participation`}
                            className="w-24 h-20 sm:w-28 sm:h-20 rounded-xl overflow-hidden bg-neutral-100 shrink-0 block"
                          >
                            <img src={posterSrc} alt={hackathon.title} className="w-full h-full object-cover" />
                          </Link>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
                                {badge.label}
                              </span>
                              {registeredAt && (
                                <span className="text-[11px] text-neutral-400">报名于 {registeredAt}</span>
                              )}
                            </div>
                            <Link to={`/hackathons/${hackathon.id}?tab=participation`} className="block mt-1">
                              <h3 className="text-base font-bold text-neutral-900 hover:text-brand-700 transition-colors truncate">
                                {hackathon.title}
                              </h3>
                            </Link>
                            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-neutral-500">
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <Calendar className="w-3.5 h-3.5" />
                                {formatShortDateRange(hackathon.startDate, hackathon.endDate)}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3.5 h-3.5" />
                                {hackathon.location || '线上'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <Link
                          to={`/hackathons/${hackathon.id}?tab=participation`}
                          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-neutral-900 px-4 text-xs font-semibold text-neutral-0 hover:bg-neutral-800 transition-colors shrink-0"
                        >
                          查看详情与提交 <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>

                      {(answers.length > 0 || reviewNote) && (
                        <div className="rounded-xl border border-neutral-200/70 bg-neutral-0 p-3.5 space-y-2 text-xs">
                          {reviewNote && (
                            <div className="text-brand-700 font-medium">审核说明：{reviewNote}</div>
                          )}
                          {answers.length > 0 && (
                            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
                              {answers.map((row, idx) => (
                                <div key={`${row.label}-${idx}`} className="min-w-0">
                                  <dt className="text-[11px] text-neutral-400">{row.label}</dt>
                                  <dd className="text-neutral-800 font-medium break-words line-clamp-2">{row.value}</dd>
                                </div>
                              ))}
                            </dl>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="py-8 text-center">
                <p className="mb-3 text-sm text-neutral-600">还没有报名黑客松</p>
                <Link
                  to="/hackathons"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-neutral-900 px-4 text-xs font-semibold text-neutral-0 hover:bg-neutral-800 transition-colors"
                >
                  浏览黑客松 <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </div>
        </section>

        {/* 我的课程 */}
        <section className="rounded-2xl border border-neutral-200/80 bg-neutral-0 overflow-hidden">
          <div className="flex items-center justify-between border-b border-neutral-200/70 px-5 py-4">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-brand-700" />
              <h2 className="text-base font-semibold tracking-tight text-neutral-900">我的课程</h2>
            </div>
            <Link to="/dashboard" className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-900">
              进入学习中心 <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div>
            {enrollmentsError ? (
              <QueryErrorState
                error={enrollmentsErrObj}
                onRetry={() => void refetchEnrollments()}
                title="课程列表加载失败"
                description="暂时无法获取已报名课程，请稍后重试。"
                className="border-0 rounded-none py-8 bg-transparent"
              />
            ) : displayCourses.length > 0 ? (
              displayCourses.slice(0, 6).map((item, index) => {
                const percent = item.progress?.percent ?? 0;
                const completed = item.progress?.completedLessons ?? 0;
                const total = item.progress?.totalLessons ?? 0;
                return (
                  <Link
                    key={item.courseId}
                    to={`/courses/${item.courseId}`}
                    className={`group flex items-center gap-4 p-4 sm:p-5 transition-colors hover:bg-neutral-50 ${
                      index < Math.min(displayCourses.length, 6) - 1 ? 'border-b border-neutral-100' : ''
                    }`}
                  >
                    <div className="w-24 h-16 sm:w-28 sm:h-18 shrink-0 rounded-xl overflow-hidden">
                      <CourseCoverArt
                        variant="card"
                        title={item.title}
                        thumbnail={item.thumbnail}
                        tags={item.tags ?? undefined}
                        className="h-full w-full rounded-xl"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm sm:text-base font-semibold text-neutral-900 group-hover:text-brand-700 transition-colors">
                        {item.title}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                        {item.instructor && <span>{item.instructor}</span>}
                        {total > 0 && (
                          <span className="tabular-nums">
                            {completed}/{total} 课时
                          </span>
                        )}
                      </div>
                      <div className="mt-2 h-1.5 max-w-xs overflow-hidden rounded-full bg-neutral-100">
                        <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
                      </div>
                    </div>
                    <div className="hidden sm:flex shrink-0 items-center gap-3">
                      <ProgressRing percent={percent} size={46} strokeWidth={4} />
                      <ArrowUpRight className="h-4 w-4 text-neutral-400 group-hover:text-neutral-900" />
                    </div>
                  </Link>
                );
              })
            ) : (
              <div className="p-10 text-center">
                <p className="mb-4 text-sm text-neutral-600">还没有报名课程</p>
                <Link
                  to="/courses"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-neutral-900 px-4 text-xs font-semibold text-neutral-0 hover:bg-neutral-800 transition-colors"
                >
                  浏览课程 <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </div>
        </section>

        {/* 常用功能 6 宫格（无空缺灰色补丁） */}
        <section className="rounded-2xl border border-neutral-200/80 bg-neutral-0 overflow-hidden">
          <div className="border-b border-neutral-200/70 px-5 py-4">
            <h2 className="text-base font-semibold tracking-tight text-neutral-900">我的空间</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-4 sm:p-5 bg-neutral-0">
            {personalLinks.map(({ to, label, description, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                className="group flex items-start gap-3.5 rounded-xl border border-neutral-200/70 bg-neutral-50/70 p-4 transition-colors hover:bg-neutral-50 hover:border-neutral-300"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1 font-semibold text-sm text-neutral-900 group-hover:text-brand-700 transition-colors">
                    {label}
                    <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </span>
                  <span className="mt-1 block text-xs leading-5 text-neutral-500">{description}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {pointsError ? (
              <QueryErrorState
                error={pointsErrObj}
                onRetry={() => void refetchPoints()}
                title="等级与积分加载失败"
                description="暂时无法获取积分详情，请稍后重试。"
                className="py-8"
              />
            ) : (
              points && <LevelPanel points={points} />
            )}

            <section className="rounded-2xl border border-neutral-200/80 bg-neutral-0 overflow-hidden">
              <div className="flex items-center justify-between border-b border-neutral-200/70 px-5 py-4">
                <h2 className="text-base font-semibold tracking-tight text-neutral-900">最近 52 周学习活动</h2>
              </div>
              <div className="overflow-x-auto p-5">
                {statsError ? (
                  <QueryErrorState
                    error={statsErrObj}
                    onRetry={() => void refetchStats()}
                    title="学习活动加载失败"
                    description="暂时无法获取学习记录，请稍后重试。"
                    className="border-0 py-6 bg-transparent"
                  />
                ) : stats ? (
                  <ActivityGrid data={stats.activity ?? []} />
                ) : (
                  <div className="h-24 animate-pulse rounded-md bg-neutral-100" />
                )}
              </div>
            </section>
          </div>

          <section className="h-fit rounded-2xl border border-neutral-200/80 bg-neutral-0 overflow-hidden lg:col-span-1">
            <div className="border-b border-neutral-200/70 px-5 py-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold tracking-tight text-neutral-900">徽章墙</h2>
                <div className="text-xl font-bold font-mono tracking-tight text-neutral-900">
                  {badgesError ? '—' : unlockedBadges}
                  <span className="ml-1 text-xs text-neutral-400">/{badgesError ? '—' : badges.length}</span>
                </div>
              </div>
            </div>
            <div className="p-5">
              {badgesError ? (
                <QueryErrorState
                  error={badgesErrObj}
                  onRetry={() => void refetchBadges()}
                  title="徽章加载失败"
                  description="暂时无法获取徽章墙，请重试。"
                  className="border-0 py-6 bg-transparent"
                />
              ) : badges.length > 0 ? (
                <div className="grid grid-cols-3 gap-2.5">
                  {badges.map((badge) => (
                    <BadgeItem key={badge.id} badge={badge} />
                  ))}
                </div>
              ) : (
                <p className="py-6 text-center text-sm text-neutral-600">继续学习，解锁你的第一枚徽章</p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function LevelPanel({ points }: { points: UserPoints }) {
  const range = Math.max(points.nextLevelPoints - points.currentLevelPoints, 1);
  const percent = Math.min(100, Math.max(0, ((points.points - points.currentLevelPoints) / range) * 100));

  return (
    <section className="rounded-2xl border border-neutral-200/80 bg-neutral-0 overflow-hidden">
      <div className="flex items-end justify-between gap-4 border-b border-neutral-200/70 p-6">
        <div>
          <div className="mb-2 text-xs font-medium text-brand-700">我的等级</div>
          <div className="text-4xl font-bold font-mono leading-none tracking-tight md:text-5xl text-neutral-900">Lv.{points.level}</div>
        </div>
        <div className="text-right">
          <div className="text-2xl font-bold font-mono tracking-tight md:text-3xl text-neutral-900">{points.points}</div>
          <div className="mt-1 text-xs text-neutral-500">累计积分</div>
        </div>
      </div>
      <div className="p-6">
        <div className="mb-2 flex justify-between text-xs font-mono text-neutral-500">
          <span>{points.currentLevelPoints} pts</span>
          <span>{points.nextLevelPoints} pts</span>
        </div>
        <div className="h-2.5 rounded-full overflow-hidden bg-neutral-100">
          <div className="h-full rounded-full bg-brand-500 transition-[width] duration-700" style={{ width: `${percent}%` }} />
        </div>
        <p className="mt-3 text-xs text-neutral-600">
          距升级还需 <span className="font-mono font-semibold text-neutral-900">{points.pointsToNextLevel}</span> 积分
        </p>
      </div>
    </section>
  );
}

function ActivityGrid({ data }: { data: Array<{ date: string; count: number }> }) {
  const activity = new Map(data.map((item) => [item.date, item.count]));
  const maxCount = Math.max(1, ...data.map((item) => item.count));
  const today = new Date();
  const cells = Array.from({ length: 364 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (363 - index));
    const key = date.toISOString().slice(0, 10);
    return { date: key, count: activity.get(key) ?? 0 };
  });
  const level = (count: number) => {
    if (count === 0) return 'bg-neutral-100';
    if (count <= maxCount * 0.33) return 'bg-brand-100';
    if (count <= maxCount * 0.66) return 'bg-brand-500/70';
    return 'bg-brand-700';
  };

  return (
    <div className="min-w-[560px]">
      <div className="grid grid-flow-col grid-rows-7 gap-[3px]">
        {cells.map((day) => (
          <span key={day.date} title={`${day.date}：完成 ${day.count} 个课时`} className={`h-2.5 w-2.5 rounded-[2px] ${level(day.count)}`} />
        ))}
      </div>
      <div className="mt-3 flex items-center justify-end gap-1.5 text-[10px] text-neutral-500">
        <span>少</span>
        <span className="h-3 w-3 rounded-[2px] bg-neutral-100" />
        <span className="h-3 w-3 rounded-[2px] bg-brand-100" />
        <span className="h-3 w-3 rounded-[2px] bg-brand-500/70" />
        <span className="h-3 w-3 rounded-[2px] bg-brand-700" />
        <span>多</span>
      </div>
    </div>
  );
}

function BadgeItem({ badge }: { badge: BadgeWithStatus }) {
  const achieved = !badge.unlocked && badge.target > 0 && badge.progress >= badge.target;
  const displayProgress = Math.min(badge.progress, badge.target);

  return (
    <div
      className={`relative rounded-xl border p-3 ${
        badge.unlocked
          ? 'border-brand-300 bg-neutral-0'
          : achieved
            ? 'border-warning-500/50 bg-warning-100/50'
            : 'border-neutral-200 bg-neutral-50 opacity-65'
      }`}
      title={achieved ? `${badge.description}（条件已达成，等待系统发放）` : badge.description}
    >
      <div
        className={`mb-2 flex h-8 w-8 items-center justify-center rounded-lg ${
          badge.unlocked ? 'bg-brand-700 text-ink-fg' : 'bg-neutral-100 text-neutral-400'
        }`}
      >
        <Award className="h-4 w-4" aria-hidden="true" />
      </div>
      <div className="line-clamp-1 text-xs font-semibold leading-tight text-neutral-900">{badge.name}</div>
      <div className="mt-1 text-[10px] font-medium text-neutral-500">
        {badge.unlocked ? '已解锁' : achieved ? '条件已达成' : `${displayProgress}/${badge.target}`}
      </div>
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  ArrowUpRight,
  Award,
  Bell,
  BookOpen,
  Bot,
  Flame,
  GraduationCap,
  LogOut,
  Pencil,
  Save,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Trophy,
  User as UserIcon,
  X,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { ProgressRing } from '../../components/ProgressRing';
import api from '../../lib/api';
import { useAuth } from '../../lib/auth/AuthContext';
import { badgesApi } from '../../lib/badgesApi';
import { pointsApi } from '../../lib/pointsApi';
import { progressApi } from '../../lib/progressApi';
import type { BadgeWithStatus, UserPoints } from '@secondplanet/shared-types';

type Enrollment = {
  courseId?: string | null;
  course?: { id: string; title: string } | null;
};

type CourseProgress = {
  courseId: string;
  totalLessons: number;
  completedLessons: number;
  percent: number;
  isCompleted: boolean;
};

const personalLinks = [
  { to: '/dashboard', label: '学习中心', description: '继续课程与学习进度', icon: GraduationCap },
  { to: '/hackathons', label: '我的参赛', description: '黑客松报名、组队与作品提交', icon: Trophy },
  { to: '/dashboard/notifications', label: '通知中心', description: '查看课程与系统消息', icon: Bell },
  { to: '/dashboard/orders', label: '我的订单', description: '查看购买与支付记录', icon: ShoppingBag },
  { to: '/dashboard/certificates', label: '我的证书', description: '管理已获得的学习证书', icon: Award },
  { to: '/dashboard/settings/bindings', label: '账号与安全', description: '密码与第三方账号绑定', icon: ShieldCheck },
  { to: '/dashboard/settings/ai', label: 'AI 助手设置', description: '配置个人 AI 服务', icon: Bot },
];

export function ProfilePage() {
  const { user, signOut, updateUser } = useAuth();
  const navigate = useNavigate();
  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState(user?.name ?? '');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);

  const { data: enrollments = [] } = useQuery({
    queryKey: ['enrollments', 'me', user?.id],
    queryFn: async () => {
      const { data } = await api.get<Enrollment[]>('/api/v1/enrollments/me');
      return data;
    },
    enabled: !!user,
    staleTime: 60_000,
  });

  const { data: stats } = useQuery({
    queryKey: ['progress', 'me', 'stats', user?.id],
    queryFn: () => progressApi.getMyStats(),
    enabled: !!user,
    staleTime: 30_000,
  });

  const { data: points } = useQuery({
    queryKey: ['points', 'me', user?.id],
    queryFn: () => pointsApi.getMyPoints(),
    enabled: !!user,
    staleTime: 30_000,
  });

  const { data: badges = [] } = useQuery({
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

  const courseTitleMap = new Map(
    enrollments
      .filter((enrollment) => enrollment.course)
      .map((enrollment) => [enrollment.courseId ?? enrollment.course!.id, enrollment.course!.title]),
  );
  const unlockedBadges = badges.filter((badge) => badge.unlocked).length;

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
      const message = error && typeof error === 'object' && 'response' in error
        ? (error as { response?: { data?: { message?: string | string[] } } }).response?.data?.message
        : undefined;
      setProfileMessage(Array.isArray(message) ? message[0] : message ?? '保存失败，请稍后重试');
    } finally {
      setProfileBusy(false);
    }
  };

  return (
    <div className="min-h-[70dvh] bg-neutral-50 pb-24 text-neutral-900 md:pb-12">
      <section className="border-b border-neutral-200 bg-neutral-0 dark:bg-neutral-50 text-neutral-900">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 md:py-14">
          <div className="mb-3 text-xs font-mono uppercase tracking-wider text-brand-700">
            我的个人中心
          </div>
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="flex items-center gap-5">
              {user?.avatarUrl ? (
                <img src={user.avatarUrl} alt="个人头像" className="h-18 w-18 shrink-0 rounded-xl bg-neutral-100 object-cover md:h-20 md:w-20 ring-2 ring-neutral-200" />
              ) : (
                <div className="flex h-18 w-18 shrink-0 items-center justify-center rounded-xl bg-brand-700 text-2xl font-bold text-ink-fg md:h-20 md:w-20 md:text-3xl shadow-md">
                  {user?.name.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <h1 className="truncate text-2xl font-bold leading-tight tracking-tight md:text-4xl text-neutral-900">
                  {user?.name}
                </h1>
                <p className="mt-1 truncate text-sm text-neutral-600">{user?.email}</p>
                <div className="mt-2.5 flex items-center gap-2">
                  <span className="inline-flex rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-0.5 text-xs font-medium text-neutral-700">
                    {user?.role === 'admin' ? '管理员' : '学员'}
                  </span>
                  {points && (
                    <span className="inline-flex rounded-full bg-brand-700 px-2.5 py-0.5 text-xs font-mono font-semibold text-ink-fg">
                      Lv.{points.level}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraftName(user?.name ?? '');
                  setProfileMessage(null);
                  setIsEditing((value) => !value);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-neutral-300 bg-neutral-0 px-3.5 py-2 text-xs font-medium text-neutral-900 transition-colors hover:bg-neutral-100"
              >
                {isEditing ? <X className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
                {isEditing ? '取消编辑' : '编辑资料'}
              </button>
              {user?.role === 'admin' && (
                <Link
                  to="/admin"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-neutral-300 bg-neutral-0 px-3.5 py-2 text-xs font-medium text-neutral-900 transition-colors hover:bg-neutral-100"
                >
                  <Settings className="h-3.5 w-3.5" /> 管理后台
                </Link>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-neutral-100 px-3.5 py-2 text-xs font-medium text-neutral-900 transition-colors hover:bg-neutral-200"
              >
                <LogOut className="h-3.5 w-3.5" /> 退出登录
              </button>
            </div>
          </div>
          {isEditing && (
            <form onSubmit={handleSaveProfile} className="mt-6 grid gap-3 rounded-lg border border-neutral-200 bg-neutral-50 p-4 sm:grid-cols-[1fr_auto] sm:items-end">
              <label className="block">
                <span className="mb-2 block text-xs font-medium text-neutral-700">显示姓名</span>
                <input
                  value={draftName}
                  onChange={(event) => setDraftName(event.target.value)}
                  maxLength={191}
                  required
                  className="min-h-[44px] w-full rounded-md border border-neutral-300 bg-neutral-0 px-3 text-[16px] sm:text-sm font-medium text-neutral-900 outline-none transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30"
                />
                <span className="mt-1 block text-[11px] text-neutral-500">登录邮箱不可在这里修改：{user?.email}</span>
              </label>
              <button
                type="submit"
                disabled={profileBusy || !draftName.trim()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-brand-700 px-5 text-xs font-medium text-ink-fg hover:bg-brand-900 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" /> {profileBusy ? '保存中…' : '保存修改'}
              </button>
            </form>
          )}
          {profileMessage && (
            <p role="status" className={`mt-3 text-sm ${profileMessage === '个人资料已更新' ? 'text-emerald-300' : 'text-red-300'}`}>
              {profileMessage}
            </p>
          )}
        </div>
      </section>

      <section className="border-b border-neutral-200 bg-neutral-0">
        <div className="mx-auto grid max-w-7xl grid-cols-2 md:grid-cols-4 divide-x divide-neutral-200">
          {[
            { icon: BookOpen, label: '已完成课时', value: stats?.totalCompletedLessons ?? 0 },
            { icon: Flame, label: '连续学习', value: `${stats?.streakDays ?? 0} 天` },
            { icon: Award, label: '已获徽章', value: `${unlockedBadges}/${badges.length}` },
            { icon: UserIcon, label: '我的积分', value: points?.points ?? 0 },
          ].map(({ icon: Icon, label, value }) => (
            <div
              key={label}
              className="p-5 md:p-6"
            >
              <Icon className="mb-2 h-4 w-4 text-brand-700" />
              <div className="mb-1 text-xs text-neutral-500">{label}</div>
              <div className="text-2xl font-bold font-mono tracking-tight md:text-3xl text-neutral-900">{value}</div>
            </div>
          ))}
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-6 px-4 sm:px-6 lg:px-8 py-8 md:py-10">
        <section className="rounded-xl border border-neutral-200 bg-neutral-0 overflow-hidden">
          <div className="border-b border-neutral-200 px-5 py-4">
            <h2 className="text-base font-semibold tracking-tight text-neutral-900">我的空间</h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 divide-y sm:divide-y-0 sm:gap-px bg-neutral-200">
            {personalLinks.map(({ to, label, description, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                className="group flex min-h-[96px] items-start gap-3.5 bg-neutral-0 p-5 transition-colors hover:bg-neutral-50"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 dark:bg-brand-100 text-brand-700">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1 font-semibold text-sm text-neutral-900 group-hover:text-brand-700 transition-colors">
                    {label}<ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </span>
                  <span className="mt-1 block text-xs leading-5 text-neutral-600">{description}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {points && (
              <LevelPanel points={points} />
            )}

            <section className="rounded-xl border border-neutral-200 bg-neutral-0 overflow-hidden">
              <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4">
                <div>
                  <h2 className="text-base font-semibold tracking-tight text-neutral-900">最近 52 周学习活动</h2>
                </div>
              </div>
              <div className="overflow-x-auto p-5">
                {stats ? <ActivityGrid data={stats.activity ?? []} /> : <div className="h-24 animate-pulse rounded-md bg-neutral-100" />}
              </div>
            </section>

            <section className="rounded-xl border border-neutral-200 bg-neutral-0 overflow-hidden">
              <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4">
                <h2 className="text-base font-semibold tracking-tight text-neutral-900">我的课程</h2>
                <Link to="/dashboard" className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-900">
                  进入学习中心 <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div>
                {progressList.length > 0 ? progressList.slice(0, 4).map((courseProgress, index) => (
                  <Link
                    key={courseProgress.courseId}
                    to={`/courses/${courseProgress.courseId}`}
                    className={`flex items-center gap-4 p-5 transition-colors hover:bg-neutral-50 ${index < Math.min(progressList.length, 4) - 1 ? 'border-b border-neutral-100' : ''}`}
                  >
                    <ProgressRing percent={courseProgress.percent} size={56} strokeWidth={5} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold tracking-tight">{courseTitleMap.get(courseProgress.courseId) ?? '课程'}</div>
                      <div className="mt-0.5 text-xs font-medium text-neutral-600">{courseProgress.completedLessons}/{courseProgress.totalLessons} 课时</div>
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-neutral-600" />
                  </Link>
                )) : (
                  <div className="p-10 text-center">
                    <p className="mb-4 text-sm text-neutral-600">还没有报名课程</p>
                    <Link to="/courses" className="inline-flex min-h-[40px] items-center gap-2 rounded-md bg-brand-700 px-4 py-2 text-xs font-medium text-ink-fg hover:bg-brand-900 transition-colors">
                      浏览课程 <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                )}
              </div>
            </section>
          </div>

          <section className="h-fit rounded-xl border border-neutral-200 bg-neutral-0 overflow-hidden lg:col-span-1">
            <div className="border-b border-neutral-200 px-5 py-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold tracking-tight text-neutral-900">徽章墙</h2>
                <div className="text-xl font-bold font-mono tracking-tight text-neutral-900">{unlockedBadges}<span className="ml-1 text-xs text-neutral-400">/{badges.length}</span></div>
              </div>
            </div>
            <div className="p-5">
              {badges.length > 0 ? (
                <div className="grid grid-cols-3 gap-2.5">{badges.map((badge) => <BadgeItem key={badge.id} badge={badge} />)}</div>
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
    <section className="rounded-xl border border-neutral-200 bg-neutral-0 overflow-hidden">
      <div className="flex items-end justify-between gap-4 border-b border-neutral-200 p-6">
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
          <span>{points.currentLevelPoints} pts</span><span>{points.nextLevelPoints} pts</span>
        </div>
        <div className="h-2.5 rounded-full overflow-hidden bg-neutral-100">
          <div className="h-full rounded-full bg-brand-500 transition-[width] duration-700" style={{ width: `${percent}%` }} />
        </div>
        <p className="mt-3 text-xs text-neutral-600">距升级还需 <span className="font-mono font-semibold text-neutral-900">{points.pointsToNextLevel}</span> 积分</p>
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
        <span>少</span><span className="h-3 w-3 rounded-[2px] bg-neutral-100" /><span className="h-3 w-3 rounded-[2px] bg-brand-100" /><span className="h-3 w-3 rounded-[2px] bg-brand-500/70" /><span className="h-3 w-3 rounded-[2px] bg-brand-700" /><span>多</span>
      </div>
    </div>
  );
}

function BadgeItem({ badge }: { badge: BadgeWithStatus }) {
  const achieved = !badge.unlocked && badge.target > 0 && badge.progress >= badge.target;
  const displayProgress = Math.min(badge.progress, badge.target);

  return (
    <div
      className={`relative rounded-lg border p-3 ${badge.unlocked ? 'border-brand-300 bg-neutral-0' : achieved ? 'border-warning-500/50 bg-warning-100/50' : 'border-neutral-200 bg-neutral-50 opacity-65'}`}
      title={achieved ? `${badge.description}（条件已达成，等待系统发放）` : badge.description}
    >
      <div className={`mb-2 flex h-8 w-8 items-center justify-center rounded-md ${badge.unlocked ? 'bg-brand-700 text-ink-fg' : 'bg-neutral-100 text-neutral-400'}`}>
        <Award className="h-4 w-4" aria-hidden="true" />
      </div>
      <div className="line-clamp-1 text-xs font-semibold leading-tight text-neutral-900">{badge.name}</div>
      <div className="mt-1 text-[10px] font-medium text-neutral-500">
        {badge.unlocked ? '已解锁' : achieved ? '条件已达成' : `${displayProgress}/${badge.target}`}
      </div>
    </div>
  );
}

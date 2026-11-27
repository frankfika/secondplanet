/**
 * DashboardLayout — P0-6 学习中心布局
 *
 * 顶部 nav:在 P0-5 Layout 基础上裁剪,只保留:
 *   - 返回课程列表(左)
 *   - 课程名 + 进度条(中,flex-1,sm+ 才显示进度条)
 *   - 主题切换(右,所有断点)
 *
 * 故意**不**包含:
 *   - 主导航链接(课程/学位/黑客松/企业) — dashboard 是 full-screen 沉浸式
 *   - mobile bottom tab — dashboard 是全屏学习体验,不适合弹 tab
 *   - FAB — 桌面 layout 的 FAB 是用来跳 /dashboard/learning 的;在 dashboard 内
 *     自身有 AI 助教右栏,不再需要 FAB
 *
 * 响应式:
 *   - < sm: 顶栏简化(只返回 + 课程名 + 主题)
 *   - sm+: 加进度条 + 学员信息(积分/等级)
 */
import { Link, Outlet, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, GraduationCap, Bell, ShoppingBag, User as UserIcon } from 'lucide-react';
import { Suspense, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { progressApi } from '../../lib/progressApi';
import { useAuthStore } from '../../stores/authStore';
import api from '../../lib/api';

export function DashboardLayout() {
  const location = useLocation();
  const params = useParams<{ courseId?: string }>();
  const user = useAuthStore((s) => s.user);
  const inCoursePlayer = !!params.courseId || location.pathname.includes('/learning');

  const { data: courseFromUrl, error: courseFromUrlError } = useQuery({
    queryKey: ['course', params.courseId],
    queryFn: async () => {
      if (!params.courseId) return null;
      const { data } = await api.get<{ id: string; title: string }>(`/api/v1/courses/${params.courseId}`);
      return data;
    },
    enabled: !!params.courseId,
    staleTime: 60_000,
    retry: 1,
  });
  useEffect(() => {
    if (courseFromUrlError) {
      // eslint-disable-next-line no-console
      console.warn('[DashboardLayout] courseFromUrl failed:', courseFromUrlError);
    }
  }, [courseFromUrlError]);

  const { data: courseProgress, error: courseProgressError } = useQuery({
    queryKey: ['progress', 'course', params.courseId, user?.id],
    queryFn: () => progressApi.getCourseProgress(params.courseId!),
    enabled: !!user && !!params.courseId,
    staleTime: 30_000,
    retry: 1,
  });
  useEffect(() => {
    if (courseProgressError) {
      // eslint-disable-next-line no-console
      console.warn('[DashboardLayout] courseProgress failed:', courseProgressError);
    }
  }, [courseProgressError]);

  const courseTitle = courseFromUrl?.title ?? null;
  const progressPercent = courseProgress?.percent ?? 0;

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 font-sans flex flex-col">
      <header className="sticky top-0 z-50 bg-neutral-0/95 backdrop-blur-md border-b border-neutral-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <Link
              to={inCoursePlayer ? '/dashboard' : '/'}
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-neutral-600 hover:text-neutral-900 transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{inCoursePlayer ? '学习中心' : '返回首页'}</span>
            </Link>

            {inCoursePlayer && courseTitle && (
              <div className="flex-1 min-w-0 max-w-md border-l border-neutral-200 pl-3">
                <div className="flex items-center gap-1.5 text-xs text-neutral-700 truncate font-medium">
                  <GraduationCap className="w-3.5 h-3.5 shrink-0 text-brand-700" />
                  <span className="truncate">{courseTitle}</span>
                </div>
                <div className="hidden sm:block mt-1 h-1 rounded-full bg-neutral-200 overflow-hidden">
                  <div
                    className="h-full bg-brand-500 transition-[width]"
                    style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          <nav aria-label="学习中心导航" className="flex items-center gap-1 sm:gap-2 shrink-0">
            <Link
              to="/hackathons"
              className="hidden sm:inline-flex px-3 py-1.5 rounded-full text-xs font-medium text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 transition-colors"
            >
              黑客松
            </Link>
            <Link
              to="/courses"
              className="hidden sm:inline-flex px-3 py-1.5 rounded-full text-xs font-medium text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 transition-colors"
            >
              课程
            </Link>
            <Link
              to="/dashboard/notifications"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-medium text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 transition-colors"
              aria-label="通知中心"
            >
              <Bell className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">通知</span>
            </Link>
            <Link
              to="/dashboard/orders"
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-medium text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 transition-colors"
              aria-label="我的订单"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>订单</span>
            </Link>
            <Link
              to="/profile"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-neutral-900 text-neutral-0 hover:bg-neutral-800 transition-colors"
            >
              <UserIcon className="w-3.5 h-3.5" />
              <span>我的</span>
            </Link>
          </nav>
        </div>
      </header>

      <Suspense fallback={<DashboardFallback />}>
        <Outlet />
      </Suspense>
    </div>
  );
}

// Dashboard 内 React.lazy() 路由的 fallback — 三栏布局的中部主区
// 保持 fill 高度,避免回流抖动
function DashboardFallback() {
  return (
    <div
      role="status"
      aria-label="加载中"
      className="flex-1 flex items-center justify-center text-neutral-600"
    >
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-2 border-neutral-900 border-t-transparent rounded-full animate-spin" />
        <span className="text-sm">加载中…</span>
      </div>
    </div>
  );
}

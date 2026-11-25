/**
 * AuthShell — 登录/注册/忘记密码页面的外层布局
 *
 * 来自 mock-auth.html 的左右分屏:
 *   - 左侧:品牌宣言 + brutalist 纯黑底 + 数据 + 推荐语
 *   - 右侧:实际表单
 *
 * 暗色: 左侧实心黑(全断点不变),右侧 token 化
 * 移动端:左栏隐藏,只显示表单
 *
 * 主题切换:复用 stores/themeStore.ts 全局 store,避免跟 Layout / DashboardLayout
 *         出现两份独立 useState 互相不同步的旧问题。
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, Moon, Sun, ArrowLeft } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Helmet } from 'react-helmet-async';
import { cn } from '../../lib/cn';
import api from '../../lib/api';
import { useSiteSettings, pickSite } from '../../lib/cms';
import { useThemeStore } from '../../stores/themeStore';

interface SiteStats {
  activeLearners: number;
  totalCourses: number;
  totalProjects: number;
  totalDegrees: number;
  activeHackathonCount: number;
  currentTermLabel: string;
}

function formatStatNumber(n: number): string {
  if (n >= 10000) {
    const v = n / 10000;
    return `${v >= 10 ? v.toFixed(0) : v.toFixed(1)}万`;
  }
  if (n >= 1000) {
    return n.toLocaleString('en-US');
  }
  return n.toString();
}

export function AuthShell({ children }: { children: ReactNode }) {
  const theme = useThemeStore((s) => s.theme);
  const toggle = useThemeStore((s) => s.toggle);
  // 公开站点统计 — 来自 /api/v1/site/stats
  const { data: stats } = useQuery({
    queryKey: ['site', 'stats'],
    queryFn: async () => {
      const { data } = await api.get<SiteStats>('/api/v1/site/stats');
      return data;
    },
    staleTime: 5 * 60_000,
    retry: 1,
  });

  // CMS-driven brand copy.
  const { data: siteData } = useSiteSettings([
    'brand.auth.shell_headline',
    'brand.auth.shell_sub_template',
    'brand.nav.back_home',
  ]);
  const shellHeadline = pickSite(
    siteData,
    'brand.auth.shell_headline',
    'zh-CN',
    '学完仍然不会做？\n让 AI 时代的能力\n可被看见。',
  );
  const shellSubTpl = pickSite(
    siteData,
    'brand.auth.shell_sub_template',
    'zh-CN',
    '{count} 名工程师、创业者、CTO 在这里把 AI 能力变成可被验证的作品。',
  );
  const shellSub = stats
    ? shellSubTpl.replace('{count}', formatStatNumber(stats.activeLearners))
    : shellSubTpl.replace('{count}', '数千');

  return (
    <div className="min-h-screen bg-gradient-to-b from-brand-50/70 via-neutral-0 to-neutral-50 dark:from-neutral-50 dark:via-neutral-50 dark:to-neutral-50 text-neutral-900 flex flex-col">
      <Helmet>
        <title>{shellHeadline.replace(/\n/g, ' ')}</title>
        <meta name="description" content={shellSub} />
        <meta property="og:title" content={shellHeadline.replace(/\n/g, ' ')} />
        <meta property="og:description" content={shellSub} />
        <meta property="og:type" content="website" />
      </Helmet>
      {/* 极简轻盈顶栏 */}
      <header className="px-4 sm:px-6 pt-4">
        <div className="max-w-5xl mx-auto h-12 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2">
            <div className="w-6 h-6 rounded-full bg-brand-500 flex items-center justify-center text-ink-fg">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
            <span className="font-medium tracking-tight text-[15px] text-neutral-900">SecondPlanet</span>
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggle}
              className="p-2 rounded-full text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100/80 transition-colors"
              aria-label={theme === 'dark' ? '切换到亮色' : '切换到暗色'}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
            <Link
              to="/"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100/80 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {pickSite(siteData, 'brand.nav.back_home', 'zh-CN', '返回首页')}
            </Link>
          </div>
        </div>
      </header>

      {/* 主体:居中日光磨砂单卡片 (TodayAI / Apple 极简风格) */}
      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-[420px] rounded-[28px] border border-neutral-200/80 bg-neutral-0/90 backdrop-blur-xl p-7 sm:p-9 shadow-lg">
          {children}
        </div>
      </main>
    </div>
  );
}

/**
 * AuthTabSwitcher — 登录/注册 双 tab(共享组件)
 */
export function AuthTabSwitcher({
  current,
  loginHref,
  registerHref,
}: {
  current: 'login' | 'register';
  loginHref: string;
  registerHref: string;
}) {
  const linkClass = (active: boolean) =>
    cn(
      'flex-1 py-2 rounded-full text-sm font-medium transition-colors duration-150 text-center',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
      active
        ? 'bg-neutral-0 text-neutral-900 shadow-sm'
        : 'text-neutral-500 hover:text-neutral-900',
    );

  return (
    <div
      role="tablist"
      aria-label="登录 / 注册"
      className="flex items-center gap-1 p-1 rounded-full bg-neutral-100/90 mb-7"
    >
      <Link
        to={loginHref}
        role="tab"
        aria-selected={current === 'login'}
        className={linkClass(current === 'login')}
      >
        登录
      </Link>
      <Link
        to={registerHref}
        role="tab"
        aria-selected={current === 'register'}
        className={linkClass(current === 'register')}
      >
        注册
      </Link>
    </div>
  );
}

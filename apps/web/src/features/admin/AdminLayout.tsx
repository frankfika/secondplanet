/**
 * AdminLayout — 管理后台布局与侧栏导航
 */
import { Link, useLocation } from 'react-router-dom';
import {
  BookOpen,
  GraduationCap,
  Users,
  BarChart3,
  Award,
  Rocket,
  Building2,
  ScrollText,
  Settings,
  Star,
  Presentation,
  Bot,
  Coins,
} from 'lucide-react';
import { cn } from '../../lib/cn';
import { MobileBlocked } from '../../components/MobileBlocked';

interface NavItem {
  path: string;
  label: string;
  icon: typeof BarChart3;
}

export function AdminLayout({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const navItems: NavItem[] = [
    { path: '/admin/dashboard', label: '数据看板', icon: BarChart3 },
    { path: '/admin/courses', label: '课程管理', icon: BookOpen },
    { path: '/admin/instructors', label: '讲师管理', icon: Presentation },
    { path: '/admin/degrees', label: '学习路径', icon: GraduationCap },
    { path: '/admin/users', label: '用户管理', icon: Users },
    { path: '/admin/hackathons', label: '黑客松管理', icon: Rocket },
    { path: '/admin/enterprise', label: '企业咨询', icon: Building2 },
    { path: '/admin/badges', label: '徽章管理', icon: Award },
    { path: '/admin/reviews', label: '评价管理', icon: Star },
    { path: '/admin/audit', label: '审计日志', icon: ScrollText },
    { path: '/admin/points', label: '积分流水', icon: Coins },
    { path: '/admin/ai', label: 'AI 配置', icon: Bot },
    { path: '/admin/settings', label: '系统设置', icon: Settings },
  ];

  return (
    <>
      {/* < md 视口:后台是复杂工具,给出「请用桌面访问」拦截页而不是残缺布局 */}
      <MobileBlocked />
      <div className="hidden md:block max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 text-neutral-900">
      <div className="mb-6">
        <div className="text-xs font-semibold text-brand-900 mb-1">Admin Console</div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">管理后台</h1>
      </div>

      {/* P2-2: 这里原来有一段 `md:hidden` 的移动端横滑导航胶囊, 但它嵌在下面
          `hidden md:block` 的容器里 —— 父容器在 < md 直接 display:none,
          子元素再写 `md:hidden` 也永远看不见, 属于永不显示的死代码。
          已删除。移动端按手册 F-52 的既定设计由 <MobileBlocked /> 拦截页接管,
          不在这里另造一套移动端后台导航。 */}

      <div className="flex flex-col md:flex-row gap-6 items-start">
        <aside className="hidden md:block w-56 shrink-0">
          <nav
            aria-label="管理后台侧栏"
            className="rounded-2xl border border-neutral-200/80 bg-neutral-0 p-2 space-y-0.5 shadow-sm"
          >
            {navItems.map(({ path, label, icon: Icon }) => {
              const active = location.pathname.startsWith(path);
              return (
                <Link
                  key={path}
                  to={path}
                  className={cn(
                    'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm transition-colors',
                    active
                      ? 'bg-neutral-900 text-neutral-0 font-semibold'
                      : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 font-medium',
                  )}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
        </aside>
        <div className="flex-1 min-w-0 w-full">{children}</div>
      </div>
      </div>
    </>
  );
}

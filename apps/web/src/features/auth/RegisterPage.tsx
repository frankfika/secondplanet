/**
 * RegisterPage — 注册页(P0-2)
 *
 * 跟 LoginPage 共享 AuthShell / ProviderButtons / 表单模式
 * 字段:姓名 + 邮箱 + 密码 + 确认密码
 * 提交:POST /api/v1/auth/register → 成功后自动登录
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '../../lib/zodResolver';
import { Mail, Lock, Eye, EyeOff, UserPlus, User as UserIcon } from 'lucide-react';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { ProviderButtons } from '../../components/auth/ProviderButtons';
import { AuthShell, AuthTabSwitcher } from '../../components/auth/AuthShell';
import { useToast } from '../../components/auth/Toast';
import { useAuth } from '../../lib/auth/AuthContext';
import { markOAuthLoginFrom } from '../../lib/auth/oauthCallback';
import { extractErrorMessage } from '../../lib/apiError';
import { api } from '../../lib/api';
import {
  aiCourseCapabilityKeys,
  getAiCourseCapability,
  useAiCourseCapability,
} from '../ai-courses/aiCourseCapability';

const registerSchema = z
  .object({
    name: z.string().min(1, '请输入姓名').max(50, '姓名过长'),
    email: z.string().email('请输入有效邮箱'),
    password: z
      .string()
      .min(12, '密码至少 12 位')
      .max(128, '密码最多 128 位')
      .regex(/[a-z]/, '密码必须包含小写字母')
      .regex(/[A-Z]/, '密码必须包含大写字母')
      .regex(/\d/, '密码必须包含数字')
      .regex(/[^A-Za-z0-9]/, '密码必须包含符号'),
    confirmPassword: z.string().min(12, '确认密码至少 12 位'),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    message: '两次输入的密码不一致',
  });
type RegisterFormValues = z.infer<typeof registerSchema>;

export function RegisterPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  // 与 LoginPage 同规则: ?from= 必须是 / 开头的同源路径
  const requestedFrom = params.get('from');
  const from =
    requestedFrom?.startsWith('/') && !requestedFrom.startsWith('//')
      ? requestedFrom
      : '/';
  const { signIn, user, providers, isAuthenticating } = useAuth();
  const aiCourseCapability = useAiCourseCapability();
  const { showToast } = useToast();
  const [showPassword, setShowPassword] = useState(false);
  const hasThirdPartyProviders = providers.some((provider) => provider.type !== 'email_password');

  // P2-5: 跳转决策只发生一次。
  // 之前 useEffect(已登录 → from) 和 onSubmit(注册成功 → target) 抢同一个跳转:
  //   - onSubmit 里 aiCoursesEnabled 依赖异步的 capability 查询, 未 resolve 时恒为 false
  //     → AI 课程明明开着也会落到 /dashboard;
  //   - signIn 成功后 user 变化会触发 useEffect, 把 onSubmit 的 target 覆盖成 from。
  // 现在: submitOwnsRef 标记「本次跳转归 onSubmit 管」, redirectDoneRef 保证只跳一次。
  const submitOwnsRef = useRef(false);
  const redirectDoneRef = useRef(false);

  const redirectOnce = useCallback(
    (target: string) => {
      if (redirectDoneRef.current) return;
      redirectDoneRef.current = true;
      navigate(target, { replace: true });
    },
    [navigate],
  );

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: '',
      email: '',
      password: '',
      confirmPassword: '',
    },
  });

  useEffect(() => {
    if (isAuthenticating) return;
    if (!user) return;
    // 注册流程自己会跳(它要等 capability 已知才能定 target), 这里不抢。
    if (submitOwnsRef.current) return;
    redirectOnce(from);
  }, [isAuthenticating, user, from, redirectOnce]);

  /**
   * 解析「AI 个人课程是否开启」。
   *
   * capability 已知 → 直接用; 未知(查询还没 resolve)→ **等它**, 不猜。
   * 万一拿不到(fail closed)→ 当作未开启, 落 /dashboard。
   */
  const resolveAiCoursesEnabled = async (): Promise<boolean> => {
    const known = aiCourseCapability.data;
    if (known) return known.enabled === true;
    try {
      const fresh = await queryClient.fetchQuery({
        queryKey: aiCourseCapabilityKeys.all,
        queryFn: getAiCourseCapability,
        staleTime: 30_000,
        retry: false,
      });
      return fresh?.enabled === true;
    } catch {
      return false;
    }
  };

  /**
   * 后端 P0-1 实现:
   *   POST /api/v1/auth/register 返 { user } (无 token)
   *   → 客户端调 /auth/login 拿 token + cookie
   *   合并为一个 signIn 流程
   */
  const onSubmit = handleSubmit(async (values) => {
    // 从这一刻起跳转归本流程管, useEffect 不再抢
    submitOwnsRef.current = true;
    try {
      // 1) 注册
      await api.post('/api/v1/auth/register', {
        email: values.email,
        password: values.password,
        name: values.name,
      });
      // 2) 自动登录
      await signIn({
        kind: 'local',
        email: values.email,
        password: values.password,
      });
      showToast('注册成功, 欢迎加入!', 'success');
      // 有明确来路(如报名页)先送回来路; 否则仅当 AI 个人课程开启时落地 onboarding 引导页,
      // 关闭时直接回到学习中心 (/dashboard)。
      // capability 必须已知才决定去向 —— 未 resolve 就等它(见 resolveAiCoursesEnabled)。
      const enabled = await resolveAiCoursesEnabled();
      const target =
        from !== '/'
          ? from
          : enabled
            ? '/ai-courses/new?onboarding=1'
            : '/dashboard';
      redirectOnce(target);
    } catch (err: unknown) {
      // 注册/登录失败 → 把跳转权交回 useEffect, 允许后续 OAuth 登录正常跳转
      submitOwnsRef.current = false;
      const msg = extractErrorMessage(err, '注册失败,请稍后再试');
      showToast(msg, 'error', 4000);
    }
  });

  const handleProviderClick = (providerId: string, label: string) => {
    markOAuthLoginFrom(from);
    void signIn({ kind: 'oauth-redirect', provider: providerId }).catch((err) => {
      if (err instanceof Error && err.message === 'Redirecting to OAuth provider…') return;
      showToast(`${label} 注册启动失败，请稍后重试`, 'error', 4000);
    });
  };

  if (isAuthenticating) {
    return (
      <AuthShell>
        <div className="space-y-6">
          <Skeleton variant="text" className="h-8 w-32" />
          <Skeleton variant="text" className="h-4 w-64" />
          <Skeleton variant="rectangle" className="h-32 w-full rounded-lg" />
          <Skeleton variant="text" count={3} />
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <AuthTabSwitcher
        current="register"
        loginHref={from !== '/' ? `/auth/login?from=${encodeURIComponent(from)}` : '/auth/login'}
        registerHref={from !== '/' ? `/auth/register?from=${encodeURIComponent(from)}` : '/auth/register'}
      />

      <div className="mb-6">
        <h1 className="text-2xl font-medium tracking-tight text-neutral-900">
          创建账号
        </h1>
        <p className="mt-1.5 text-sm text-neutral-600">
          注册后立即开始学习 AI 课程
        </p>
      </div>

      {hasThirdPartyProviders && (
        <>
          <section className="mt-6">
            <ProviderButtons
              grayscale={false}
              providers={providers}
              onProviderClick={handleProviderClick}
            />
            <p className="mt-2 text-[10px] text-center text-neutral-600">
              已有本平台账号?系统会自动合并到你的账号
            </p>
          </section>
          <div className="my-6 flex items-center gap-3 text-xs text-neutral-500">
            <div className="flex-1 h-px bg-neutral-200" />
            <span>或使用邮箱</span>
            <div className="flex-1 h-px bg-neutral-200" />
          </div>
        </>
      )}

      <form className="space-y-4" onSubmit={onSubmit} noValidate>
        <Input
          label="姓名"
          type="text"
          placeholder="你的姓名"
          autoComplete="name"
          required
          fullWidth
          leftIcon={<UserIcon className="h-4 w-4" />}
          error={errors.name?.message}
          {...register('name')}
        />

        <Input
          label="邮箱"
          type="email"
          placeholder="you@company.com"
          autoComplete="email"
          required
          fullWidth
          leftIcon={<Mail className="h-4 w-4" />}
          error={errors.email?.message}
          {...register('email')}
        />

        <Input
          label="密码"
          type={showPassword ? 'text' : 'password'}
          placeholder="至少 12 位"
          autoComplete="new-password"
          required
          fullWidth
          leftIcon={<Lock className="h-4 w-4" />}
          rightIcon={
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              className="p-1 -mr-1 rounded-lg hover:bg-neutral-100 transition-colors"
              aria-label={showPassword ? '隐藏密码' : '显示密码'}
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          }
          hint="需包含大小写字母、数字和符号"
          error={errors.password?.message}
          {...register('password')}
        />

        <Input
          label="确认密码"
          type={showPassword ? 'text' : 'password'}
          placeholder="再输入一次"
          autoComplete="new-password"
          required
          fullWidth
          leftIcon={<Lock className="h-4 w-4" />}
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          isLoading={isSubmitting}
          leftIcon={
            !isSubmitting ? <UserPlus className="h-4 w-4" /> : undefined
          }
        >
          创建账号
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-neutral-600">
        已有账号?{' '}
        <Link
          to="/auth/login"
          className="text-brand-700 hover:text-brand-900 font-medium transition-colors"
        >
          直接登录 →
        </Link>
      </p>

      <p className="mt-4 text-center text-xs text-neutral-500">
        继续即表示你同意我们的{' '}
        <a href="/terms" className="underline hover:text-neutral-900 transition-colors">
          服务条款
        </a>{' '}
        和{' '}
        <a href="/privacy" className="underline hover:text-neutral-900 transition-colors">
          隐私政策
        </a>
      </p>
    </AuthShell>
  );
}

/**
 * RegisterPage — 注册页测试
 * 关注:
 *   - 4 字段 + 提交按钮
 *   - zod 校验:姓名 / 邮箱 / 复杂度密码(≥12 位·大小写·数字·符号)/ 确认密码一致
 *   - 提交流程:POST /auth/register → signIn(local) → toast + navigate('/')
 *   - 失败 → 错误 toast
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HelmetProvider } from 'react-helmet-async';
import { AuthContext, type AuthContextValue } from '../../lib/auth/AuthContext';
import { ToastProvider } from '../../components/auth/Toast';
import { RegisterPage } from './RegisterPage';

const signIn = vi.fn();
const apiPost = vi.fn().mockResolvedValue({ data: {} });
const mockUseAiCourseCapability = vi.fn();
const mockGetAiCourseCapability = vi.fn();

vi.mock('../ai-courses/aiCourseCapability', () => ({
  useAiCourseCapability: () => mockUseAiCourseCapability(),
  // P2-5: RegisterPage 在 capability 未知时会 **等** 它 resolve(不猜),
  // 所以需要这两个导出。
  getAiCourseCapability: (...args: unknown[]) => mockGetAiCourseCapability(...args),
  aiCourseCapabilityKeys: { all: ['ai-personal-courses', 'capabilities'] },
}));

vi.mock('../../lib/cms', () => ({
  useSiteSettings: () => ({ data: undefined }),
  usePageSettings: () => ({ data: undefined }),
  useList: () => ({ data: undefined }),
  useEnum: () => ({}),
  useI18n: () => ({ t: (_k: string, fb: string) => fb }),
  pickPage: (_d: unknown, _k: string, _l: string, fb: string) => fb,
  pickSite: (_d: unknown, _k: string, _l: string, fb: string) => fb,
  pickLocalized: (v: string) => v,
  safeNavPath: (p: string) => p,
}));

vi.mock('../../lib/api', () => ({
  default: {
    get: vi.fn().mockResolvedValue({
      data: { activeLearners: 0, totalCourses: 0, totalProjects: 0, totalDegrees: 0, activeHackathonCount: 0, currentTermLabel: '' },
    }),
  },
  api: {
    post: (...args: unknown[]) => apiPost(...(args as Parameters<typeof apiPost>)),
    get: vi.fn().mockResolvedValue({ data: {} }),
  },
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return { ...actual, useNavigate: () => mockNavigate };
});

function makeAuthValue(partial: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    user: null,
    identities: [],
    providers: [],
    signIn,
    signOut: vi.fn().mockResolvedValue(undefined),
    updateUser: vi.fn(),
    bindProvider: vi.fn().mockResolvedValue(undefined),
    unbindProvider: vi.fn().mockResolvedValue(undefined),
    isAuthenticating: false,
    ...partial,
  };
}

function renderRegister(
  auth: AuthContextValue,
  initialEntries: string[] = ['/auth/register'],
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <HelmetProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={initialEntries}>
          <ToastProvider>
            <AuthContext.Provider value={auth}>
              <RegisterPage />
            </AuthContext.Provider>
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  );
}

const VALID = { name: '张三', email: 'a@b.com', password: 'Abcdef1!xyzw', confirmPassword: 'Abcdef1!xyzw' };

function fillAndSubmit() {
  fireEvent.change(screen.getByPlaceholderText('你的姓名'), { target: { value: VALID.name } });
  fireEvent.change(screen.getByPlaceholderText('you@company.com'), { target: { value: VALID.email } });
  fireEvent.change(screen.getByPlaceholderText('至少 12 位'), { target: { value: VALID.password } });
  fireEvent.change(screen.getByPlaceholderText('再输入一次'), { target: { value: VALID.confirmPassword } });
  fireEvent.click(screen.getByRole('button', { name: '创建账号' }));
}

beforeEach(() => {
  mockNavigate.mockReset();
  signIn.mockReset();
  apiPost.mockReset();
  apiPost.mockResolvedValue({ data: {} });
  mockUseAiCourseCapability.mockReset();
  mockGetAiCourseCapability.mockReset();
  mockGetAiCourseCapability.mockResolvedValue({ enabled: false });
  mockUseAiCourseCapability.mockReturnValue({
    data: { enabled: true },
    isPending: false,
    isError: false,
  });
  signIn.mockResolvedValue({ user: { id: 'u1', email: 'a@b.com', name: '张三', role: 'student', passwordResetRequired: false }, accessToken: 'tok' });
});

describe('RegisterPage', () => {
  it('渲染 4 个字段与注册按钮,tab 高亮 register', () => {
    renderRegister(makeAuthValue());
    expect(screen.getByText('创建账号', { selector: 'h1' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('你的姓名')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('you@company.com')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('至少 12 位')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('再输入一次')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '注册' })).toHaveAttribute('aria-selected', 'true');
  });

  it('空提交触发全部校验错误', async () => {
    renderRegister(makeAuthValue());
    fireEvent.click(screen.getByRole('button', { name: '创建账号' }));

    expect(await screen.findByText('请输入姓名')).toBeInTheDocument();
    expect(screen.getByText('请输入有效邮箱')).toBeInTheDocument();
    expect(screen.getByText('密码至少 12 位')).toBeInTheDocument();
    expect(screen.getByText('确认密码至少 12 位')).toBeInTheDocument();
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('弱密码被逐条拦截(缺符号)', async () => {
    renderRegister(makeAuthValue());
    fireEvent.change(screen.getByPlaceholderText('你的姓名'), { target: { value: '张三' } });
    fireEvent.change(screen.getByPlaceholderText('you@company.com'), { target: { value: 'a@b.com' } });
    fireEvent.change(screen.getByPlaceholderText('至少 12 位'), { target: { value: 'Abcdef123456' } });
    fireEvent.change(screen.getByPlaceholderText('再输入一次'), { target: { value: 'Abcdef123456' } });
    fireEvent.click(screen.getByRole('button', { name: '创建账号' }));

    expect(await screen.findByText('密码必须包含符号')).toBeInTheDocument();
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('两次密码不一致被拦截', async () => {
    renderRegister(makeAuthValue());
    fireEvent.change(screen.getByPlaceholderText('你的姓名'), { target: { value: '张三' } });
    fireEvent.change(screen.getByPlaceholderText('you@company.com'), { target: { value: 'a@b.com' } });
    fireEvent.change(screen.getByPlaceholderText('至少 12 位'), { target: { value: VALID.password } });
    fireEvent.change(screen.getByPlaceholderText('再输入一次'), { target: { value: 'Different1!xx' } });
    fireEvent.click(screen.getByRole('button', { name: '创建账号' }));

    expect(await screen.findByText('两次输入的密码不一致')).toBeInTheDocument();
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('提交成功且 aiCoursesEnabled = true → POST /auth/register + signIn(local) + 跳转 onboarding', async () => {
    mockUseAiCourseCapability.mockReturnValue({
      data: { enabled: true },
      isPending: false,
      isError: false,
    });
    renderRegister(makeAuthValue());
    fillAndSubmit();

    await waitFor(() => {
      expect(apiPost).toHaveBeenCalledWith('/api/v1/auth/register', {
        email: VALID.email,
        password: VALID.password,
        name: VALID.name,
      });
    });
    await waitFor(() =>
      expect(signIn).toHaveBeenCalledWith({ kind: 'local', email: VALID.email, password: VALID.password }),
    );
    expect(await screen.findByText('注册成功, 欢迎加入!')).toBeInTheDocument();
    // C-07 方案 A: 注册成功 → 落地 onboarding 引导页,由 CreateAiCoursePage
    // 判定是否已有 LearningProject 来跳过 onboarding 直接落 dashboard。
    expect(mockNavigate).toHaveBeenCalledWith('/ai-courses/new?onboarding=1', { replace: true });
  });

  it('提交成功且 aiCoursesEnabled = false → 跳转学习中心 /dashboard', async () => {
    mockUseAiCourseCapability.mockReturnValue({
      data: { enabled: false },
      isPending: false,
      isError: false,
    });
    renderRegister(makeAuthValue());
    fillAndSubmit();

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true });
    });
  });

  it('带有 ?from=/courses/c1 来路时 → 优先返回原页面', async () => {
    mockUseAiCourseCapability.mockReturnValue({
      data: { enabled: true },
      isPending: false,
      isError: false,
    });
    renderRegister(makeAuthValue(), ['/auth/register?from=%2Fcourses%2Fc1']);
    fillAndSubmit();

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/courses/c1', { replace: true });
    });
  });

  it('注册接口失败 → 展示后端错误 message toast', async () => {
    apiPost.mockRejectedValue({ response: { data: { message: '该邮箱已注册' } } });
    renderRegister(makeAuthValue());
    fillAndSubmit();

    expect(await screen.findByText('该邮箱已注册')).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

/**
 * P2-5: 注册后 AI onboarding 导流必须「确定」。
 *
 * 之前两个问题:
 *   1. target 依赖异步 capability 查询, 未 resolve 时 aiCoursesEnabled 恒为 false
 *      → AI 课程明明开着也落到 /dashboard;
 *   2. useEffect(已登录 → from) 与 onSubmit(注册成功 → target) 抢同一个跳转
 *      → 落点不确定。
 */
describe('RegisterPage AI onboarding 导流确定性 (P2-5)', () => {
  it('capability 已开启 → 落到 /ai-courses/new?onboarding=1, 且只跳一次', async () => {
    mockUseAiCourseCapability.mockReturnValue({ data: { enabled: true }, isPending: false, isError: false });
    renderRegister(makeAuthValue());
    fillAndSubmit();

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith('/ai-courses/new?onboarding=1', { replace: true }),
    );
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('capability 已关闭 → 落到 /dashboard, 且只跳一次', async () => {
    mockUseAiCourseCapability.mockReturnValue({ data: { enabled: false }, isPending: false, isError: false });
    renderRegister(makeAuthValue());
    fillAndSubmit();

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true }));
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('capability 还没 resolve → 等它, 不猜: 解析为开启就落 onboarding', async () => {
    mockUseAiCourseCapability.mockReturnValue({ data: undefined, isPending: true, isError: false });
    mockGetAiCourseCapability.mockResolvedValue({ enabled: true });
    renderRegister(makeAuthValue());
    fillAndSubmit();

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith('/ai-courses/new?onboarding=1', { replace: true }),
    );
    expect(mockGetAiCourseCapability).toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('capability 还没 resolve → 等它, 不猜: 解析为关闭就落 /dashboard', async () => {
    mockUseAiCourseCapability.mockReturnValue({ data: undefined, isPending: true, isError: false });
    mockGetAiCourseCapability.mockResolvedValue({ enabled: false });
    renderRegister(makeAuthValue());
    fillAndSubmit();

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true }));
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('capability 查询失败 → fail closed 落 /dashboard(不卡死, 不跳两次)', async () => {
    mockUseAiCourseCapability.mockReturnValue({ data: undefined, isPending: false, isError: true });
    mockGetAiCourseCapability.mockRejectedValue(new Error('Network Error'));
    renderRegister(makeAuthValue());
    fillAndSubmit();

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true }));
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('有 ?from= 来路 → 来路优先于 AI onboarding 分流, 且只跳一次', async () => {
    mockUseAiCourseCapability.mockReturnValue({ data: { enabled: true }, isPending: false, isError: false });
    renderRegister(makeAuthValue(), ['/auth/register?from=%2Fcourses%2Fc1']);
    fillAndSubmit();

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/courses/c1', { replace: true }));
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });
});
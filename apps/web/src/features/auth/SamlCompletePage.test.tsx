/**
 * SamlCompletePage — SAML 登录完成页测试
 *
 * 关注:
 *   - 带 ticket 进来 → 同站兑换,成功后写 authStore 并按角色跳转
 *   - 缺 ticket → 直接报错,不请求后端
 *   - 兑换失败 → 展示后端 message(没有则用兜底文案)
 *   - 严格模式下只兑换一次(useEffect 的 started ref 守卫)
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HelmetProvider } from 'react-helmet-async';
import { SamlCompletePage } from './SamlCompletePage';

// ───── 模块级 mock ─────
const post = vi.fn();

vi.mock('../../lib/cms', () => ({
  useSiteSettings: () => ({ data: undefined }),
  usePageSettings: () => ({ data: undefined }),
  useList: () => ({ data: undefined }),
  useEnum: () => ({}),
  pickPage: (_d: unknown, _k: string, _l: string, fb: string) => fb,
  pickSite: (_d: unknown, _k: string, _l: string, fb: string) => fb,
  pickLocalized: (v: string) => v,
  safeNavPath: (p: string) => p,
}));

// AuthShell 会用 /api/v1/site/stats 渲染左栏统计,
// mock 必须给全字段 —— 缺字段会让 formatStatNumber(undefined) 崩掉整棵树。
vi.mock('../../lib/api', () => ({
  default: {
    get: vi.fn().mockResolvedValue({
      data: {
        activeLearners: 0,
        totalCourses: 0,
        totalProjects: 0,
        totalDegrees: 0,
        activeHackathonCount: 0,
        currentTermLabel: '',
      },
    }),
  },
  api: { post: (...args: unknown[]) => post(...args) },
}));

const setAuth = vi.fn();
vi.mock('../../stores/authStore', () => ({
  useAuthStore: Object.assign(() => ({}), { getState: () => ({ setAuth }) }),
}));

// ───── 导航 mock(捕获跳转目标) ─────
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return { ...actual, useNavigate: () => mockNavigate };
});

function renderComplete(initialEntry = '/auth/sso/saml/complete?ticket=ticket-123') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <HelmetProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[initialEntry]}>
          <SamlCompletePage />
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  );
}

const studentUser = {
  id: 'u1',
  email: 'a@b.com',
  name: '学员',
  role: 'student' as const,
  passwordResetRequired: false,
};

beforeEach(() => {
  window.sessionStorage.clear();
  vi.clearAllMocks();
  mockNavigate.mockReset();
  post.mockReset();
  setAuth.mockReset();
  post.mockResolvedValue({ data: { accessToken: 'access-1', user: studentUser } });
});

describe('SamlCompletePage', () => {
  it('有 ticket 时同站兑换,把 user 与 accessToken 写进 authStore', async () => {
    renderComplete();

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/api/v1/auth/sso/saml/complete', { ticket: 'ticket-123' }),
    );
    await waitFor(() => expect(setAuth).toHaveBeenCalledWith(studentUser, 'access-1'));
  });

  it('兑换成功(普通用户)→ 跳转首页', async () => {
    renderComplete();

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/', { replace: true }));
  });

  it('兑换成功(admin)→ 跳转 /admin', async () => {
    post.mockResolvedValue({
      data: { accessToken: 'access-1', user: { ...studentUser, role: 'admin' } },
    });
    renderComplete();

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/admin', { replace: true }));
  });

  it('缺 ticket → 直接报错,不请求后端', async () => {
    renderComplete('/auth/sso/saml/complete');

    expect(await screen.findByText('缺少企业单点登录票据，请重新登录')).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('兑换失败 → 展示后端返回的 message', async () => {
    post.mockRejectedValue({ response: { data: { message: '票据已过期' } } });
    renderComplete();

    expect(await screen.findByText('票据已过期')).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(setAuth).not.toHaveBeenCalled();
  });

  it('兑换失败且后端没给 message → 用兜底文案', async () => {
    post.mockRejectedValue(new Error('network down'));
    renderComplete();

    expect(await screen.findByText('企业单点登录失败，请返回登录页重试')).toBeInTheDocument();
  });

  it('失败态提供「返回登录」入口', async () => {
    post.mockRejectedValue(new Error('network down'));
    renderComplete();

    expect(await screen.findByRole('link', { name: '返回登录' })).toHaveAttribute('href', '/auth/login');
  });

  it('严格模式下只兑换一次', async () => {
    const { rerender } = renderComplete();

    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    rerender(
      <HelmetProvider>
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter initialEntries={['/auth/sso/saml/complete?ticket=ticket-123']}>
            <SamlCompletePage />
          </MemoryRouter>
        </QueryClientProvider>
      </HelmetProvider>,
    );
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  });
});

it('restores the activity and invitation after enterprise sign-in', async () => {
  const destination = '/hackathons/h1?invite=tok1&register=1#participation';
  window.sessionStorage.setItem('secondplanet.oauth-login-from', destination);
  renderComplete();
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith(destination, { replace: true }));
  expect(window.sessionStorage.getItem('secondplanet.oauth-login-from')).toBeNull();
});

it('preserves the invitation when returning to login after a failed exchange', async () => {
  const destination = '/hackathons/h1?invite=tok1&register=1';
  window.sessionStorage.setItem('secondplanet.oauth-login-from', destination);
  post.mockRejectedValue(new Error('expired'));
  renderComplete();
  expect(await screen.findByRole('link', { name: '返回登录' })).toHaveAttribute('href', '/auth/login?from=' + encodeURIComponent(destination));
});

it('uses the verified server return path even when browser storage is unavailable', async () => {
  const destination = '/hackathons/h1?invite=tok1&register=1';
  post.mockResolvedValue({ data: { accessToken: 'access-1', user: studentUser, returnTo: destination } });
  renderComplete();
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith(destination, { replace: true }));
});

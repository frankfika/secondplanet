/**
 * AdminAiPage — ⌘K 深链 /admin/ai?tab=xxx (P2-1) + 配置 tab 错误态 (P2-7)
 *
 * P2-1: CommandPalette 里的「AI 运行开关 / 指标 / DLQ」命令跳到 /admin/ai?tab=runtime,
 *       但页面之前只读 useState('config'), 从不读 URL → 深链全部失效。
 * P2-7: 配置列表 API 失败时 configs 默认 [] → 渲染成「尚未配置 AI 服务」,
 *       管理员会把网络故障误读成「没配过」。
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../../components/auth/Toast';
import api from '../../lib/api';
import { AdminAiPage } from './AdminAiPage';
import { routeAdminAiGet, type MockConfig } from './adminAiOpsFixtures';

vi.mock('../../lib/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

const mockedApi = api as unknown as {
  get: ReturnType<typeof vi.fn>;
  post: ReturnType<typeof vi.fn>;
  patch: ReturnType<typeof vi.fn>;
};

/** 把当前 URL 的 search 渲染出来, 便于断言「切 tab 会写回 URL」 */
function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location-search">{location.search}</div>;
}

function renderPage(initialEntry: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <ToastProvider>
          <AdminAiPage />
          <LocationProbe />
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function activeTabLabel(): Promise<string> {
  const tablist = await screen.findByRole('tablist', { name: 'AI 运维' });
  const active = within(tablist).getAllByRole('tab').find((t) => t.getAttribute('aria-selected') === 'true');
  return active?.textContent ?? '';
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedApi.get.mockImplementation((url: string, config?: MockConfig) =>
    Promise.resolve(routeAdminAiGet(url, config)),
  );
  mockedApi.patch.mockResolvedValue({ data: {} });
  mockedApi.post.mockResolvedValue({ data: {} });
});

describe('AdminAiPage 深链 (P2-1)', () => {
  it('?tab=runtime → 直接激活「运行开关」tab', async () => {
    renderPage('/admin/ai?tab=runtime');
    expect(await activeTabLabel()).toBe('运行开关');
  });

  it('?tab=metrics → 直接激活「指标」tab', async () => {
    renderPage('/admin/ai?tab=metrics');
    expect(await activeTabLabel()).toBe('指标');
  });

  it('?tab=dlq → 直接激活「DLQ」tab', async () => {
    renderPage('/admin/ai?tab=dlq');
    expect(await activeTabLabel()).toBe('DLQ');
  });

  it('没有 ?tab= → 默认激活「配置」tab', async () => {
    renderPage('/admin/ai');
    expect(await activeTabLabel()).toBe('配置');
  });

  it('非法 ?tab=xxx → 回落到「配置」, 不崩', async () => {
    renderPage('/admin/ai?tab=not-a-tab');
    expect(await activeTabLabel()).toBe('配置');
  });

  it('切 tab → 把新 tab 写回 URL(?tab=dlq)', async () => {
    renderPage('/admin/ai');
    const tablist = await screen.findByRole('tablist', { name: 'AI 运维' });
    fireEvent.click(within(tablist).getByRole('tab', { name: 'DLQ' }));

    await waitFor(() => expect(screen.getByTestId('location-search')).toHaveTextContent('?tab=dlq'));
    expect(await activeTabLabel()).toBe('DLQ');
  });
});

describe('AdminAiPage 配置 tab 错误态 (P2-7)', () => {
  it('配置列表 API 失败 → 展示错误态 + 重试, 不再显示「尚未配置 AI 服务」', async () => {
    mockedApi.get.mockImplementation((url: string) => {
      if (url === '/api/v1/admin/ai/config') {
        return Promise.reject({ response: { status: 500, data: { message: 'Internal server error' } } });
      }
      return Promise.resolve(routeAdminAiGet(url));
    });

    renderPage('/admin/ai');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('加载 AI 配置失败');
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument();
    expect(screen.queryByText(/尚未配置 AI 服务/)).toBeNull();
  });

  it('点重试 → 重新拉配置列表', async () => {
    let fail = true;
    mockedApi.get.mockImplementation((url: string) => {
      if (url === '/api/v1/admin/ai/config') {
        if (fail) {
          fail = false;
          return Promise.reject({ response: { status: 500, data: {} } });
        }
        return Promise.resolve({ data: [] });
      }
      return Promise.resolve(routeAdminAiGet(url));
    });

    renderPage('/admin/ai');
    await screen.findByRole('alert');

    fireEvent.click(screen.getByRole('button', { name: '重试' }));

    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(await screen.findByText(/尚未配置 AI 服务/)).toBeInTheDocument();
  });
});

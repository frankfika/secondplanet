/**
 * AdminDegreesPage — 列表加载失败时的错误态 (P1-1)
 *
 * 之前 API 失败时页面渲染「暂无学习路径，点击新增路径…」——
 * 管理员会以为一个路径都没建, 从而重复创建。
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../../components/auth/Toast';
import { AdminDegreesPage } from './AdminDegreesPage';

const mockApiGet = vi.fn();

vi.mock('../../lib/api', () => ({
  default: {
    get: (...args: unknown[]) => mockApiGet(...args),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('../../lib/aiApi', () => ({
  aiApi: { generate: vi.fn() },
}));

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <AdminDegreesPage />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockApiGet.mockImplementation((url: string) => {
    if (url.includes('/degrees')) return Promise.reject({ response: { status: 500, data: {} } });
    return Promise.resolve({ data: [] });
  });
});

describe('AdminDegreesPage 错误态', () => {
  it('API 失败 → 展示错误态 + 重试按钮, 不再显示「暂无学习路径」', async () => {
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('加载学习路径失败');
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument();
    expect(screen.queryByText(/暂无学习路径/)).toBeNull();
  });

  it('点重试 → 重新拉列表', async () => {
    renderPage();
    await screen.findByRole('alert');

    mockApiGet.mockImplementation((url: string) => {
      if (url.includes('/degrees')) {
        return Promise.resolve({ data: [{ id: 'd1', title: 'AI 工程路径', costType: 'free', price: 0, status: 'published', courses: [] }] });
      }
      return Promise.resolve({ data: [] });
    });

    fireEvent.click(screen.getByRole('button', { name: '重试' }));

    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(await screen.findByText('AI 工程路径')).toBeInTheDocument();
  });

  it('真的没有路径 → 展示空态(不是错误态)', async () => {
    mockApiGet.mockImplementation((url: string) => {
      if (url.includes('/degrees')) return Promise.resolve({ data: [] });
      return Promise.resolve({ data: [] });
    });
    renderPage();

    expect(await screen.findByText(/暂无学习路径/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('P2-3: 「绑定课程」标题与课程搜索框真正关联(label for ↔ input id)', async () => {
    mockApiGet.mockImplementation((url: string) => {
      if (url.includes('/degrees')) return Promise.resolve({ data: [] });
      return Promise.resolve({ data: [] });
    });
    renderPage();

    // 表单默认收起, 先点「新增路径」展开
    fireEvent.click(await screen.findByRole('button', { name: /新增路径/ }));

    const search = await screen.findByLabelText(/绑定课程/);
    expect(search.tagName).toBe('INPUT');
    expect(search).toHaveAttribute('placeholder', '搜索课程标题或讲师...');
  });
});

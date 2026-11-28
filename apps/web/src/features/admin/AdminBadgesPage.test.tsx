/**
 * AdminBadgesPage — 列表加载失败时的错误态 (P1-1)
 *
 * 之前 useQuery 只解构了 data, API 失败时 data 恒为 undefined,
 * 页面直接渲染「暂无徽章」空态 —— 管理员会把网络故障误读成「一个徽章都没建」。
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../../components/auth/Toast';
import { AdminBadgesPage } from './AdminBadgesPage';

const mockGetAll = vi.fn();
const mockApiGet = vi.fn();

vi.mock('../../lib/badgesApi', () => ({
  badgesApi: {
    getAll: (...args: unknown[]) => mockGetAll(...args),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('../../lib/api', () => ({
  default: {
    get: (...args: unknown[]) => mockApiGet(...args),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <AdminBadgesPage />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockApiGet.mockResolvedValue({ data: [] });
});

describe('AdminBadgesPage 错误态', () => {
  it('API 失败 → 展示错误态 + 重试按钮, 不再显示「暂无徽章」', async () => {
    mockGetAll.mockRejectedValue({ response: { status: 500, data: { message: 'Internal server error' } } });
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('加载徽章列表失败');
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument();
    expect(screen.queryByText('暂无徽章')).toBeNull();
  });

  it('点重试 → 重新拉列表; 成功后错误态消失', async () => {
    mockGetAll.mockRejectedValueOnce({ response: { status: 500, data: {} } });
    renderPage();
    await screen.findByRole('alert');

    mockGetAll.mockResolvedValueOnce([
      {
        id: 'b1',
        code: 'first',
        name: '初出茅庐',
        description: '',
        icon: 'award',
        category: 'general',
        criteriaType: 'lessons_completed',
        criteriaValue: 1,
        points: 50,
        isActive: true,
        orderIndex: 0,
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01',
      },
    ]);

    fireEvent.click(screen.getByRole('button', { name: '重试' }));

    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(await screen.findByText('初出茅庐')).toBeInTheDocument();
    expect(mockGetAll).toHaveBeenCalledTimes(2);
  });

  it('真的没有徽章 → 展示空态(不是错误态)', async () => {
    mockGetAll.mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText('暂无徽章')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

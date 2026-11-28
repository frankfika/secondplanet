/**
 * AdminEnterprisePage — 列表加载失败时的错误态 (P1-1)
 *
 * 之前 API 失败时静默显示「暂无企业咨询」——
 * 客服线索可能正躺在后端里, 只是这一次请求挂了。
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../../components/auth/Toast';
import { AdminEnterprisePage } from './AdminEnterprisePage';

const mockApiGet = vi.fn();

vi.mock('../../lib/api', () => ({
  default: {
    get: (...args: unknown[]) => mockApiGet(...args),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('../../lib/cms', () => ({
  useEnum: () => ({ getLabel: (_k: string, fallback: string) => fallback }),
}));

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <AdminEnterprisePage />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

const INQUIRY = {
  id: 'inq-1',
  name: '李四',
  email: 'li@corp.com',
  company: '某某科技',
  teamSize: '10-50',
  topic: '企业培训',
  status: 'pending',
  createdAt: '2026-10-01T00:00:00Z',
};

beforeEach(() => {
  vi.clearAllMocks();
  mockApiGet.mockRejectedValue({ response: { status: 500, data: {} } });
});

describe('AdminEnterprisePage 错误态', () => {
  it('API 失败 → 展示错误态 + 重试按钮, 不再显示「暂无企业咨询」', async () => {
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('加载企业咨询失败');
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument();
    expect(screen.queryByText('暂无企业咨询')).toBeNull();
  });

  it('点重试 → 重新拉列表', async () => {
    renderPage();
    await screen.findByRole('alert');

    mockApiGet.mockResolvedValue({ data: [INQUIRY] });
    fireEvent.click(screen.getByRole('button', { name: '重试' }));

    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(await screen.findByText('某某科技')).toBeInTheDocument();
  });

  it('真的没有咨询 → 展示空态(不是错误态)', async () => {
    mockApiGet.mockResolvedValue({ data: [] });
    renderPage();

    expect(await screen.findByText('暂无企业咨询')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

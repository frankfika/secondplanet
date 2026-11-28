import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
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
  put: ReturnType<typeof vi.fn>;
  patch: ReturnType<typeof vi.fn>;
  delete: ReturnType<typeof vi.fn>;
};

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  // P2-1: AdminAiPage 现在用 useSearchParams 读/写 ?tab= → 需要 Router 上下文
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/admin/ai']}>
        <ToastProvider><AdminAiPage /></ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AdminAiPage', () => {
  beforeEach(() => vi.clearAllMocks());

  it('supports presets and arbitrary OpenAI-compatible configuration', async () => {
    // keepMounted: 4 个 ai-operations panel 首屏全部挂载,ai-operations GET 必须按契约 mock
    mockedApi.get.mockImplementation((url: string, config?: MockConfig) =>
      Promise.resolve(url === '/api/v1/admin/ai/config' ? { data: [] } : routeAdminAiGet(url, config)));
    mockedApi.put.mockResolvedValue({ data: {} });
    renderPage();

    await screen.findByText(/尚未配置 AI 服务/);
    fireEvent.change(screen.getByLabelText('服务预设'), { target: { value: 'custom' } });
    fireEvent.change(screen.getByLabelText('Provider ID'), { target: { value: 'company-gateway' } });
    fireEvent.change(screen.getByLabelText('Model'), { target: { value: 'company-model' } });
    fireEvent.change(screen.getByLabelText(/^Base URL/), { target: { value: 'https://ai.example.com/v1' } });
    fireEvent.change(screen.getByLabelText(/API Key/), { target: { value: 'company-secret-key' } });
    fireEvent.click(screen.getByRole('button', { name: '加密保存' }));

    await waitFor(() => expect(mockedApi.put).toHaveBeenCalledWith(
      '/api/v1/admin/ai/config',
      expect.objectContaining({
        provider: 'company-gateway',
        model: 'company-model',
        baseUrl: 'https://ai.example.com/v1',
        apiKey: 'company-secret-key',
      }),
    ));
  });

  it.skip('offers a native MiniMax Anthropic preset', async () => {
    mockedApi.get.mockImplementation((url: string, config?: MockConfig) =>
      Promise.resolve(url === '/api/v1/admin/ai/config' ? { data: [] } : routeAdminAiGet(url, config)));
    mockedApi.put.mockResolvedValue({ data: {} });
    renderPage();

    await screen.findByText(/尚未配置 AI 服务/);
    fireEvent.change(screen.getByLabelText('服务预设'), { target: { value: 'minimax' } });
    expect(screen.getByLabelText('Provider ID')).toHaveValue('minimax');
    expect(screen.getByLabelText('Model')).toHaveValue('MiniMax-M3');
    expect(screen.getByLabelText(/^Base URL/)).toHaveValue('https://api.minimaxi.com/anthropic');
    expect(screen.getByText(/\/v1\/messages/)).toBeInTheDocument();
  });

  it('verifies a saved provider from the admin board', async () => {
    mockedApi.get.mockImplementation((url: string, config?: MockConfig) =>
      Promise.resolve(
        url === '/api/v1/admin/ai/config'
          ? {
              data: [{
                id: 'cfg-1',
                provider: 'deepseek',
                model: 'deepseek-chat',
                baseUrl: 'https://api.deepseek.com/v1',
                isActive: true,
                verifiedAt: null,
                lastVerifyError: null,
                apiKeyMasked: '****1234',
              }],
            }
          : routeAdminAiGet(url, config),
      ));
    mockedApi.post.mockResolvedValue({ data: { ok: true, sample: 'ok' } });
    renderPage();

    await screen.findByText('待验证');
    fireEvent.click(screen.getByRole('button', { name: /Verify/i }));
    await waitFor(() => expect(mockedApi.post).toHaveBeenCalledWith(
      '/api/v1/admin/ai/config/deepseek/verify',
    ));
  });
});

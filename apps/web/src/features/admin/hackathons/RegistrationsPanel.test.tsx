import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../../components/auth/Toast';
import { RegistrationsPanel } from './RegistrationsPanel';
import { adminHackathonsApi, type AdminRegistration } from './types';

vi.mock('../../../lib/hackathonsApi', () => ({
  hackathonsApi: {
    getRegistrations: vi.fn(),
    getRegistrationSummary: vi.fn(),
    getRegistrationAttachmentUrl: vi.fn(),
  },
}));

const registration: AdminRegistration = {
  id: 'r1',
  hackathonId: 'h1',
  userId: 'u1',
  user: { name: 'Ada', email: 'ada@example.com' },
  registeredAt: '2026-10-01T00:00:00Z',
  reviewStatus: 'pending',
  answers: { motivation: 'Build useful AI' },
  formSnapshot: [{ id: 'motivation', label: '参赛动机', type: 'textarea', required: true }],
};

function renderPanel(client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })) {
  return render(<QueryClientProvider client={client}><ToastProvider><RegistrationsPanel hackathonId="h1" /></ToastProvider></QueryClientProvider>);
}

describe('RegistrationsPanel', () => {
  beforeEach(() => {
    vi.mocked(adminHackathonsApi.getRegistrations).mockReset();
    vi.mocked(adminHackathonsApi.getRegistrationSummary).mockReset().mockResolvedValue({
      total: 120, active: 100, cancelled: 20,
    });
  });

  it('reads paginated results, displays snapshot answers without review controls', async () => {
    vi.mocked(adminHackathonsApi.getRegistrations).mockResolvedValue({ items: [registration] });
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: '查看报名详情' }));
    expect(screen.getByText('参赛动机')).toBeInTheDocument();
    expect(screen.getByText('Build useful AI')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '通过报名' })).not.toBeInTheDocument();
  });
  it('uses the filtered result count for pagination while preserving activity-wide statistics', async () => {
    vi.mocked(adminHackathonsApi.getRegistrations).mockImplementation(async (_, options) => ({
      items: [registration],
      total: options?.search ? 1 : 120,
    }));
    renderPanel();
    expect(await screen.findByText('第 1 / 3 页 · 共 120 条')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('搜索报名人'), { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: '搜索' }));
    await screen.findByText('报名名单 (共 1 条)');
    expect(screen.queryByRole('button', { name: '下一页' })).not.toBeInTheDocument();
    expect(screen.getByText('100')).toBeInTheDocument();
  });

  it('distinguishes missing attribution data from an explicitly direct registration', async () => {
    vi.mocked(adminHackathonsApi.getRegistrations).mockResolvedValue({
      items: [
        registration,
        { ...registration, id: 'r2', userId: 'u2', invitedBy: null },
        { ...registration, id: 'r3', userId: 'u3', invitedBy: { id: 'inviter1', name: '邀请人甲' } },
      ],
      total: 3,
    });
    renderPanel();
    expect(await screen.findByText('来源待确认')).toBeInTheDocument();
    expect(screen.getByText('直接报名')).toBeInTheDocument();
    expect(screen.getByText('邀请人甲')).toBeInTheDocument();
  });

  it('can retry the independent statistics request after failure', async () => {
    vi.mocked(adminHackathonsApi.getRegistrations).mockResolvedValue({ items: [registration], total: 1 });
    vi.mocked(adminHackathonsApi.getRegistrationSummary).mockRejectedValueOnce(new Error('unavailable'));
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: '重试统计' }));
    await waitFor(() => expect(adminHackathonsApi.getRegistrationSummary).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText('报名统计加载失败')).not.toBeInTheDocument());
  });

  it('returns to the last available page when refreshed results shrink', async () => {
    vi.mocked(adminHackathonsApi.getRegistrations)
      .mockResolvedValueOnce({ items: [registration], total: 51 })
      .mockResolvedValueOnce({ items: [], total: 50 })
      .mockResolvedValue({ items: [registration], total: 50 });
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: '下一页' }));
    await waitFor(() => expect(adminHackathonsApi.getRegistrations).toHaveBeenLastCalledWith('h1', { page: 1, limit: 50 }));
    expect(await screen.findByText('Ada')).toBeInTheDocument();
  });

});

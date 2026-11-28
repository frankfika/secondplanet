/**
 * AdminHackathonsPage — 黑客松删除入口 (P1-2)
 *
 * 之前后台只有「编辑」「取消活动」, 全文件 0 处 DELETE 调用 ——
 * 管理员没法清理「建错了还没人报名」的活动。
 *
 * 后端守卫语义保持不变(不要改后端): 只要存在报名记录(含已取消)/ 队伍 / 作品,
 * DELETE 一律 400, 前端把后端返回的中文原因原样透出。
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../../components/auth/Toast';
import { AdminHackathonsPage } from './AdminHackathonsPage';

const mockGetAll = vi.fn();
const mockDelete = vi.fn();
const mockCreate = vi.fn();
const mockUpdate = vi.fn();

vi.mock('../../lib/hackathonsApi', () => ({
  hackathonsApi: {
    getAll: (...args: unknown[]) => mockGetAll(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
    create: (...args: unknown[]) => mockCreate(...args),
    update: (...args: unknown[]) => mockUpdate(...args),
  },
}));

const HACKATHON = {
  id: 'hack-1',
  title: 'AI Agent 黑客松',
  tagline: '48 小时做一个 Agent',
  description: '活动介绍',
  status: 'upcoming',
  startDate: '2026-12-01T00:00:00.000Z',
  endDate: '2026-12-03T00:00:00.000Z',
  registerDeadline: '2026-11-30T00:00:00.000Z',
  submissionDeadline: '2026-12-02T00:00:00.000Z',
  minTeamSize: 1,
  maxTeamSize: 5,
  location: '线上',
  rules: '',
  submissionRequirements: '',
  prizes: '',
  bannerUrl: '',
  portraitBannerUrl: '',
  allowInvitations: false,
  inviteRewardEnabled: false,
  inviteRewardPoints: 0,
  inviteRewardText: '',
  inviteRewardMaxCount: null,
  registrationMode: 'internal',
  registrationFields: [],
  registrationUrl: '',
  registrationLabel: '',
};

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/admin/hackathons']}>
        <ToastProvider>
          <AdminHackathonsPage />
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetAll.mockResolvedValue([HACKATHON]);
});

describe('AdminHackathonsPage 删除入口', () => {
  it('列表行上有「删除活动」按钮', async () => {
    renderPage();
    const button = await screen.findByRole('button', { name: '删除活动 AI Agent 黑客松' });
    expect(button).toBeInTheDocument();
  });

  it('点删除 → 弹 ConfirmDialog → 确认后调用 hackathonsApi.delete', async () => {
    mockDelete.mockResolvedValue({ message: 'Hackathon deleted' });
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: '删除活动 AI Agent 黑客松' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('确认删除该黑客松?');
    expect(dialog).toHaveTextContent('AI Agent 黑客松');

    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));

    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith('hack-1'));
  });

  it('取消 → 不调用 delete', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: '删除活动 AI Agent 黑客松' }));
    fireEvent.click(await screen.findByRole('button', { name: '取消' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it('后端 400(存在报名记录) → 原样透出中文原因, 弹层关闭', async () => {
    mockDelete.mockRejectedValue({
      response: {
        status: 400,
        data: { message: '已有1 条报名记录(含已取消)的黑客松不能删除; 如需下架请改为取消活动(cancelled)' },
      },
    });
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: '删除活动 AI Agent 黑客松' }));
    fireEvent.click(await screen.findByRole('button', { name: '确认删除' }));

    expect(await screen.findByText(/已有1 条报名记录/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('后端 400 但没带 message → 走中文兜底文案, 不出现英文 axios 串', async () => {
    mockDelete.mockRejectedValue({
      response: { status: 400, data: {} },
      message: 'Request failed with status code 400',
    });
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: '删除活动 AI Agent 黑客松' }));
    fireEvent.click(await screen.findByRole('button', { name: '确认删除' }));

    expect(await screen.findByText('删除黑客松失败，请稍后重试')).toBeInTheDocument();
    expect(screen.queryByText(/Request failed with status code/)).toBeNull();
  });
});

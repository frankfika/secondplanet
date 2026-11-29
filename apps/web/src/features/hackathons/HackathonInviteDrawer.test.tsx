import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HackathonWithDetails } from '@secondplanet/shared-types';
import { ToastProvider } from '../../components/auth/Toast';
import { hackathonsApi, type HackathonInvitationItem } from '../../lib/hackathonsApi';
import { useAuthStore } from '../../stores/authStore';
import { HackathonInviteDrawer } from './HackathonInviteDrawer';

vi.mock('../../lib/hackathonsApi', () => ({
  hackathonsApi: {
    listInvitations: vi.fn(),
    createInvitation: vi.fn(),
    revokeInvitation: vi.fn(),
  },
}));

vi.mock('./HackathonInvitePoster', () => ({
  HackathonInvitePoster: ({
    hackathonTitle,
    inviteUrl,
    inviterName,
  }: {
    hackathonTitle: string;
    inviteUrl: string;
    inviterName: string;
  }) => (
    <div data-testid="invite-poster">
      <span>{hackathonTitle}</span>
      <span>{inviterName}</span>
      <span>{inviteUrl}</span>
    </div>
  ),
}));

const USER = { id: 'u1', email: 'u1@test.dev', name: 'Alice', role: 'student' as const };

const HACKATHON = {
  id: 'h1',
  title: 'AI 黑客松 2026',
  tagline: 'Build something new',
  location: '线上',
  allowInvitations: true,
  inviteRewardEnabled: true,
  inviteRewardPoints: 50,
  inviteRewardMaxCount: 5,
  inviteRewardText: '每成功邀请 1 位好友奖励 50 积分',
} as unknown as HackathonWithDetails;

function makeInvitation(overrides: Partial<HackathonInvitationItem> = {}): HackathonInvitationItem {
  return {
    id: 'inv-1',
    hackathonId: 'h1',
    inviterId: 'u1',
    token: 'tok-link-1',
    inviteeEmail: null,
    inviteeName: null,
    message: null,
    status: 'pending',
    rewardPointsAwarded: 0,
    createdAt: '2026-11-28T00:00:00Z',
    ...overrides,
  };
}

function renderDrawer(open = true, initialTab?: 'link' | 'poster') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/hackathons/h1']}>
          <HackathonInviteDrawer
            hackathon={HACKATHON}
            posterSrc="/poster.jpg"
            dateRange="2026/12/01 – 2026/12/15"
            open={open}
            initialTab={initialTab}
            onClose={vi.fn()}
          />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('HackathonInviteDrawer — 黑客松分享与邀请', () => {
  const writeText = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    useAuthStore.setState({ user: USER });
    writeText.mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
  });

  it('无现有分享链接时自动生成一次专属链接并支持复制与海报切换', async () => {
    vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([]);
    vi.mocked(hackathonsApi.createInvitation).mockResolvedValue(
      makeInvitation({ id: 'inv-link', token: 'tok-auto-1' }),
    );

    renderDrawer();

    await waitFor(() => expect(hackathonsApi.createInvitation).toHaveBeenCalledTimes(1));
    expect(hackathonsApi.createInvitation).toHaveBeenCalledWith('h1', {});

    const input = screen.getByLabelText('邀请链接') as HTMLInputElement;
    await waitFor(() => expect(input.value).toContain('/hackathons/h1?invite=tok-auto-1'));

    fireEvent.click(screen.getByRole('button', { name: '复制链接' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(input.value));

    fireEvent.click(screen.getByRole('tab', { name: '专属邀请海报' }));
    expect(screen.getByTestId('invite-poster')).toHaveTextContent('/hackathons/h1?invite=tok-auto-1');
    expect(screen.getByTestId('invite-poster')).toHaveTextContent('Alice');
  });

  it('自动生成分享链接失败时只调用一次而不死循环，并允许手动重试', async () => {
    vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([]);
    vi.mocked(hackathonsApi.createInvitation)
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce(makeInvitation({ id: 'inv-retry', token: 'tok-retry-1' }));

    renderDrawer();

    expect(await screen.findByText(/专属邀请链接生成失败/)).toBeInTheDocument();
    expect(hackathonsApi.createInvitation).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '重试生成' }));
    const input = screen.getByLabelText('邀请链接') as HTMLInputElement;
    await waitFor(() => expect(input.value).toContain('/hackathons/h1?invite=tok-retry-1'));
    expect(hackathonsApi.createInvitation).toHaveBeenCalledTimes(2);
  });

  it('支持按邮箱发送邀请并撤销待接受的邀请', async () => {
    const linkInvite = makeInvitation({ id: 'inv-link', token: 'tok-link' });
    const emailInvite = makeInvitation({
      id: 'inv-email-1',
      token: 'tok-email-1',
      inviteeEmail: 'bob@example.com',
      inviteeName: 'Bob',
    });
    vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([linkInvite, emailInvite]);
    vi.mocked(hackathonsApi.createInvitation).mockResolvedValue(
      makeInvitation({ id: 'inv-email-2', inviteeEmail: 'carol@example.com' }),
    );
    vi.mocked(hackathonsApi.revokeInvitation).mockResolvedValue(
      makeInvitation({ id: 'inv-email-1', status: 'revoked' }),
    );

    renderDrawer();

    expect(await screen.findByText('Bob')).toBeInTheDocument();
    expect(screen.getByText('bob@example.com')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('friend@example.com'), {
      target: { value: 'carol@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('例如：张三'), {
      target: { value: 'Carol' },
    });
    fireEvent.change(screen.getByPlaceholderText('一起做个有趣的作品吧！'), {
      target: { value: '来组队' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送邀请' }));

    await waitFor(() =>
      expect(hackathonsApi.createInvitation).toHaveBeenCalledWith('h1', {
        inviteeEmail: 'carol@example.com',
        inviteeName: 'Carol',
        message: '来组队',
      }),
    );

    fireEvent.click(screen.getByTitle('撤销邀请'));
    await waitFor(() => expect(hackathonsApi.revokeInvitation).toHaveBeenCalledWith('h1', 'inv-email-1'));
  });

  it('未登录访客仅展示活动基础分享链接与登录引导，不请求私有邀请接口', async () => {
    useAuthStore.setState({ user: null });

    renderDrawer();

    expect(screen.getByText('分享活动链接')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /登录后生成专属邀请海报与追踪链接/ })).toHaveAttribute(
      'href',
      '/auth/login?from=%2Fhackathons%2Fh1',
    );
    const input = screen.getByLabelText('邀请链接') as HTMLInputElement;
    expect(input.value).toMatch(/\/hackathons\/h1$/);
    expect(hackathonsApi.listInvitations).not.toHaveBeenCalled();
    expect(hackathonsApi.createInvitation).not.toHaveBeenCalled();
  });

  it('initialTab="poster" 时打开即落在专属邀请海报 tab', async () => {
    vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([makeInvitation({ token: 'tok-poster' })]);

    renderDrawer(true, 'poster');

    expect(screen.getByRole('tab', { name: '专属邀请海报' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() =>
      expect(screen.getByTestId('invite-poster')).toHaveTextContent('/hackathons/h1?invite=tok-poster'),
    );
  });

  it('邀请记录列表加载失败时显示错误态与重试按钮', async () => {
    vi.mocked(hackathonsApi.listInvitations)
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce([makeInvitation({ id: 'inv-link', token: 'tok-ok' })]);

    renderDrawer();

    expect(await screen.findByText('邀请记录加载失败，请稍后重试。')).toBeInTheDocument();
    expect(hackathonsApi.createInvitation).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    await waitFor(() => expect(hackathonsApi.listInvitations).toHaveBeenCalledTimes(2));
  });
});

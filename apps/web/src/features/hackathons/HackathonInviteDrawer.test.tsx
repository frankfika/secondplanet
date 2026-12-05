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

function renderDrawer(open = true, hackathon = HACKATHON) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/hackathons/h1']}>
          <HackathonInviteDrawer
            hackathon={hackathon}
            open={open}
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

  it('无现有分享链接时自动生成一次专属链接并支持复制', async () => {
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

  it('微信文案包含活动名称、说明及本人邀请码，且没有邮箱表单', async () => {
    vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([makeInvitation()]);
    renderDrawer();
    const text = screen.getByLabelText('微信邀请文案') as HTMLTextAreaElement;
    await waitFor(() => expect(text.value).toContain('?invite=tok-link-1'));
    expect(text.value).toContain(HACKATHON.title);
    expect(text.value).toContain('推荐码：tok-link-1');
    expect(screen.getByLabelText('推荐码')).toHaveValue('tok-link-1');
    expect(text.value).toContain(HACKATHON.tagline);
    expect(screen.queryByPlaceholderText('friend@example.com')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '复制微信邀请文案' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(text.value));
    expect(await screen.findByText('已复制，打开微信粘贴发送')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '复制推荐码' }));
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith('tok-link-1'));
  });

  it('剪贴板失败时展示可手动复制的完整文案', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([makeInvitation()]);
    renderDrawer();
    const text = screen.getByLabelText('微信邀请文案') as HTMLTextAreaElement;
    await waitFor(() => expect(text.value).toContain('?invite=tok-link-1'));
    fireEvent.click(screen.getByRole('button', { name: '复制微信邀请文案' }));
    expect(await screen.findByText('自动复制失败，文案已选中，请手动复制后在微信粘贴。')).toBeInTheDocument();
    expect(text.selectionStart).toBe(0);
    expect(text.selectionEnd).toBe(text.value.length);
  });

  it('邀请未开启时提供普通活动文案，登录用户不会等待不存在的邀请码', async () => {
    renderDrawer(true, { ...HACKATHON, allowInvitations: false });
    const text = screen.getByLabelText('微信邀请文案') as HTMLTextAreaElement;
    expect(text.value).toContain('/hackathons/h1');
    expect(text.value).not.toContain('?invite=');
    expect(screen.queryByText(/专属/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '复制微信邀请文案' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(text.value));
    expect(hackathonsApi.createInvitation).not.toHaveBeenCalled();
  });

  it('未登录访客先登录生成专属文案，不复制裸链接', async () => {
    useAuthStore.setState({ user: null });

    renderDrawer();

    expect(screen.getByRole('button', { name: '复制微信邀请文案' })).toBeDisabled();
    expect(screen.getByRole('link', { name: /登录后生成专属邀请链接与报名追踪/ })).toHaveAttribute(
      'href',
      '/auth/login?from=%2Fhackathons%2Fh1',
    );
    const input = screen.getByLabelText('邀请链接') as HTMLInputElement;
    expect(input.value).toBe('');
    expect(hackathonsApi.listInvitations).not.toHaveBeenCalled();
    expect(hackathonsApi.createInvitation).not.toHaveBeenCalled();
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
  it('counts anonymized accepted invitees once and exposes QQ sharing with environment guidance', async () => {
    vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([
      makeInvitation(),
      makeInvitation({ id: 'accepted-1', status: 'accepted', inviteeKey: 'anon-1', rewardPointsAwarded: 50 }),
      makeInvitation({ id: 'accepted-duplicate', status: 'accepted', inviteeKey: 'anon-1' }),
      makeInvitation({ id: 'accepted-2', status: 'accepted', inviteeKey: 'anon-2', rewardPointsAwarded: 50 }),
    ]);
    renderDrawer();
    expect(await screen.findByText('已接受邀请 2 人 · 净获得 100 积分')).toBeInTheDocument();
    expect(screen.getByText(/当前非微信环境/)).toBeInTheDocument();
    const qq = screen.getByRole('link', { name: '分享到 QQ' });
    expect(new URL(qq.getAttribute('href')!).searchParams.get('url')).toContain('invite=tok-link-1');
    expect(screen.getByRole('link', { name: '分享到 QQ 空间' })).toBeInTheDocument();
  });

});

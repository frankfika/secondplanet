import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../../components/auth/Toast';
import { hackathonsApi, type HackathonInvitationItem } from '../../../lib/hackathonsApi';
import { InvitationsPanel } from './InvitationsPanel';

vi.mock('../../../lib/hackathonsApi', () => ({
  hackathonsApi: {
    listInvitations: vi.fn(),
    update: vi.fn(),
    createInvitation: vi.fn(),
    revokeInvitation: vi.fn(),
  },
}));

const sampleInvitation: HackathonInvitationItem = {
  id: 'inv-1',
  hackathonId: 'h1',
  inviterId: 'u1',
  token: 'tok-admin-1',
  inviteeEmail: 'bob@example.com',
  inviteeName: 'Bob',
  message: '欢迎参会',
  status: 'pending',
  rewardPointsAwarded: 0,
  createdAt: '2026-11-28T00:00:00Z',
  inviter: { id: 'u1', name: '管理员' },
};

function renderPanel(props: Partial<Parameters<typeof InvitationsPanel>[0]> = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <InvitationsPanel
          hackathonId="h1"
          hackathonTitle="测试黑客松"
          allowInvitations
          inviteRewardEnabled={false}
          inviteRewardPoints={0}
          inviteRewardText=""
          inviteRewardMaxCount={null}
          {...props}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('InvitationsPanel — 后台黑客松邀请配置与分享', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockResolvedValue(undefined) } });
  });

  it('保存邀请开关与积分激励配置时透传完整字段', async () => {
    vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([]);
    const saved = { id: 'h1', allowInvitations: true, inviteRewardEnabled: true };
    vi.mocked(hackathonsApi.update).mockResolvedValue(saved as never);
    const onConfigSaved = vi.fn();

    renderPanel({ allowInvitations: false, onConfigSaved });

    fireEvent.click(screen.getByLabelText(/开启人员邀请功能/));
    fireEvent.click(screen.getByLabelText(/开启邀请激励奖励/));
    fireEvent.change(screen.getByLabelText(/每位好友报名成功即时奖励积分/), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText(/单人奖励人数上限/), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/奖励说明文案/), { target: { value: '邀友拿积分' } });

    expect(screen.queryByRole('button', { name: '生成专属邀请链接' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '保存邀请设置' }));

    await waitFor(() =>
      expect(hackathonsApi.update).toHaveBeenCalledWith('h1', {
        allowInvitations: true,
        inviteRewardEnabled: true,
        inviteRewardPoints: 50,
        inviteRewardMaxCount: 10,
        inviteRewardText: '邀友拿积分',
      }),
    );
    await waitFor(() => expect(onConfigSaved).toHaveBeenCalledWith(saved));
  });

  afterEach(() => vi.restoreAllMocks());

  it('生成专属链接并复制带邀请码的微信文案', async () => {
    vi.mocked(hackathonsApi.createInvitation).mockResolvedValue({ ...sampleInvitation, inviteeEmail: null });

    renderPanel();
    expect(screen.queryByPlaceholderText('name@example.com')).toBeNull();
    expect(screen.queryByRole('button', { name: '发送邀请' })).toBeNull();
    expect(screen.queryByRole('button', { name: '复制微信邀请文案' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '生成专属邀请链接' }));
    await screen.findByRole('button', { name: '复制微信邀请文案' });
    expect(hackathonsApi.createInvitation).toHaveBeenCalledWith('h1', {});
    fireEvent.click(screen.getByRole('button', { name: '复制微信邀请文案' }));
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      expect.stringContaining('「测试黑客松」'),
    ));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      expect.stringContaining('/hackathons/h1?invite=tok-admin-1\n推荐码：tok-admin-1'),
    );
  });

  it('生成失败时保持无法复制，避免把裸链接当作专属邀请', async () => {
    vi.mocked(hackathonsApi.createInvitation).mockRejectedValue(new Error('failed'));
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: '生成专属邀请链接' }));
    await screen.findByText('专属链接生成失败，请重试');
    expect(screen.queryByRole('button', { name: '复制微信邀请文案' })).toBeNull();
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
  });

  it('本组件只管配置与分享 —— 不再渲染邀请记录表格', async () => {
    vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([sampleInvitation]);

    renderPanel();

    // 记录表格已抽到 InvitationRecords(见 InvitationRecords.test.tsx),
    // 编辑器页不应该再混着出现「受邀人」表格。
    await waitFor(() => expect(hackathonsApi.listInvitations).not.toHaveBeenCalled());
    expect(screen.queryByText(/全部邀请记录/)).toBeNull();
    expect(screen.queryByText('Bob')).toBeNull();
  });
});

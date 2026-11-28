import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

describe('InvitationsPanel — 后台黑客松邀请管理', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('保存邀请开关与积分激励配置时透传完整字段', async () => {
    vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([]);
    vi.mocked(hackathonsApi.update).mockResolvedValue({} as never);

    renderPanel({ allowInvitations: false });

    fireEvent.click(screen.getByLabelText(/开启人员邀请功能/));
    fireEvent.click(screen.getByLabelText(/开启邀请激励奖励/));
    fireEvent.change(screen.getByLabelText(/每成功邀请 1 人奖励积分/), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText(/单人奖励人数上限/), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/奖励说明文案/), { target: { value: '邀友拿积分' } });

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
  });

  it('支持生成通用邀请链接、发送邮箱邀请与撤销记录', async () => {
    vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([sampleInvitation]);
    vi.mocked(hackathonsApi.createInvitation).mockResolvedValue(sampleInvitation);
    vi.mocked(hackathonsApi.revokeInvitation).mockResolvedValue({
      ...sampleInvitation,
      status: 'revoked',
    });

    renderPanel();

    expect(await screen.findByText('Bob')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '生成通用邀请链接' }));
    await waitFor(() => expect(hackathonsApi.createInvitation).toHaveBeenCalledWith('h1', {}));

    fireEvent.change(screen.getByPlaceholderText('name@example.com'), {
      target: { value: 'alice@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('可选'), { target: { value: 'Alice' } });
    fireEvent.change(screen.getByPlaceholderText('欢迎参加本次黑客松'), {
      target: { value: '来试试' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送邀请' }));

    await waitFor(() =>
      expect(hackathonsApi.createInvitation).toHaveBeenCalledWith('h1', {
        inviteeEmail: 'alice@example.com',
        inviteeName: 'Alice',
        message: '来试试',
      }),
    );

    fireEvent.click(screen.getByTitle('撤销邀请'));
    await waitFor(() => expect(hackathonsApi.revokeInvitation).toHaveBeenCalledWith('h1', 'inv-1'));
  });

  it('邀请列表加载失败时显示错误状态与重试按钮', async () => {
    vi.mocked(hackathonsApi.listInvitations)
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce([sampleInvitation]);

    renderPanel();

    expect(await screen.findByText('邀请记录加载失败')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByText('Bob')).toBeInTheDocument();
  });
});

/**
 * RegistrationFlow —— 报名成功后的「邀请好友」区块
 *
 * 关注:
 *   - 成功态渲染专属分享链接(带本人 invite token)与复制按钮
 *   - 「一键可得」: 没有通用链接时自动创建, 且恰好一次
 *   - 「二维码海报」入口回调详情页已挂载的邀请抽屉
 *   - allowInvitations 关闭时不渲染该区块
 */
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { HackathonWithDetails } from '@secondplanet/shared-types';
import { ToastProvider } from '../../components/auth/Toast';
import { hackathonsApi, type HackathonInvitationItem } from '../../lib/hackathonsApi';
import { useAuthStore } from '../../stores/authStore';
import { RegistrationFlow } from './RegistrationFlow';
import { HackathonInviteDrawer } from './HackathonInviteDrawer';

vi.mock('../../lib/hackathonsApi', () => ({
  hackathonsApi: {
    getMyRegistration: vi.fn(),
    cancelRegistration: vi.fn(),
    listInvitations: vi.fn(),
    createInvitation: vi.fn(),
  },
}));

vi.mock('./HackathonInvitePoster', () => ({
  HackathonInvitePoster: ({ inviteUrl }: { inviteUrl: string }) => (
    <div data-testid="invite-poster">{inviteUrl}</div>
  ),
}));

const USER = { id: 'u1', email: 'u1@test.dev', name: 'Alice', role: 'student' as const };

function makeHackathon(overrides: Partial<HackathonWithDetails> = {}): HackathonWithDetails {
  return {
    id: 'h1',
    title: 'AI 黑客松 2026',
    tagline: 'Build something new',
    location: '线上',
    status: 'active',
    startDate: '2026-12-01T00:00:00Z',
    endDate: '2026-12-15T00:00:00Z',
    registrationFields: [],
    allowInvitations: true,
    inviteRewardEnabled: true,
    inviteRewardPoints: 50,
    ...overrides,
  } as unknown as HackathonWithDetails;
}

function makeInvitation(overrides: Partial<HackathonInvitationItem> = {}): HackathonInvitationItem {
  return {
    id: 'inv-1',
    hackathonId: 'h1',
    inviterId: 'u1',
    token: 'tok-share-1',
    inviteeEmail: null,
    inviteeName: null,
    message: null,
    status: 'pending',
    rewardPointsAwarded: 0,
    createdAt: '2026-11-28T00:00:00Z',
    ...overrides,
  };
}

const REGISTRATION = {
  id: 'reg-1',
  hackathonId: 'h1',
  userId: 'u1',
  status: 'approved',
  registeredAt: '2026-11-28T00:00:00Z',
  reviewStatus: 'approved',
  answers: {},
  formSnapshot: [],
};

function renderFlow(hackathon: HackathonWithDetails, onOpenShareCode: () => void = vi.fn()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const ui: ReactNode = (
    <RegistrationFlow
      hackathon={hackathon}
      open={false}
      onOpenChange={vi.fn()}
      onOpenParticipation={vi.fn()}
      onOpenShareCode={onOpenShareCode}
    />
  );
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/hackathons/h1']}>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

function renderBlockAndDrawer(hackathon: HackathonWithDetails) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const ui: ReactNode = (
    <>
      <RegistrationFlow
        hackathon={hackathon}
        open={false}
        onOpenChange={vi.fn()}
        onOpenParticipation={vi.fn()}
        onOpenShareCode={vi.fn()}
      />
      <HackathonInviteDrawer
        hackathon={hackathon}
        posterSrc="/poster.jpg"
        dateRange="12/1 – 12/15"
        open
        onClose={vi.fn()}
      />
    </>
  );
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/hackathons/h1']}>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('RegistrationFlow — 报名成功后的邀请好友区块', () => {
  const writeText = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    useAuthStore.setState({ user: USER });
    writeText.mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    vi.mocked(hackathonsApi.getMyRegistration).mockResolvedValue(REGISTRATION as never);
  });

  it('渲染邀请好友区块并展示带 invite token 的专属分享链接', async () => {
    vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([makeInvitation()]);
    vi.mocked(hackathonsApi.createInvitation).mockResolvedValue(makeInvitation());

    renderFlow(makeHackathon());

    expect(await screen.findByText('邀请好友')).toBeInTheDocument();
    const input = (await screen.findByLabelText('专属邀请链接')) as HTMLInputElement;
    await waitFor(() => expect(input.value).toContain('/hackathons/h1?invite=tok-share-1'));
  });

  it('没有既有链接时自动创建一次专属链接(无需用户点击)', async () => {
    vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([]);
    vi.mocked(hackathonsApi.createInvitation).mockResolvedValue(
      makeInvitation({ id: 'inv-auto', token: 'tok-auto-1' }),
    );

    renderFlow(makeHackathon());

    await waitFor(() => expect(hackathonsApi.createInvitation).toHaveBeenCalledTimes(1));
    expect(hackathonsApi.createInvitation).toHaveBeenCalledWith('h1', {});

    const input = screen.getByLabelText('专属邀请链接') as HTMLInputElement;
    await waitFor(() => expect(input.value).toContain('/hackathons/h1?invite=tok-auto-1'));

    // 「一键可得」回归锁: 不应因为缓存刷新而重复创建
    await waitFor(() => expect(hackathonsApi.listInvitations).toHaveBeenCalled());
    expect(hackathonsApi.createInvitation).toHaveBeenCalledTimes(1);
  });

  it('点击复制把带 token 的完整链接写入剪贴板', async () => {
    vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([makeInvitation()]);
    vi.mocked(hackathonsApi.createInvitation).mockResolvedValue(makeInvitation());

    renderFlow(makeHackathon());

    const input = (await screen.findByLabelText('专属邀请链接')) as HTMLInputElement;
    await waitFor(() => expect(input.value).toContain('invite=tok-share-1'));

    fireEvent.click(screen.getByRole('button', { name: '复制' }));

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('/hackathons/h1?invite=tok-share-1'));
  });

  it('二维码海报入口打开详情页已挂载的邀请抽屉', async () => {
    vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([makeInvitation()]);
    vi.mocked(hackathonsApi.createInvitation).mockResolvedValue(makeInvitation());
    const onOpenShareCode = vi.fn();

    renderFlow(makeHackathon(), onOpenShareCode);

    fireEvent.click(await screen.findByRole('button', { name: '二维码海报' }));

    expect(onOpenShareCode).toHaveBeenCalledTimes(1);
  });

  it('未开启邀请功能(allowInvitations=false)时不渲染邀请好友区块', async () => {
    vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([]);
    vi.mocked(hackathonsApi.createInvitation).mockResolvedValue(makeInvitation());

    renderFlow(makeHackathon({ allowInvitations: false }));

    await screen.findByText('已拿到入场票');
    expect(screen.queryByText('邀请好友')).toBeNull();
    expect(screen.queryByLabelText('专属邀请链接')).toBeNull();
    expect(hackathonsApi.createInvitation).not.toHaveBeenCalled();
  });

  it('活动已取消时不渲染邀请好友区块', async () => {
    vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([]);
    vi.mocked(hackathonsApi.createInvitation).mockResolvedValue(makeInvitation());

    renderFlow(makeHackathon({ status: 'cancelled' }));

    await screen.findByText('已拿到入场票');
    expect(screen.queryByText('邀请好友')).toBeNull();
    expect(hackathonsApi.createInvitation).not.toHaveBeenCalled();
  });

  it('抽屉与报名区块同时存在时,「一键可得」只创建一次链接', async () => {
    vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([]);
    vi.mocked(hackathonsApi.createInvitation).mockResolvedValue(
      makeInvitation({ id: 'inv-shared', token: 'tok-shared-1' }),
    );

    renderBlockAndDrawer(makeHackathon());

    await waitFor(() => expect(hackathonsApi.createInvitation).toHaveBeenCalledTimes(1));
    expect(hackathonsApi.createInvitation).toHaveBeenCalledWith('h1', {});
    await waitFor(() => expect(hackathonsApi.createInvitation).toHaveBeenCalledTimes(1));
  });

  it('链接生成失败时给出错误提示与重试入口', async () => {
    vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([]);
    vi.mocked(hackathonsApi.createInvitation)
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce(makeInvitation({ id: 'inv-retry', token: 'tok-retry-1' }));

    renderFlow(makeHackathon());

    expect(await screen.findByText(/专属邀请链接生成失败/)).toBeInTheDocument();
    expect(hackathonsApi.createInvitation).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '重试生成' }));

    const input = screen.getByLabelText('专属邀请链接') as HTMLInputElement;
    await waitFor(() => expect(input.value).toContain('/hackathons/h1?invite=tok-retry-1'));
    expect(hackathonsApi.createInvitation).toHaveBeenCalledTimes(2);
  });
});

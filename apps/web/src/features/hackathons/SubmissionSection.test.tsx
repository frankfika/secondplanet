/**
 * SubmissionSection — 队伍归属竞态回归 (F-29)
 *
 * 背景(数据错乱级缺陷):
 *   后端 createSubmission 只在「传了 teamId」时校验队伍成员关系, 不传就一律当成个人作品
 *   (apps/api/src/modules/hackathons/hackathons.service.ts createSubmission)。
 *   而前端 SubmissionSection 的队伍列表是异步查询 —— 队伍列表尚未返回(或查询失败)时点
 *   「新建草稿」保存, 作品会**静默**变成个人作品: 队友拿不到获奖证书, 界面零提示。
 *
 * 本文件锁住三件事:
 *   ① 队伍信息未落定 → 「新建草稿」禁用 + 明确提示, 点击不产生任何创建请求;
 *   ② 队伍信息查询失败 → 同样禁用 + 错误提示 + 可重试, 依旧不产生创建请求;
 *   ③ 归属一旦确定 → 队伍作品带 teamId, 个人作品才不带(语义不能反)。
 */
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../../components/auth/Toast';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { useAuthStore } from '../../stores/authStore';
import { resolveTeamBinding, SubmissionSection } from './SubmissionSection';

vi.mock('../../lib/hackathonsApi', () => ({
  hackathonsApi: {
    register: vi.fn(),
    cancelRegistration: vi.fn(),
    getMyRegistration: vi.fn(),
    getTeams: vi.fn(),
    createTeam: vi.fn(),
    joinTeam: vi.fn(),
    leaveTeam: vi.fn(),
    getMySubmissions: vi.fn(),
    createSubmission: vi.fn(),
    updateSubmission: vi.fn(),
    getSubmissionAttachmentUrl: vi.fn(),
    getRegistrationAttachmentUrl: vi.fn(),
  },
}));

vi.mock('../../lib/uploadsApi', () => ({
  uploadsApi: { upload: vi.fn() },
}));

const USER = { id: 'u1', email: 'u1@test.dev', name: 'User One', role: 'student' as const };
const FUTURE = '2099-01-01T00:00:00Z';
const PAST = '2020-01-01T00:00:00Z';

/** 自己的队伍(成员身份) */
const MY_TEAM = {
  id: 't1',
  hackathonId: 'h1',
  name: 'Alpha',
  captainId: 'u2',
  createdAt: PAST,
  members: [{ id: 'm1', teamId: 't1', userId: 'u1', role: 'member' }],
};

function renderWithProviders(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrap = (node: ReactNode) => (
    <ToastProvider>
      <QueryClientProvider client={client}>{node}</QueryClientProvider>
    </ToastProvider>
  );
  const view = render(wrap(ui));
  return { ...view, rerender: (node: ReactNode) => view.rerender(wrap(node)) };
}

/** 填完表单并提交 —— 只关心「有没有把请求发出去」 */
function fillAndSubmit() {
  fireEvent.change(screen.getByLabelText(/作品标题/), { target: { value: 'Race Demo' } });
  fireEvent.change(screen.getByLabelText(/作品介绍/), { target: { value: 'Race desc' } });
  fireEvent.submit(screen.getByRole('button', { name: '保存草稿' }).closest('form')!);
}

beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.setState({ user: USER });
  vi.mocked(hackathonsApi.getMyRegistration).mockResolvedValue(null);
  vi.mocked(hackathonsApi.getMySubmissions).mockResolvedValue([] as never);
  vi.mocked(hackathonsApi.createSubmission).mockResolvedValue({} as never);
});

describe('resolveTeamBinding — 队伍归属判定', () => {
  it('宿主直接给了 teamId 时归属已确定, 不查队伍列表', () => {
    expect(
      resolveTeamBinding({ hostTeamId: 't9', teamInfoPending: true, teamInfoFailed: true }),
    ).toEqual({ status: 'resolved', teamId: 't9' });
  });

  it('队伍列表在途 → 归属未知', () => {
    expect(resolveTeamBinding({ teamInfoPending: true, teamInfoFailed: false })).toEqual({
      status: 'pending',
    });
  });

  it('队伍列表失败 → 归属未知(失败优先于在途)', () => {
    expect(resolveTeamBinding({ teamInfoPending: true, teamInfoFailed: true })).toEqual({
      status: 'failed',
    });
  });

  it('归属已确定但没有队伍 → 个人作品(teamId 为空)', () => {
    expect(resolveTeamBinding({ teamInfoPending: false, teamInfoFailed: false })).toEqual({
      status: 'resolved',
      teamId: undefined,
    });
  });
});

describe('SubmissionSection — 队伍列表未返回时新建作品', () => {
  it('队伍列表还在途: 新建草稿禁用 + 提示加载中, 点击不发任何创建请求', async () => {
    // 队伍列表查询永远不返回 —— 模拟「列表还没回来」
    vi.mocked(hackathonsApi.getTeams).mockImplementation(() => new Promise(() => {}));

    renderWithProviders(<SubmissionSection hackathonId="h1" deadline={FUTURE} />);

    expect(await screen.findByText('还没有作品草稿。')).toBeInTheDocument();

    const newDraft = screen.getByRole('button', { name: /新建草稿/ });
    expect(newDraft, '队伍归属未知时不允许新建作品').toBeDisabled();
    expect(screen.getByText(/正在加载队伍信息/)).toBeInTheDocument();

    // 点击被禁用的按钮: 编辑器不打开, 也不会有任何创建请求
    fireEvent.click(newDraft);
    expect(screen.queryByLabelText(/作品标题/)).toBeNull();
    expect(hackathonsApi.createSubmission).not.toHaveBeenCalled();
  });

  it('队伍列表查询失败: 新建草稿禁用 + 错误提示 + 可重试, 点击不发任何创建请求', async () => {
    vi.mocked(hackathonsApi.getTeams).mockRejectedValue(new Error('network down'));

    renderWithProviders(<SubmissionSection hackathonId="h1" deadline={FUTURE} />);

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('队伍信息加载失败'),
    );
    const newDraft = screen.getByRole('button', { name: /新建草稿/ });
    expect(newDraft).toBeDisabled();

    fireEvent.click(newDraft);
    expect(screen.queryByLabelText(/作品标题/)).toBeNull();
    expect(hackathonsApi.createSubmission).not.toHaveBeenCalled();

    // 失败态必须给一条可执行的下一步(重试), 而不是死路
    const retry = screen.getByRole('button', { name: /重新加载队伍信息/ });
    expect(retry).toBeInTheDocument();
  });

  it('编辑器已打开后队伍归属变得未知: 保存被拦下, 不发缺 teamId 的请求', async () => {
    // 先给 teamId → 归属已知, 按钮可用, 编辑器能打开
    vi.mocked(hackathonsApi.getTeams).mockResolvedValue([MY_TEAM] as never);
    const { rerender } = renderWithProviders(
      <SubmissionSection hackathonId="h1" deadline={FUTURE} teamId="t1" />,
    );

    fireEvent.click(await screen.findByRole('button', { name: /新建草稿/ }));
    expect(screen.getByLabelText(/作品标题/)).toBeInTheDocument();

    // 宿主撤掉 teamId(队伍归属重新变成未知) → 保存必须被拦下
    vi.mocked(hackathonsApi.getTeams).mockImplementation(() => new Promise(() => {}));
    rerender(<SubmissionSection hackathonId="h1" deadline={FUTURE} />);

    fillAndSubmit();

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('无法确认作品归属'),
    );
    expect(hackathonsApi.createSubmission).not.toHaveBeenCalled();
  });
});

describe('SubmissionSection — 归属确定后的 teamId 语义', () => {
  it('用户有队伍: 新建作品带 teamId(队伍作品, 队友可拿证书)', async () => {
    vi.mocked(hackathonsApi.getTeams).mockResolvedValue([MY_TEAM] as never);

    renderWithProviders(<SubmissionSection hackathonId="h1" deadline={FUTURE} />);

    const newDraft = await screen.findByRole('button', { name: /新建草稿/ });
    await waitFor(() => expect(newDraft).toBeEnabled());
    fireEvent.click(newDraft);

    fillAndSubmit();

    await waitFor(() =>
      expect(hackathonsApi.createSubmission).toHaveBeenCalledWith(
        'h1',
        expect.objectContaining({ title: 'Race Demo', teamId: 't1' }),
      ),
    );
  });

  it('用户没有队伍: 新建作品不带 teamId(个人作品, 语义正确)', async () => {
    vi.mocked(hackathonsApi.getTeams).mockResolvedValue([] as never);

    renderWithProviders(<SubmissionSection hackathonId="h1" deadline={FUTURE} />);

    const newDraft = await screen.findByRole('button', { name: /新建草稿/ });
    await waitFor(() => expect(newDraft).toBeEnabled());
    fireEvent.click(newDraft);

    fillAndSubmit();

    await waitFor(() => expect(hackathonsApi.createSubmission).toHaveBeenCalledTimes(1));
    const [, payload] = vi.mocked(hackathonsApi.createSubmission).mock.calls[0];
    expect(payload).not.toHaveProperty('teamId');
  });

  it('宿主传入 teamId 时不查队伍列表, 保存直接带上该 teamId', async () => {
    renderWithProviders(<SubmissionSection hackathonId="h1" deadline={FUTURE} teamId="t-host" />);

    const newDraft = await screen.findByRole('button', { name: /新建草稿/ });
    expect(newDraft).toBeEnabled();
    expect(hackathonsApi.getTeams).not.toHaveBeenCalled();
    fireEvent.click(newDraft);

    fillAndSubmit();

    await waitFor(() =>
      expect(hackathonsApi.createSubmission).toHaveBeenCalledWith(
        'h1',
        expect.objectContaining({ title: 'Race Demo', teamId: 't-host' }),
      ),
    );
  });
});

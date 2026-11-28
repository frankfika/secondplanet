/**
 * HackathonDetailPage — 组队入口门禁测试
 *
 * 组队 section 挂在详情页,门禁是「报名审核通过(approved)」:
 * 未报名 / 待审核 / 被拒 都看不到入口;已通过才能建队或入队。
 */
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { HackathonWithDetails } from '@secondplanet/shared-types';
import { ToastProvider } from '../../components/auth/Toast';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { useAuthStore } from '../../stores/authStore';
import { HackathonDetailPage } from './HackathonDetailPage';

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    useParams: () => ({ id: 'h1' }),
    useSearchParams: () => [new URLSearchParams(), vi.fn()],
  };
});

vi.mock('../../lib/hackathonsApi', () => ({
  hackathonsApi: {
    getById: vi.fn(),
    getAnnouncements: vi.fn(),
    getMyRegistration: vi.fn(),
    getTeams: vi.fn(),
    getMySubmissions: vi.fn(),
    createTeam: vi.fn(),
    joinTeam: vi.fn(),
    leaveTeam: vi.fn(),
    createSubmission: vi.fn(),
    updateSubmission: vi.fn(),
    getSubmissionAttachmentUrl: vi.fn(),
    getRegistrationAttachmentUrl: vi.fn(),
  },
}));

vi.mock('../../lib/cms', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    useI18n: () => ({
      locale: 'zh-CN',
      isError: false,
      error: null,
      t: (_key: string, fallback?: string) => fallback ?? _key,
    }),
  };
});

vi.mock('../../components/Seo', () => ({ Seo: () => null }));

const USER = { id: 'u1', email: 'u1@test.dev', name: 'User One', role: 'student' as const };

const HACKATHON = {
  id: 'h1',
  title: '测试黑客松',
  description: '一场用于测试的黑客松',
  status: 'active',
  startDate: '2020-01-01T00:00:00Z',
  endDate: '2099-01-01T00:00:00Z',
  submissionDeadline: '2099-01-01T00:00:00Z',
  registrationMode: 'internal',
  registrationFields: [],
  minTeamSize: 1,
  maxTeamSize: 5,
  allowInvitations: false,
} as unknown as HackathonWithDetails;

function registration(reviewStatus: 'pending' | 'approved' | 'rejected') {
  return {
    id: 'r1',
    hackathonId: 'h1',
    userId: 'u1',
    status: 'registered',
    registeredAt: '2020-01-01T00:00:00Z',
    reviewStatus,
    formSnapshot: [],
    answers: {},
  };
}

function renderWithProviders(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <ToastProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter>{ui}</MemoryRouter>
      </QueryClientProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.setState({ user: USER });
  vi.mocked(hackathonsApi.getById).mockResolvedValue(HACKATHON);
  vi.mocked(hackathonsApi.getAnnouncements).mockResolvedValue([] as never);
  vi.mocked(hackathonsApi.getTeams).mockResolvedValue([] as never);
  vi.mocked(hackathonsApi.getMySubmissions).mockResolvedValue([] as never);
});

describe('HackathonDetailPage 组队入口', () => {
  it('未报名时看不到组队入口', async () => {
    vi.mocked(hackathonsApi.getMyRegistration).mockResolvedValue(null);

    renderWithProviders(<HackathonDetailPage />);

    expect(await screen.findByRole('heading', { name: '测试黑客松' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '我的队伍' })).toBeNull();
    expect(screen.queryByRole('button', { name: /创建队伍/ })).toBeNull();
    expect(screen.queryByRole('heading', { name: '我的作品' })).toBeNull();
  });

  it('报名待审核时看不到组队入口', async () => {
    vi.mocked(hackathonsApi.getMyRegistration).mockResolvedValue(registration('pending') as never);

    renderWithProviders(<HackathonDetailPage />);

    await screen.findByRole('heading', { name: '测试黑客松' });
    expect(screen.queryByRole('heading', { name: '我的队伍' })).toBeNull();
    expect(screen.queryByRole('button', { name: /创建队伍/ })).toBeNull();
  });

  it('报名被拒时看不到组队入口', async () => {
    vi.mocked(hackathonsApi.getMyRegistration).mockResolvedValue(registration('rejected') as never);

    renderWithProviders(<HackathonDetailPage />);

    await screen.findByRole('heading', { name: '测试黑客松' });
    expect(screen.queryByRole('heading', { name: '我的队伍' })).toBeNull();
    expect(screen.queryByRole('button', { name: /创建队伍/ })).toBeNull();
  });

  it('报名通过后出现组队入口与建队按钮', async () => {
    vi.mocked(hackathonsApi.getMyRegistration).mockResolvedValue(registration('approved') as never);

    renderWithProviders(<HackathonDetailPage />);

    expect(await screen.findByRole('heading', { name: '我的队伍' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /创建队伍/ })).toBeInTheDocument();
    expect(await screen.findByText('还没有队伍，创建第一支队伍吧。')).toBeInTheDocument();
    // 组队与作品同级,都在参赛区里
    expect(screen.getByRole('heading', { name: '我的作品' })).toBeInTheDocument();
  });
});

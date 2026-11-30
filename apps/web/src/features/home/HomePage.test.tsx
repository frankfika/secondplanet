/**
 * HomePage — 极简干净的首页（黑客松 + 课程）
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HelmetProvider } from 'react-helmet-async';
import { HomePage } from './HomePage';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { useAuthStore } from '../../stores/authStore';

const COURSE_RAG = {
  id: 'c1',
  title: 'RAG 实战营',
  description: '检索增强生成系统实战',
  thumbnail: '',
  duration: '6 周',
  instructor: '王老师',
  level: 'Beginner',
  costType: 'free',
  price: 0,
  tags: '["RAG","LLM"]',
  rating: 4.8,
  reviewCount: 12,
};

const COURSE_AGENT = {
  id: 'c2',
  title: 'AI Agent 工程实战',
  description: '自主规划与工具调用工作流实战',
  thumbnail: '',
  duration: '4 周',
  instructor: '陈老师',
  level: 'Intermediate',
  costType: 'paid',
  price: 199,
  tags: '["Agent"]',
  rating: 4.9,
  reviewCount: 8,
};

const HACKATHON_ACTIVE = {
  id: 'h1',
  title: 'AI Agent 极客周',
  description: '限时交付可演示方案',
  status: 'active',
  startDate: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
  endDate: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
  registerDeadline: new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString(),
  location: '线上',
  _count: { registrations: 30 },
};

const HACKATHON_UPCOMING = {
  id: 'h2',
  title: 'RAG 系统构建赛',
  description: '企业级检索与评测冲刺',
  status: 'upcoming',
  startDate: new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString(),
  endDate: new Date(Date.now() + 12 * 24 * 3600 * 1000).toISOString(),
  location: '深圳',
  _count: { registrations: 10 },
};

vi.mock('../../lib/hackathonsApi', () => ({
  hackathonsApi: { getAll: vi.fn() },
}));
vi.mock('../../lib/api', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

import api from '../../lib/api';

function renderHome() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <HelmetProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/']}>
          <HomePage />
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  );
}

beforeEach(() => {
  useAuthStore.setState({ user: null });
  vi.mocked(api.get).mockReset();
  vi.mocked(api.get).mockImplementation(async (url: string) => {
    if (url.includes('/api/v1/courses')) return { data: [COURSE_RAG, COURSE_AGENT] };
    return { data: [] };
  });
  vi.mocked(hackathonsApi.getAll).mockImplementation(async (params?: { status?: string }) => {
    if (params?.status === 'active') return [HACKATHON_ACTIVE] as never;
    if (params?.status === 'upcoming') return [HACKATHON_UPCOMING] as never;
    return [] as never;
  });
});

describe('HomePage', () => {
  it('展示黑客松与课程两个视觉区分的板块且不显示冗余标签', async () => {
    renderHome();
    expect(await screen.findByRole('heading', { level: 1, name: '黑客松' })).toBeInTheDocument();
    expect(screen.queryByText('LIVE EVENTS')).toBeNull();
    expect(screen.queryByText('CURRICULUM')).toBeNull();
    expect(await screen.findByRole('heading', { level: 3, name: 'AI Agent 极客周' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'RAG 系统构建赛' })).toBeInTheDocument();

    const registerLinks = screen.getAllByRole('link', { name: '立即报名' });
    expect(registerLinks[0]).toHaveAttribute('href', '/hackathons/h1?register=1');
    expect(registerLinks[1]).toHaveAttribute('href', '/hackathons/h2?register=1');

    expect(screen.queryByText(/人组队/)).toBeNull();
    expect(screen.queryByRole('heading', { level: 2, name: '体系路径' })).toBeNull();
    expect(screen.queryByRole('heading', { level: 2, name: '讲师' })).toBeNull();
  });

  it('课程区块展示简洁卡片且无筛选胶囊堆积', async () => {
    renderHome();
    expect(await screen.findByRole('heading', { level: 2, name: '课程' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 3, name: 'RAG 实战营' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'AI Agent 工程实战' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: '课程标签筛选' })).toBeNull();
    expect(screen.queryByText(/\["RAG"/)).toBeNull();
  });

  it('无黑客松时整块隐藏黑客松板块, 课程板块顶替成为首屏', async () => {
    vi.mocked(hackathonsApi.getAll).mockResolvedValue([] as never);
    renderHome();
    expect(await screen.findByRole('heading', { level: 2, name: '课程' })).toBeInTheDocument();
    // 黑客松查询解析后整块才隐藏, 需要等待最终状态
    await waitFor(() =>
      expect(screen.queryByRole('heading', { level: 1, name: '黑客松' })).toBeNull(),
    );
    expect(screen.queryByText('下一场黑客松筹备中')).toBeNull();
  });

  it('后台配置 home.moduleOrder 为 courses 优先时课程板块排在黑客松之前', async () => {
    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url.includes('/api/v1/site-settings')) {
        return { data: { 'home.moduleOrder': '["courses","hackathons"]' } };
      }
      if (url.includes('/api/v1/courses')) return { data: [COURSE_RAG, COURSE_AGENT] };
      return { data: [] };
    });
    renderHome();
    // 等站点设置解析后模块重排完成再断言顺序(LIVE EVENTS 在加载期就会渲染, 不能作为就绪信号)
    await waitFor(() => {
      const curriculum = screen.getByRole('heading', { name: '课程' });
      const live = screen.getByRole('heading', { name: '黑客松' });
      expect(
        curriculum.compareDocumentPosition(live) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });
  });

  it('已报名黑客松的登录用户显示已报名 · 查看详情入口', async () => {
    useAuthStore.setState({
      user: { id: 'u1', email: 'student@test.com', name: '张同学', role: 'STUDENT' } as never,
    });
    vi.mocked(hackathonsApi.getAll).mockImplementation(async (params?: { status?: string }) =>
      params?.status === 'active'
        ? ([
            {
              ...HACKATHON_ACTIVE,
              myRegistration: { id: 'reg-1', status: 'registered', reviewStatus: 'approved' },
            },
          ] as never)
        : ([] as never),
    );

    renderHome();
    expect(await screen.findByText('已报名')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: '已报名 · 查看详情' })).toHaveAttribute(
      'href',
      '/hackathons/h1?tab=participation',
    );
  });
  it('报名截止的活动提供详情入口，开放报名活动优先', async () => {
    vi.mocked(hackathonsApi.getAll).mockImplementation(async (params?: { status?: string }) => {
      if (params?.status === 'active') return [{
        ...HACKATHON_ACTIVE,
        registerDeadline: new Date(Date.now() - 1000).toISOString(),
      }] as never;
      if (params?.status === 'upcoming') return [HACKATHON_UPCOMING] as never;
      return [] as never;
    });
    renderHome();
    const registerLink = await screen.findByRole('link', { name: '立即报名' });
    expect(registerLink).toHaveAttribute('href', '/hackathons/h2?register=1');
    expect(await screen.findByRole('link', { name: '查看详情（不可报名）' })).toHaveAttribute('href', '/hackathons/h1');
    expect(screen.getByText('报名已截止')).toBeInTheDocument();
    expect(screen.queryByText(/距截止|仅剩/)).toBeNull();
  });

  it('已签到用户继续查看自己的报名，并可进入个人学习页', async () => {
    useAuthStore.setState({ user: { id: 'u1', name: '张同学', email: 'a@test.com', role: 'student' } as never });
    vi.mocked(hackathonsApi.getAll).mockImplementation(async (params?: { status?: string }) =>
      params?.status === 'active' ? [{ ...HACKATHON_ACTIVE, myRegistration: { status: 'checked_in' } }] as never : [] as never);
    renderHome();
    expect(await screen.findByRole('link', { name: '已报名 · 查看详情' })).toHaveAttribute('href', '/hackathons/h1?tab=participation');
    expect(screen.getByRole('link', { name: '我的学习与报名' })).toHaveAttribute('href', '/dashboard');
  });

  it('按后台精选排序展示多个活动，保留全部活动入口', async () => {
    vi.mocked(hackathonsApi.getAll).mockImplementation(async (params?: { status?: string }) => {
      if (params?.status === 'active') return [{ ...HACKATHON_ACTIVE, isFeatured: true, featuredOrder: 20, eventFormat: 'hybrid', location: '上海' }] as never;
      if (params?.status === 'upcoming') return [{ ...HACKATHON_UPCOMING, isFeatured: true, featuredOrder: 5 }] as never;
      return [] as never;
    });
    renderHome();
    await screen.findByRole('heading', { name: HACKATHON_UPCOMING.title });
    const eventHeadings = screen.getAllByRole('heading', { level: 3 }).filter((element) => element.textContent?.includes('极客周') || element.textContent?.includes('构建赛'));
    expect(eventHeadings.map((element) => element.textContent)).toEqual([HACKATHON_UPCOMING.title, HACKATHON_ACTIVE.title]);
    expect(screen.getByRole('link', { name: '全部活动' })).toHaveAttribute('href', '/hackathons');
    expect(screen.getByText(/线上 \+ 线下 · 上海/)).toBeInTheDocument();
  });

});

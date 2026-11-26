/**
 * HomePage — 个人学习悬浮工作区测试
 * 验证：
 *   1) 极简首屏 + 单一主焦点（进行中黑客松或继续学习）+ 零外链
 *   2) 真实 API 拉取（site/stats, courses, degrees, hackathons active+upcoming, instructors）
 *   3) 零跳转：点击焦点/列表在右侧画布原地展开详情，点击「我的 / 登录」打开个人空间
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HelmetProvider } from 'react-helmet-async';
import { HomePage } from './HomePage';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { instructorsApi } from '../../lib/instructorsApi';
import { useAuthStore } from '../../stores/authStore';

const STATS = {
  activeLearners: 12400,
  totalCourses: 24,
  totalProjects: 300,
  totalDegrees: 4,
  activeHackathonCount: 2,
  currentTermLabel: '2026 夏季',
  featuredCourse: {
    id: 'c-feat',
    title: 'RAG 从零到一',
    description: '用 6 周搭出生产级检索增强问答',
    level: 'Beginner',
    duration: '6 周',
    instructor: '王老师',
    tags: 'rag',
    thumbnail: '',
    enrollmentCount: 1200,
    chapterCount: 6,
    moduleCount: 6,
  },
};

const COURSE = {
  id: 'c1',
  title: 'RAG 实战营',
  description: '检索增强生成系统实战',
  thumbnail: '',
  duration: '6 周',
  instructor: '王老师',
  level: 'Beginner',
  costType: 'free',
  price: 0,
  tags: 'rag, llm',
  rating: 4.8,
  reviewCount: 12,
  chapters: [
    {
      id: 'ch1',
      title: '第一章：混合检索基础',
      orderIndex: 1,
      lessons: [{ id: 'l1', title: 'BM25 与向量召回', orderIndex: 1, isPreview: true }],
    },
  ],
};

const DEGREE = {
  id: 'd1',
  title: 'AI 应用工程师学位',
  description: '4-8 门课的系统能力路径',
  icon: 'rocket',
  price: 0,
  costType: 'free',
  courses: [{ id: 'c1', title: 'RAG 实战营', stepNumber: 1 }],
  stats: { courseCount: 4, totalLessons: 40, estimatedHours: 60, totalLearners: 1000 },
};

const HACKATHON = {
  id: 'h1',
  title: 'AI Agent 极客周',
  description: '限时交付可演示方案',
  status: 'active',
  startDate: new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString(),
  endDate: new Date(Date.now() + 10 * 24 * 3600 * 1000).toISOString(),
  location: '线上',
  maxTeamSize: 4,
  minTeamSize: 1,
  _count: { registrations: 30 },
  registrationFields: [],
};

const INSTRUCTOR = {
  id: 'i1',
  slug: 'wang',
  name: '王老师',
  title: '一线大模型工程师',
  avatarUrl: null,
  expertiseLinks: [],
  _count: { courseLinks: 1 },
};

vi.mock('../../lib/hackathonsApi', () => ({
  hackathonsApi: { getAll: vi.fn(), getById: vi.fn() },
}));
vi.mock('../../lib/instructorsApi', () => ({
  instructorsApi: { list: vi.fn(), getBySlug: vi.fn() },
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
    if (url.includes('/api/v1/courses/c1')) return { data: COURSE };
    if (url.includes('/api/v1/courses')) return { data: [COURSE] };
    if (url.includes('/api/v1/degrees')) return { data: [DEGREE] };
    if (url.includes('/api/v1/site/stats')) return { data: STATS };
    return { data: [] };
  });
  vi.mocked(hackathonsApi.getAll).mockImplementation(async (params?: { status?: string }) =>
    params?.status === 'upcoming' ? ([] as never) : ([HACKATHON] as never),
  );
  vi.mocked(hackathonsApi.getById).mockResolvedValue(HACKATHON as never);
  vi.mocked(instructorsApi.list).mockResolvedValue({ items: [INSTRUCTOR] } as never);
  vi.mocked(instructorsApi.getBySlug).mockResolvedValue({
    ...INSTRUCTOR,
    bio: '长期从事智能体与检索系统研发',
    courseLinks: [{ id: 'cl1', role: 'instructor', isPrimary: true, course: COURSE }],
  } as never);
});

describe('HomePage', () => {
  it('渲染轻盈首屏、小品牌标志、个人问候且无任何离站外链', async () => {
    const { container } = renderHome();
    expect(screen.getByRole('button', { name: /SecondPlanet/ })).toBeInTheDocument();
    expect(screen.getByText(/你好，我是小星/)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: 'AI Agent 极客周' })).toBeInTheDocument();
    expect(screen.getByText(/距开始 \d+ 天/)).toBeInTheDocument();
    expect(container.querySelectorAll('a[href]').length).toBe(0);
    expect(hackathonsApi.getAll).toHaveBeenCalledWith({ status: 'active' });
    expect(hackathonsApi.getAll).toHaveBeenCalledWith({ status: 'upcoming' });
  });

  it('零跳转：点击焦点黑客松「立即报名」原地切换为完整黑客松详情与流程', async () => {
    renderHome();
    expect(await screen.findByRole('heading', { level: 1, name: 'AI Agent 极客周' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '立即报名' }));
    expect(await screen.findByText('黑客松完整流程')).toBeInTheDocument();
    expect(hackathonsApi.getById).toHaveBeenCalledWith('h1');
    expect(screen.getByRole('button', { name: /返回目录/ })).toBeInTheDocument();
  });

  it('右侧目录切换：课程 / 讲师 / 学位正常渲染并支持点击原地展开详情', async () => {
    renderHome();
    await screen.findByRole('heading', { level: 1, name: 'AI Agent 极客周' });

    fireEvent.click(screen.getByRole('tab', { name: '课程' }));
    expect(await screen.findByText('RAG 实战营')).toBeInTheDocument();
    fireEvent.click(screen.getByText('RAG 实战营'));
    expect(await screen.findByText('完整课程')).toBeInTheDocument();
    expect(await screen.findByText(/第一章：混合检索基础/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /返回目录/ }));
    fireEvent.click(screen.getByRole('tab', { name: '讲师' }));
    expect(await screen.findByText('王老师')).toBeInTheDocument();
    expect(screen.getByText('一线大模型工程师')).toBeInTheDocument();
  });

  it('点击「我的 / 登录」打开个人学习与偏好空间', async () => {
    renderHome();
    fireEvent.click(screen.getByRole('button', { name: /我的 \/ 登录/ }));
    expect(await screen.findByText('我的学习与偏好')).toBeInTheDocument();
    expect(screen.getByText('个人学习偏好与记忆')).toBeInTheDocument();
  });

  it('引导开场卡片简洁不暴露冗余记忆，且支持左右对称收起/展开与课程全宽播放', async () => {
    const { container } = renderHome();
    expect(screen.getByText('30 秒匹配我的学习路线')).toBeInTheDocument();
    expect(screen.queryByText(/已记住偏好/)).toBeNull();
    expect(screen.queryByText(/今日简报/)).toBeNull();

    const win = container.querySelector('.sp-window');
    expect(win).not.toHaveClass('is-right-collapsed');
    expect(win).not.toHaveClass('is-left-collapsed');

    fireEvent.click(screen.getByRole('button', { name: '收起右侧' }));
    expect(win).toHaveClass('is-right-collapsed');

    fireEvent.click(screen.getByRole('button', { name: '展开右侧' }));
    expect(win).not.toHaveClass('is-right-collapsed');

    fireEvent.click(screen.getByRole('button', { name: '收起左侧' }));
    expect(win).toHaveClass('is-left-collapsed');

    fireEvent.click(screen.getByRole('button', { name: '展开对话' }));
    expect(win).not.toHaveClass('is-left-collapsed');

    fireEvent.click(screen.getByRole('tab', { name: '动态' }));
    expect(await screen.findByText('@OpenCsg 官方动态')).toBeInTheDocument();
    expect(container.querySelectorAll('a[href]').length).toBe(0);

    fireEvent.click(screen.getByRole('tab', { name: '课程' }));
    fireEvent.click(await screen.findByText('RAG 实战营'));
    fireEvent.click(await screen.findByText(/BM25 与向量召回/));
    fireEvent.click(screen.getByRole('button', { name: '全宽播放' }));
    expect(win).toHaveClass('is-left-collapsed');

    fireEvent.click(screen.getByRole('button', { name: '恢复双栏' }));
    expect(win).not.toHaveClass('is-left-collapsed');
  });

  it('登录后自动将已报名的黑客松与在学课程置顶展示并带状态徽章', async () => {
    useAuthStore.setState({
      user: { id: 'u1', email: 'student@test.com', name: '张同学', role: 'STUDENT' } as never,
    });
    const enrolledCourse = { ...COURSE, id: 'c2', title: 'AI Agent 实战营' };
    const registeredHackathon = {
      ...HACKATHON,
      id: 'h2',
      title: 'MCP 黑客松冲刺',
      myRegistration: { id: 'r1', status: 'registered', reviewStatus: 'approved' },
    };

    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url.includes('/api/v1/enrollments/me')) {
        return {
          data: [
            {
              id: 'en1',
              courseId: 'c2',
              enrolledAt: new Date().toISOString(),
              course: enrolledCourse,
            },
          ],
        };
      }
      if (url.includes('/api/v1/courses')) return { data: [COURSE, enrolledCourse] };
      if (url.includes('/api/v1/degrees')) return { data: [DEGREE] };
      if (url.includes('/api/v1/site/stats')) return { data: STATS };
      return { data: [] };
    });
    vi.mocked(hackathonsApi.getAll).mockImplementation(async (params?: { status?: string }) =>
      params?.status === 'upcoming' ? ([] as never) : ([HACKATHON, registeredHackathon] as never),
    );

    renderHome();
    expect(await screen.findByText('我报名的黑客松')).toBeInTheDocument();
    expect(screen.getByText('已报名')).toBeInTheDocument();
    // 登录态黑客松 tab 不再渲染「我的参赛焦点」大卡(与「我报名的黑客松」分组重复),
    // 已报名条目以目录行形式置顶展示
    expect(screen.getByRole('button', { name: /MCP 黑客松冲刺/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: '课程' }));
    expect(await screen.findByText('我在学的课程')).toBeInTheDocument();
    expect(screen.getByText('在学')).toBeInTheDocument();
  });
});

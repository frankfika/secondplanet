/**
 * CourseDetailPage — 实践项目成果提交 (P1-3) + 完成庆祝 (P1-5)
 *
 * 背景:
 *   - 契约 CompletePracticeRequest 一直有 submissionUrl / notes, 但前端固定传空对象,
 *     学员的成果链接无处可放(手册 F-18 要求「支持提交 GitHub / 在线演示 / 说明」)。
 *   - 完成瞬间的积分 / 徽章反馈此前也是零。
 *
 * 这里只测这两条主链路, 不追求覆盖整页。
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HelmetProvider } from 'react-helmet-async';
import { CourseDetailPage } from './CourseDetailPage';

const mockApiGet = vi.fn();
const mockCompleteProject = vi.fn();
const mockStartProject = vi.fn();
const mockGetUserProgress = vi.fn();
const mockGetAccessibleProjects = vi.fn();
const mockGetProjectsByCourse = vi.fn();

vi.mock('../../lib/api', () => ({
  default: {
    get: (...args: unknown[]) => mockApiGet(...args),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('../../lib/progressApi', () => ({
  progressApi: {
    getMyProgress: vi.fn().mockResolvedValue([]),
    // CourseProgress.percent 是必填 number —— 用空对象会让 ProgressRing 渲染出 NaN%
    getCourseProgress: vi.fn().mockResolvedValue({
      courseId: 'course-1',
      totalLessons: 0,
      completedLessons: 0,
      percent: 0,
      isCompleted: false,
    }),
    getMyStats: vi.fn().mockResolvedValue({}),
    completeLesson: vi.fn(),
  },
}));

vi.mock('../../lib/practicesApi', () => ({
  practicesApi: {
    getProjectsByCourse: (...args: unknown[]) => mockGetProjectsByCourse(...args),
    getAccessibleProjectsByCourse: (...args: unknown[]) => mockGetAccessibleProjects(...args),
    getUserProgress: (...args: unknown[]) => mockGetUserProgress(...args),
    startProject: (...args: unknown[]) => mockStartProject(...args),
    completeProject: (...args: unknown[]) => mockCompleteProject(...args),
    skipProject: vi.fn(),
  },
}));

vi.mock('../../lib/reviewsApi', () => ({
  reviewsApi: {
    listByCourse: vi.fn().mockResolvedValue({ items: [], total: 0, averageRating: 0 }),
    create: vi.fn(),
    markHelpful: vi.fn(),
  },
}));

vi.mock('../../stores/authStore', () => {
  // 支持两种用法: useAuthStore(selector) 与 useAuthStore()(整个 store)
  const state = { user: { id: 'u1', email: 'a@b.com', name: '张三', role: 'student' } };
  return {
    useAuthStore: (selector?: (s: typeof state) => unknown) =>
      selector ? selector(state) : state,
  };
});

vi.mock('../../lib/cms', () => ({
  useSiteSettings: () => ({ data: undefined }),
  usePageSettings: () => ({ data: undefined }),
  useList: () => ({ data: undefined }),
  useEnum: () => ({ getLabel: (_k: string, fallback: string) => fallback, getColor: () => '' }),
  useI18n: () => ({ t: (_k: string, fallback: string) => fallback }),
  pickPage: (_d: unknown, _k: string, _l: string, fallback: string) => fallback,
  pickSite: (_d: unknown, _k: string, fallback: string) => fallback,
  pickLocalized: (v: string) => v,
  safeNavPath: (p: string) => p,
}));

const COURSE = {
  id: 'course-1',
  title: 'Agent 实战',
  description: '从零做一个 Agent',
  learningPoints: '会写提示词',
  instructor: '张三',
  level: 'Beginner',
  duration: '3 小时',
  thumbnail: '',
  tags: 'AI',
  costType: 'free',
  courseType: 'own',
  price: 0,
  chapters: [{ id: 'ch-1', title: '第一章', orderIndex: 0, lessons: [] }],
};

const PROJECT = {
  id: 'project-1',
  courseId: 'course-1',
  title: '动手做个 Agent',
  description: '实现一个能查文档的 Agent',
  projectUrl: 'https://example.com/starter',
  difficulty: 'beginner',
  estimatedTime: 60,
  projectType: 'coding',
  orderIndex: 0,
};

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <HelmetProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/courses/course-1']}>
          <Routes>
            <Route path="/courses/:id" element={<CourseDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  );
}

/** 切到「实践项目」tab */
async function openPracticesTab() {
  const tab = await screen.findByRole('tab', { name: /实践/ });
  fireEvent.click(tab);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockApiGet.mockImplementation((url: string) => {
    if (url.startsWith('/api/v1/courses/course-1')) return Promise.resolve({ data: COURSE });
    if (url === '/api/v1/enrollments/me') return Promise.resolve({ data: [] });
    return Promise.resolve({ data: [] });
  });
  mockGetProjectsByCourse.mockResolvedValue([PROJECT]);
  mockGetAccessibleProjects.mockResolvedValue([PROJECT]);
  mockGetUserProgress.mockResolvedValue([]);
  mockCompleteProject.mockResolvedValue({ id: 'pc-1', projectId: 'project-1', status: 'completed' });
});

describe('CourseDetailPage 实践项目成果提交 (P1-3)', () => {
  it('未开始 → 只显示「开始实践」, 没有成果表单', async () => {
    renderPage();
    await openPracticesTab();

    expect(await screen.findByRole('button', { name: '开始实践' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /提交成果并标记完成/ })).toBeNull();
    // 旧的「标记完成」按钮已被成果表单取代
    expect(screen.queryByRole('button', { name: '标记完成' })).toBeNull();
  });

  it('已开始未完成 → 渲染成果表单(链接 + 说明)', async () => {
    mockGetUserProgress.mockResolvedValue([
      { id: 'pc-1', userId: 'u1', projectId: 'project-1', status: 'in_progress', startedAt: '2026-01-01' },
    ]);
    renderPage();
    await openPracticesTab();

    expect(await screen.findByRole('button', { name: /提交成果并标记完成/ })).toBeInTheDocument();
    expect(screen.getByLabelText('成果链接（GitHub / 在线演示）')).toBeInTheDocument();
    expect(screen.getByLabelText('成果说明')).toBeInTheDocument();
  });

  it('提交成果 → completeProject 带上 submissionUrl 与 notes', async () => {
    mockGetUserProgress.mockResolvedValue([
      { id: 'pc-1', userId: 'u1', projectId: 'project-1', status: 'in_progress', startedAt: '2026-01-01' },
    ]);
    renderPage();
    await openPracticesTab();

    const urlInput = await screen.findByLabelText('成果链接（GitHub / 在线演示）');
    fireEvent.change(urlInput, { target: { value: 'https://github.com/you/agent' } });
    fireEvent.change(screen.getByLabelText('成果说明'), { target: { value: '接了 RAG' } });
    fireEvent.click(screen.getByRole('button', { name: /提交成果并标记完成/ }));

    await waitFor(() =>
      expect(mockCompleteProject).toHaveBeenCalledWith('project-1', {
        submissionUrl: 'https://github.com/you/agent',
        notes: '接了 RAG',
      }),
    );
  });

  it('链接格式非法 → 不发请求, 就地报错', async () => {
    mockGetUserProgress.mockResolvedValue([
      { id: 'pc-1', userId: 'u1', projectId: 'project-1', status: 'in_progress', startedAt: '2026-01-01' },
    ]);
    renderPage();
    await openPracticesTab();

    const urlInput = await screen.findByLabelText('成果链接（GitHub / 在线演示）');
    fireEvent.change(urlInput, { target: { value: 'github.com/you/agent' } });
    fireEvent.click(screen.getByRole('button', { name: /提交成果并标记完成/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('链接格式不正确');
    expect(mockCompleteProject).not.toHaveBeenCalled();
  });

  it('已完成 → 展示已提交的成果链接', async () => {
    mockGetUserProgress.mockResolvedValue([
      {
        id: 'pc-1',
        userId: 'u1',
        projectId: 'project-1',
        status: 'completed',
        startedAt: '2026-01-01',
        submissionUrl: 'https://github.com/you/agent',
        notes: '接了 RAG',
      },
    ]);
    renderPage();
    await openPracticesTab();

    const link = await screen.findByRole('link', { name: /查看已提交成果/ });
    expect(link).toHaveAttribute('href', 'https://github.com/you/agent');
    expect(screen.queryByRole('button', { name: /提交成果并标记完成/ })).toBeNull();
  });
});

describe('CourseDetailPage 完成庆祝 (P1-5)', () => {
  it('实践项目完成 → 弹出完成提示(接口返回积分/徽章时展示具体内容)', async () => {
    mockGetUserProgress.mockResolvedValue([
      { id: 'pc-1', userId: 'u1', projectId: 'project-1', status: 'in_progress', startedAt: '2026-01-01' },
    ]);
    mockCompleteProject.mockResolvedValue({
      id: 'pc-1',
      userId: 'u1',
      projectId: 'project-1',
      status: 'completed',
      submissionUrl: 'https://github.com/you/agent',
      pointsAwarded: 20,
      newlyUnlockedBadges: [{ badgeId: 'b1', name: '初出茅庐', pointsAwarded: 50 }],
    });
    renderPage();
    await openPracticesTab();

    fireEvent.click(await screen.findByRole('button', { name: /提交成果并标记完成/ }));

    expect(await screen.findByText('完成奖励 +20 积分')).toBeInTheDocument();
    expect(screen.getByText('解锁徽章「初出茅庐」')).toBeInTheDocument();
  });

  it('实践项目完成但接口没返回奖励字段 → 仍给出「已标记完成」提示', async () => {
    mockGetUserProgress.mockResolvedValue([
      { id: 'pc-1', userId: 'u1', projectId: 'project-1', status: 'in_progress', startedAt: '2026-01-01' },
    ]);
    renderPage();
    await openPracticesTab();

    fireEvent.click(await screen.findByRole('button', { name: /提交成果并标记完成/ }));

    expect(await screen.findByText('实践项目已标记完成')).toBeInTheDocument();
  });
});

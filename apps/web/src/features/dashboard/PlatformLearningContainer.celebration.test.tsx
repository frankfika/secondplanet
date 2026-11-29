/**
 * PlatformLearningContainer — 完成课时的积分 / 徽章即时反馈 (P1-5)
 *
 * 背景: 后端 complete 接口返回 pointsAwarded + newlyUnlockedBadges,
 * 但主学习播放器此前一个地方都没读 —— 学员点完「标记完成」屏幕上零变化,
 * 积分与徽章是「静默入账」的。
 *
 * 这里挂整棵容器树(LearningWorkspace 被 mock 成只渲染 content),
 * 走真实的 completeLesson mutation, 断言 toast 里出现积分与徽章文案。
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../../components/auth/Toast';
import { PlatformLearningContainer } from './PlatformLearningContainer';

const mockCompleteLesson = vi.fn();
const mockApiGet = vi.fn();

vi.mock('../../lib/api', () => ({
  default: {
    get: (...args: unknown[]) => mockApiGet(...args),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('../../lib/progressApi', () => ({
  progressApi: {
    getMyProgress: vi.fn().mockResolvedValue([]),
    getCourseProgress: vi.fn().mockResolvedValue({}),
    getMyStats: vi.fn().mockResolvedValue({}),
    completeLesson: (...args: unknown[]) => mockCompleteLesson(...args),
  },
}));

vi.mock('../../lib/learningEventsApi', () => ({
  learningEventsApi: {
    createOne: vi.fn().mockResolvedValue({}),
    getMyPositionForLesson: vi.fn().mockResolvedValue(null),
  },
  createEventBuffer: () => ({
    start: vi.fn(),
    stop: vi.fn(),
    push: vi.fn(),
    flush: vi.fn(),
  }),
}));

vi.mock('../../lib/certificatesApi', () => ({
  certificatesApi: { getMyCertificates: vi.fn().mockResolvedValue([]) },
}));

vi.mock('../../lib/notesApi', () => ({
  notesApi: {
    list: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockResolvedValue({}),
    update: vi.fn().mockResolvedValue({}),
    remove: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../../lib/chatApi', () => ({
  chatApi: {
    createSession: vi.fn().mockResolvedValue({ id: 's1' }),
    listSessions: vi.fn().mockResolvedValue([]),
    listMessages: vi.fn().mockResolvedValue([]),
    sendMessage: vi.fn().mockResolvedValue({}),
  },
  streamChatMessage: vi.fn(),
  stripSourceMarkers: (v: string) => v,
}));

vi.mock('../../hooks/useChatCapability', () => ({
  useChatCapability: () => ({ enabled: false, reason: null }),
}));

// LearningWorkspace 只渲染 content(VideoCenter), 其余 outline/assistant 不渲染
vi.mock('./components/LearningWorkspace', () => ({
  LearningWorkspace: ({ content }: { content: React.ReactNode }) => <div data-testid="workspace">{content}</div>,
}));

const COURSE = {
  id: 'course-1',
  title: 'Agent 实战',
  description: '',
  learningPoints: '',
  instructor: '张三',
  level: 'Beginner',
  duration: '3 小时',
  thumbnail: '',
  tags: 'AI',
  costType: 'free',
  courseType: 'own',
  price: 0,
  chapters: [
    {
      id: 'ch-1',
      title: '第一章',
      orderIndex: 0,
      lessons: [
        {
          id: 'lesson-1',
          title: '第一课',
          description: '',
          isPreview: true,
          orderIndex: 0,
          videoUrl: 'https://cdn.example.com/lesson-1.mp4',
          resources: [],
        },
      ],
    },
  ],
};

function renderContainer() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/dashboard/learning/course-1/lessons/lesson-1']}>
        <ToastProvider>
          <Routes>
            <Route
              path="/dashboard/learning/:courseId/lessons/:lessonId"
              element={<PlatformLearningContainer courseId="course-1" lessonId="lesson-1" />}
            />
          </Routes>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockApiGet.mockImplementation((url: string) => {
    if (url.startsWith('/api/v1/courses/course-1')) return Promise.resolve({ data: COURSE });
    return Promise.resolve({ data: [] });
  });
});

describe('PlatformLearningContainer 完成庆祝 (P1-5)', () => {
  it('标记完成 → 弹出「+N 积分」与「解锁徽章」提示', async () => {
    mockCompleteLesson.mockResolvedValue({
      record: {},
      courseProgress: { isCompleted: false },
      pointsAwarded: 10,
      newlyUnlockedBadges: [{ badgeId: 'b1', name: '初出茅庐', pointsAwarded: 50 }],
      courseJustCompleted: false,
      certificate: null,
      degreeCertificates: [],
    });

    renderContainer();

    fireEvent.click(await screen.findByRole('button', { name: '标记完成' }));

    expect(await screen.findByText('完成奖励 +10 积分')).toBeInTheDocument();
    expect(screen.getByText('解锁徽章「初出茅庐」')).toBeInTheDocument();
  });

  it('标记完成但没有奖励 → 不弹庆祝提示', async () => {
    mockCompleteLesson.mockResolvedValue({
      record: {},
      courseProgress: { isCompleted: false },
      pointsAwarded: 0,
      newlyUnlockedBadges: [],
      courseJustCompleted: false,
      certificate: null,
      degreeCertificates: [],
    });

    renderContainer();

    fireEvent.click(await screen.findByRole('button', { name: '标记完成' }));

    await waitFor(() => expect(mockCompleteLesson).toHaveBeenCalled());
    expect(screen.queryByText(/完成奖励/)).toBeNull();
    expect(screen.queryByText(/解锁徽章/)).toBeNull();
  });
});

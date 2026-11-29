import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MyHackathonRegistration } from '@secondplanet/shared-types';
import { aiCoursesApi } from '../ai-courses/aiCoursesApi';
import { MyLearningHomePage } from './MyLearningHomePage';
import { hackathonsApi } from '../../lib/hackathonsApi';
import api from '../../lib/api';

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter><MyLearningHomePage /></MemoryRouter>
    </QueryClientProvider>,
  );
}

/** api.get 需要按 URL 分流: capability 检测 / CMS 枚举翻译 / 其它 */
function mockApiGet() {
  vi.spyOn(api, 'get').mockImplementation((async (url: string) => {
    if (String(url).includes('/api/v1/enum-translations')) {
      return {
        data: [
          { enumValue: 'upcoming', label: '即将开始' },
          { enumValue: 'active', label: '进行中' },
          { enumValue: 'finished', label: '已结束' },
          { enumValue: 'cancelled', label: '已取消' },
        ],
      };
    }
    return { data: { enabled: true } };
  }) as never);
}

function makeRegistration(
  id: string,
  title: string,
  reviewStatus: MyHackathonRegistration['reviewStatus'],
): MyHackathonRegistration {
  return {
    id,
    hackathonId: `h-${id}`,
    status: 'registered',
    registeredAt: '2026-10-01T00:00:00Z',
    checkedInAt: null,
    answers: { team: 'A 队' },
    formSnapshot: null,
    reviewStatus,
    reviewNote: null,
    reviewedAt: null,
    hackathon: {
      id: `h-${id}`,
      title,
      tagline: null,
      status: 'active',
      channel: 'partner',
      startDate: '2026-10-01T00:00:00Z',
      endDate: '2026-10-03T00:00:00Z',
      location: '上海',
      bannerUrl: null,
      portraitBannerUrl: null,
      registrationFields: [{ id: 'team', label: '团队名称', type: 'text', required: true }],
    },
  };
}

describe('MyLearningHomePage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('deduplicates cursor pages, clamps progress and avoids nested interactive CTAs', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: { enabled: true } });
    vi.spyOn(aiCoursesApi, 'getLearningHome').mockImplementation(async (cursor) => cursor
      ? {
          items: [
            { id: 'course-1', kind: 'ai_personal', title: '课程 A', progress: 150, lastAccessedAt: null, continueHref: '/ai-courses/project-1/learn' },
            { id: 'course-2', kind: 'platform', title: '课程 B', progress: 40, lastAccessedAt: null, continueHref: '/dashboard/learning/course-2' },
          ],
          nextCursor: null,
        }
      : {
          items: [
            { id: 'course-1', kind: 'ai_personal', title: '课程 A', progress: 150, lastAccessedAt: null, continueHref: '/ai-courses/project-1/learn' },
          ],
          nextCursor: 'page-2',
        });
    const { container } = renderPage();

    await screen.findByRole('heading', { name: '课程 A' });
    expect(screen.getByRole('progressbar', { name: '课程 A学习进度' })).toHaveAttribute('aria-valuenow', '100');
    fireEvent.click(screen.getByRole('button', { name: '加载更多' }));
    await screen.findByRole('heading', { name: '课程 B' });

    expect(screen.getAllByRole('heading', { name: '课程 A' })).toHaveLength(1);
    expect(container.querySelector('a button')).toBeNull();
    await waitFor(() => expect(screen.queryByRole('button', { name: '加载更多' })).not.toBeInTheDocument());
  });

  it('hides AI creation and private items when the capability is disabled', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: { enabled: false } });
    vi.spyOn(aiCoursesApi, 'getLearningHome').mockResolvedValue({
      items: [
        { id: 'private-1', kind: 'ai_personal', title: '隐藏的 AI 课程', progress: 10, lastAccessedAt: null, continueHref: '/ai-courses/private-1/learn' },
        { id: 'platform-1', kind: 'platform', title: '保留的平台课程', progress: 20, lastAccessedAt: null, continueHref: '/dashboard/learning/platform-1' },
      ],
      nextCursor: null,
    });
    renderPage();

    expect(await screen.findByRole('heading', { name: '保留的平台课程' })).toBeInTheDocument();
    expect(screen.queryByText('隐藏的 AI 课程')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '创建自己的课程' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '问一个问题' })).not.toBeInTheDocument();
  });

  it('「我的黑客松」区块独立渲染报名记录(课程为空时也照常显示)', async () => {
    mockApiGet();
    vi.spyOn(aiCoursesApi, 'getLearningHome').mockResolvedValue({ items: [], nextCursor: null });
    vi.spyOn(hackathonsApi, 'getMyRegistrations').mockResolvedValue([
      makeRegistration('1', 'RAG 黑客松', 'approved'),
      makeRegistration('2', 'Agent 黑客松', 'pending'),
    ]);
    renderPage();

    expect(await screen.findByRole('heading', { name: '我的黑客松' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'RAG 黑客松' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Agent 黑客松' })).toBeInTheDocument();

    // 仅展示报名状态和活动时间
    expect(screen.queryByText('已通过')).not.toBeInTheDocument();
    expect(screen.queryByText('待审核')).not.toBeInTheDocument();
    expect(screen.getAllByText('活动时间')).toHaveLength(2);
    expect(screen.getAllByText('10月1日 – 10月3日')).toHaveLength(2);
    expect(screen.getAllByText('报名状态：已报名')).toHaveLength(2);

    // 整卡跳详情
    expect(screen.getByRole('link', { name: /RAG 黑客松/ })).toHaveAttribute('href', '/hackathons/h-1');

    // 课程列表的空态与黑客松区块互不影响
    expect(screen.getByRole('heading', { name: '还没有进行中的学习' })).toBeInTheDocument();
  });

  it('keeps registration answers collapsed and exposes every answer without navigating away', async () => {
    mockApiGet();
    vi.spyOn(aiCoursesApi, 'getLearningHome').mockResolvedValue({ items: [], nextCursor: null });
    const registration = makeRegistration('1', '创作挑战', 'approved');
    registration.answers = { team: 'A 队', first: '第一项', second: '第二项', third: '第三项', last: '最后一项完整答案' };
    vi.spyOn(hackathonsApi, 'getMyRegistrations').mockResolvedValue([registration]);
    const { container } = renderPage();

    const summary = await screen.findByText('查看完整报名信息（5 项）');
    const details = summary.closest('details');
    expect(details).not.toHaveAttribute('open');
    expect(screen.getByRole('link', { name: /查看活动与报名/ })).toHaveAttribute('href', '/hackathons/h-1');
    expect(container.querySelector('a summary')).toBeNull();
    fireEvent.click(summary);
    expect(details).toHaveAttribute('open');
    expect(screen.getByText('最后一项完整答案')).toBeVisible();
  });

  it('没有报名黑客松时展示空态与「去看看 →」链接', async () => {
    mockApiGet();
    vi.spyOn(aiCoursesApi, 'getLearningHome').mockResolvedValue({ items: [], nextCursor: null });
    vi.spyOn(hackathonsApi, 'getMyRegistrations').mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText('还没有报名黑客松')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '去看看 →' })).toHaveAttribute('href', '/hackathons');
  });

  it('「我的黑客松」加载失败时展示错误提示与重试按钮, 不影响课程列表', async () => {
    mockApiGet();
    vi.spyOn(aiCoursesApi, 'getLearningHome').mockResolvedValue({
      items: [{ id: 'course-1', kind: 'platform', title: '课程 B', progress: 40, lastAccessedAt: null, continueHref: '/dashboard/learning/course-2' }],
      nextCursor: null,
    });
    vi.spyOn(hackathonsApi, 'getMyRegistrations').mockRejectedValue(new Error('Network Error'));
    renderPage();

    expect(await screen.findByRole('heading', { name: '黑客松报名记录加载失败' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: '课程 B' })).toBeInTheDocument();
  });
});

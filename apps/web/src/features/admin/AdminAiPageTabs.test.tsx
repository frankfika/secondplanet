/**
 * AdminAiPage 5-tab shell 测试 (v1.9-alpha.2 batch-8 C-03)
 *
 * 覆盖:
 *  1. 5 个 tab 结构与默认激活「配置」
 *  2. 运行开关 → GET runtime-control (disabledReason 字段) + PATCH personal-courses (CAS body)
 *  3. 指标 → GET metrics?windowMinutes=60/1440 + 渲染后端嵌套 queue/failures/cost 形状
 *  4. DLQ → GET dlq 返回 {items,nextCursor} + 每行 POST /dlq/:id/replay
 *  5. 告警 → POST alerts/evaluate 返回 {sent,reasons,metrics}
 *
 * 单独文件避开 AdminAiPage.test.tsx 与 jsdom 跨测试 'document is not defined' 冲突 (pre-existing infra 问题)。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../../components/auth/Toast';
import api from '../../lib/api';
import { AdminAiPage } from './AdminAiPage';
import {
  ALERTS_EVALUATE_FIXTURE,
  routeAdminAiGet,
  type MockConfig,
} from './adminAiOpsFixtures';

vi.mock('../../lib/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const mockedApi = api as unknown as {
  get: ReturnType<typeof vi.fn>;
  post: ReturnType<typeof vi.fn>;
  patch: ReturnType<typeof vi.fn>;
};

function renderTabsPage(initialEntry = '/admin/ai') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  // P2-1: AdminAiPage 用 useSearchParams 读/写 ?tab= → 需要 Router 上下文
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <ToastProvider><AdminAiPage /></ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function openTab(label: string) {
  const tablist = await screen.findByRole('tablist', { name: 'AI 运维' });
  fireEvent.click(within(tablist).getByRole('tab', { name: label }));
  return tablist;
}

/** 按 URL 路由 GET mock,共享 fixtures 见 adminAiOpsFixtures.ts */
function mockAdminApis() {
  mockedApi.get.mockImplementation((url: string, config?: MockConfig) =>
    Promise.resolve(routeAdminAiGet(url, config)));
  mockedApi.patch.mockResolvedValue({ data: {} });
  mockedApi.post.mockImplementation((url: string) => {
    if (url === '/api/v1/admin/ai-operations/alerts/evaluate') {
      return Promise.resolve({ data: ALERTS_EVALUATE_FIXTURE });
    }
    return Promise.resolve({ data: {} });
  });
}

describe('AdminAiPage 5-tab shell (batch-8 C-03)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAdminApis();
    (window as unknown as { confirm: () => boolean }).confirm = vi.fn(() => true);
  });

  it('renders 5 tab buttons (配置 / 运行开关 / 指标 / DLQ / 告警)', async () => {
    renderTabsPage();
    const tablist = await screen.findByRole('tablist', { name: 'AI 运维' });
    const tabs = within(tablist).getAllByRole('tab');
    expect(tabs).toHaveLength(5);
    const labels = tabs.map((t) => t.textContent);
    expect(labels).toEqual(['配置', '运行开关', '指标', 'DLQ', '告警']);
  });

  it('运行开关 tab: 读 disabledReason 并 PATCH 带 CAS expectedUpdatedAt', async () => {
    renderTabsPage();
    await openTab('运行开关');

    // 后端字段名是 disabledReason,不是 personalCoursesReason
    const reason = await screen.findByTestId('runtime-personal-reason');
    expect((reason as HTMLTextAreaElement).value).toBe('事故 123 临时关闭');

    fireEvent.click(screen.getByTestId('runtime-personal-submit'));

    await waitFor(() => expect(mockedApi.patch).toHaveBeenCalled());
    const [url, body] = mockedApi.patch.mock.calls[0] as [string, Record<string, unknown>];
    expect(url).toBe('/api/v1/admin/ai-operations/runtime-control/personal-courses');
    expect(body).toEqual({
      disabled: true,
      reason: '事故 123 临时关闭',
      expectedUpdatedAt: '2026-01-01T00:00:00.000Z',
    });
  });

  it('指标 tab: 渲染后端嵌套 queue/failures/cost 形状,窗口可切到 1440', async () => {
    renderTabsPage();
    await openTab('指标');

    const grid = await screen.findByTestId('metrics-grid');
    expect(within(grid).getByTestId('metric-排队中')).toHaveTextContent('7');
    expect(within(grid).getByTestId('metric-最老排队')).toHaveTextContent('2m');
    expect(within(grid).getByTestId('metric-滞留任务')).toHaveTextContent('3');
    expect(within(grid).getByTestId('metric-最终失败')).toHaveTextContent('4');
    expect(within(grid).getByTestId('metric-Provider 错误率')).toHaveTextContent('6.0%');
    expect(within(grid).getByTestId('metric-预算使用')).toHaveTextContent('10.0%');
    // 后端不返回 totalJobs/successJobs → 这些卡片不应存在
    expect(within(grid).queryByTestId('metric-总任务')).toBeNull();

    expect(mockedApi.get).toHaveBeenCalledWith('/api/v1/admin/ai-operations/metrics', { params: { windowMinutes: 60 } });

    fireEvent.click(screen.getByTestId('metrics-window-1440'));
    await waitFor(() =>
      expect(mockedApi.get).toHaveBeenCalledWith('/api/v1/admin/ai-operations/metrics', { params: { windowMinutes: 1440 } }),
    );
  });

  it('DLQ tab: 消费 {items,nextCursor} 并 POST replay', async () => {
    renderTabsPage();
    await openTab('DLQ');

    await screen.findByTestId('dlq-row-job-1');
    expect(screen.getByTestId('dlq-row-job-1')).toHaveTextContent('job-1');
    expect(screen.getByTestId('dlq-tab')).toHaveTextContent('AI_PROVIDER_TIMEOUT');
    expect(screen.getByTestId('dlq-tab')).toHaveTextContent('手动 1 / 队列 3');

    fireEvent.click(screen.getByTestId('dlq-replay-job-1'));
    await waitFor(() =>
      expect(mockedApi.post).toHaveBeenCalledWith('/api/v1/admin/ai-operations/dlq/job-1/replay'),
    );
    expect(screen.queryByTestId('dlq-error')).toBeNull();
  });

  it('告警 tab: 消费 {sent,reasons,metrics} 而非数组', async () => {
    renderTabsPage();
    await openTab('告警');

    fireEvent.click(await screen.findByTestId('alerts-evaluate'));

    await screen.findByTestId('alert-queue_depth');
    expect(screen.getByTestId('alerts-sent')).toHaveTextContent('未投递');
    expect(mockedApi.post).toHaveBeenCalledWith('/api/v1/admin/ai-operations/alerts/evaluate');
    expect(screen.queryByTestId('alerts-empty')).toBeNull();
  });

  it('运行开关 tab: 另一个开关保存后不吞掉未保存的个人课程编辑 (D3 回归)', async () => {
    let runtimeCalls = 0;
    mockedApi.get.mockImplementation((url: string) => {
      if (url === '/api/v1/admin/ai/config') return Promise.resolve({ data: [] });
      if (url === '/api/v1/admin/ai-operations/runtime-control') {
        runtimeCalls += 1;
        return Promise.resolve({
          data: {
            personalCoursesDisabled: false,
            disabledReason: null,
            disabledAt: null,
            platformProviderBudgetDisabled: false,
            platformBudgetDisabledAt: null,
            // 同一行记录: 平台预算 PATCH 后 updatedAt 变化
            updatedAt: runtimeCalls === 1 ? '2026-01-01T00:00:00.000Z' : '2026-01-01T02:00:00.000Z',
          },
        });
      }
      return Promise.resolve(routeAdminAiGet(url));
    });

    renderTabsPage();
    await openTab('运行开关');

    // 用户开始编辑个人课程(未保存)
    fireEvent.click(await screen.findByTestId('runtime-personal-toggle'));
    fireEvent.change(screen.getByTestId('runtime-personal-reason'), { target: { value: '事故处理中' } });

    // 转而保存另一个开关 → 会 bump 同一行 updatedAt 并 refetch
    fireEvent.click(screen.getByTestId('runtime-budget-submit'));

    await waitFor(() => expect(runtimeCalls).toBeGreaterThan(1));
    expect((screen.getByTestId('runtime-personal-toggle') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByTestId('runtime-personal-reason') as HTMLTextAreaElement).value).toBe('事故处理中');
  });

  it('运行开关 tab: 409 AI_RUNTIME_CONTROL_STALE → toast + refetch 最新状态', async () => {
    renderTabsPage();
    await openTab('运行开关');
    await screen.findByTestId('runtime-personal-reason');

    const getCallsBefore = mockedApi.get.mock.calls.filter(
      ([url]) => url === '/api/v1/admin/ai-operations/runtime-control',
    ).length;

    mockedApi.patch.mockRejectedValueOnce({ response: { status: 409, data: { code: 'AI_RUNTIME_CONTROL_STALE' } } });
    fireEvent.click(screen.getByTestId('runtime-personal-submit'));

    // §3.5 要求: 409 → toast「已被他人修改」+ refetch
    await screen.findByText(/已被他人修改/);
    await waitFor(() =>
      expect(
        mockedApi.get.mock.calls.filter(([url]) => url === '/api/v1/admin/ai-operations/runtime-control').length,
      ).toBeGreaterThan(getCallsBefore),
    );
  });

  it('DLQ tab: replay 非 2xx(409) 也重取列表,不留下陈旧行', async () => {
    renderTabsPage();
    await openTab('DLQ');
    await screen.findByTestId('dlq-row-job-1');

    const dlqCallsBefore = mockedApi.get.mock.calls.filter(
      ([url]) => url === '/api/v1/admin/ai-operations/dlq',
    ).length;

    mockedApi.post.mockRejectedValueOnce({ response: { status: 409, data: { message: 'job state changed' } } });
    fireEvent.click(screen.getByTestId('dlq-replay-job-1'));

    await waitFor(() =>
      expect(
        mockedApi.get.mock.calls.filter(([url]) => url === '/api/v1/admin/ai-operations/dlq').length,
      ).toBeGreaterThan(dlqCallsBefore),
    );
  });

  it('指标 tab: 切走再切回,窗口选择保留 (D4 回归, keepMounted)', async () => {
    renderTabsPage();
    await openTab('指标');
    await screen.findByTestId('metrics-grid');

    fireEvent.click(screen.getByTestId('metrics-window-1440'));
    await waitFor(() =>
      expect(mockedApi.get).toHaveBeenCalledWith('/api/v1/admin/ai-operations/metrics', { params: { windowMinutes: 1440 } }),
    );

    const countWindow60Calls = () =>
      mockedApi.get.mock.calls.filter(
        ([url, cfg]) =>
          url === '/api/v1/admin/ai-operations/metrics' &&
          (cfg as { params: { windowMinutes: number } }).params.windowMinutes === 60,
      ).length;
    const before = countWindow60Calls();

    await openTab('DLQ');
    await screen.findByTestId('dlq-row-job-1');
    await openTab('指标');

    // keepMounted: 组件未卸载 —— 仍是 1440 窗口,且没有重新按 60 拉取
    expect(countWindow60Calls()).toBe(before);
    expect(within(screen.getByTestId('metrics-grid')).getByText(/窗口 1440 分钟/)).toBeInTheDocument();
  });
});

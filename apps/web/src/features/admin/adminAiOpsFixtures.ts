/**
 * Admin AI 运维 tab 的后端契约 fixtures (v1.9-alpha.2 batch-8 C-03)
 *
 * 与 apps/api/src/modules/ai-operations/* 的响应形状一一对应。
 * AdminAiPage.test.tsx 与 AdminAiPageTabs.test.tsx 共用,避免两处漂移。
 *
 * 注意: keepMounted (Tabs.tsx) 让 4 个 panel 首屏全部挂载,任何渲染 AdminAiPage
 * 的测试都必须正确 mock 这些 ai-operations GET,否则面板按真实形状取值时会崩。
 */
export interface MockConfig {
  params?: Record<string, unknown>;
}

export const RUNTIME_CONTROL_FIXTURE = {
  personalCoursesDisabled: true,
  disabledReason: '事故 123 临时关闭',
  disabledAt: '2026-01-01T00:00:00.000Z',
  platformProviderBudgetDisabled: false,
  platformBudgetDisabledAt: null,
  updatedAt: '2026-01-01T00:00:00.000Z',
};

export const METRICS_FIXTURE = {
  sampledAt: '2026-01-01T00:00:00.000Z',
  windowMinutes: 60,
  queue: { pendingDispatch: 2, queued: 7, running: 1, oldestQueuedAgeSeconds: 125, stranded: 3 },
  failures: { finalFailed: 4, retried: 5, providerErrors: 6, providerRequests: 100, providerErrorRate: 0.06 },
  worker: { status: 'ok' as const, ageSeconds: 12 },
  cost: {
    periodKey: '2026-01-01', settledUsd: 1.5, reservedUsd: 0.5, budgetUsd: 20,
    budgetUsedPercent: 10, settledTokens: 1000, reservedTokens: 200,
  },
};

export const DLQ_FIXTURE = {
  items: [
    {
      id: 'job-1', projectId: 'proj-1', userId: 'user-1', type: 'ai_course',
      errorCode: 'AI_PROVIDER_TIMEOUT', manualRetries: 1, queueAttempts: 3,
      finishedAt: '2026-01-01T01:00:00.000Z', createdAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  nextCursor: null,
};

export const ALERTS_EVALUATE_FIXTURE = {
  sent: false,
  reasons: ['queue_depth'],
  metrics: METRICS_FIXTURE,
};

/** 按 URL 路由 GET mock;未识别的 URL 返回 { data: [] } (兼容 /admin/ai/config 等) */
export function routeAdminAiGet(url: string, config?: MockConfig) {
  switch (url) {
    case '/api/v1/admin/ai-operations/runtime-control':
      return { data: RUNTIME_CONTROL_FIXTURE };
    case '/api/v1/admin/ai-operations/metrics':
      return { data: { ...METRICS_FIXTURE, windowMinutes: (config?.params?.windowMinutes as number) ?? 60 } };
    case '/api/v1/admin/ai-operations/dlq':
      return { data: DLQ_FIXTURE };
    default:
      return { data: [] };
  }
}

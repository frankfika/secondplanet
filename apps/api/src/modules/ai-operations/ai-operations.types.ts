export interface AiOperationsMetrics {
  sampledAt: string;
  windowMinutes: number;
  queue: {
    pendingDispatch: number;
    queued: number;
    running: number;
    oldestQueuedAgeSeconds: number | null;
    stranded: number;
  };
  failures: {
    finalFailed: number;
    retried: number;
    providerErrors: number;
    providerRequests: number;
    providerErrorRate: number;
  };
  worker: { status: 'ok' | 'degraded' | 'disabled'; ageSeconds: number | null; reason?: string };
  cost: {
    periodKey: string;
    settledUsd: number;
    reservedUsd: number;
    budgetUsd: number;
    budgetUsedPercent: number;
    settledTokens: number;
    reservedTokens: number;
  };
}

export interface AiOperationsAlertSender {
  send(url: string, payload: Record<string, unknown>, timeoutMs: number): Promise<void>;
}

export const AI_OPERATIONS_ALERT_SENDER = Symbol('AI_OPERATIONS_ALERT_SENDER');

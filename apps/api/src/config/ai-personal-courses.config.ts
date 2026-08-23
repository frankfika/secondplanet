import { z } from 'zod';

export const AI_FEATURE_BUDGET_KEYS = [
  'course_plan',
  'lesson_content',
  'lesson_variant',
  'assessment_generate',
  'assessment_grade',
  'tutor',
] as const;

export type AiFeatureBudgetKey = (typeof AI_FEATURE_BUDGET_KEYS)[number];
export type AiFeatureBudgetRatios = Record<AiFeatureBudgetKey, number>;

export const DEFAULT_AI_FEATURE_DAILY_BUDGET_RATIOS: AiFeatureBudgetRatios = {
  course_plan: 0.15,
  lesson_content: 0.45,
  lesson_variant: 0.1,
  assessment_generate: 0.1,
  assessment_grade: 0.1,
  tutor: 0.1,
};

const strictBoolean = z.preprocess((value) => {
  if (value === undefined || value === null || value === '') return false;
  if (value === true || value === 'true' || value === '1') return true;
  if (value === false || value === 'false' || value === '0') return false;
  return value;
}, z.boolean());

const positiveInteger = (defaultValue: number) =>
  z.preprocess(
    (value) => (value === undefined || value === '' ? defaultValue : Number(value)),
    z.number().int().positive(),
  );

const nonNegativeInteger = (defaultValue: number) =>
  z.preprocess(
    (value) => (value === undefined || value === '' ? defaultValue : Number(value)),
    z.number().int().nonnegative(),
  );

const ratio = (defaultValue: number) =>
  z.preprocess(
    (value) => (value === undefined || value === '' ? defaultValue : Number(value)),
    z.number().min(0).max(1),
  );

const featureBudgetRatiosSchema = z
  .object({
    course_plan: z.number().nonnegative(),
    lesson_content: z.number().nonnegative(),
    lesson_variant: z.number().nonnegative(),
    assessment_generate: z.number().nonnegative(),
    assessment_grade: z.number().nonnegative(),
    tutor: z.number().nonnegative(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const total = Object.values(value).reduce((sum, item) => sum + item, 0);
    if (Math.abs(total - 1) > 1e-9) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `AI feature budget ratios must sum to 1 (received ${total})`,
      });
    }
  });

function parseFeatureBudgetRatios(value: unknown): AiFeatureBudgetRatios {
  if (value === undefined || value === null || value === '') {
    return { ...DEFAULT_AI_FEATURE_DAILY_BUDGET_RATIOS };
  }
  if (typeof value === 'object') {
    return featureBudgetRatiosSchema.parse(value);
  }
  if (typeof value !== 'string') {
    throw new Error('AI_FEATURE_DAILY_BUDGET_RATIOS must be a JSON object');
  }
  try {
    return featureBudgetRatiosSchema.parse(JSON.parse(value));
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error('AI_FEATURE_DAILY_BUDGET_RATIOS must be valid JSON');
    }
    throw error;
  }
}

export interface AiPersonalCoursesConfig {
  enabled: boolean;
  platformDailyBudgetUsd: number;
  userDailyPlatformTokens: number;
  userDailyByokTokens: number;
  featureDailyBudgetRatios: AiFeatureBudgetRatios;
  budgetWarnRatio: number;
  budgetStopRatio: number;
  providerTimeoutMs: number;
  providerUsageGraceMs: number;
  jobWorkerEnabled: boolean;
  jobConcurrency: number;
  jobDispatchIntervalMs: number;
  jobEnqueueLeaseMs: number;
  jobExecutionLeaseMs: number;
  jobHeartbeatIntervalMs: number;
  jobReconcileAgeMs: number;
  jobQueuePrefix: string;
  workerHeartbeatIntervalMs: number;
  workerHeartbeatTtlMs: number;
  jobUserConcurrency: number;
  jobSemaphoreTtlMs: number;
  coursePlanReservedTokens: number;
  coursePlanReservedCostUsd: number;
  budgetReservationTtlMs: number;
  operationsAlertWebhookUrl?: string;
  operationsAlertCooldownMs: number;
}

/**
 * Validates and normalizes the Phase 0 AI personal-course environment.
 * The returned object is consumed by Nest ConfigModule, so feature code can use
 * typed values rather than reparsing process.env at every call site.
 */
export function validateAiPersonalCourseEnv(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const nodeEnv = z.preprocess(
    (value) => (value === undefined || value === '' ? 'development' : value),
    z.enum(['development', 'test', 'production']),
  ).parse(raw.NODE_ENV);
  const defaultPlatformBudget = nodeEnv === 'test' ? 1 : 10;
  const rawPlatformBudget = raw.AI_PLATFORM_DAILY_BUDGET_USD;

  if (nodeEnv === 'production' && (rawPlatformBudget === undefined || rawPlatformBudget === '')) {
    throw new Error('AI_PLATFORM_DAILY_BUDGET_USD is required in production');
  }

  try {
    const enabled = strictBoolean.parse(raw.AI_PERSONAL_COURSES_ENABLED);
    const platformDailyBudgetUsd = z.preprocess(
      (value) => (value === undefined || value === '' ? defaultPlatformBudget : Number(value)),
      z.number().positive(),
    ).parse(rawPlatformBudget);
    const userDailyPlatformTokens = positiveInteger(200_000).parse(
      raw.AI_USER_DAILY_PLATFORM_TOKENS,
    );
    const userDailyByokTokens = positiveInteger(500_000).parse(
      raw.AI_USER_DAILY_BYOK_TOKENS,
    );
    const featureDailyBudgetRatios = parseFeatureBudgetRatios(
      raw.AI_FEATURE_DAILY_BUDGET_RATIOS,
    );
    const budgetWarnRatio = ratio(0.8).parse(raw.AI_BUDGET_WARN_RATIO);
    const budgetStopRatio = ratio(1).parse(raw.AI_BUDGET_STOP_RATIO);
    const providerTimeoutMs = positiveInteger(60_000).parse(raw.AI_PROVIDER_TIMEOUT_MS);
    const providerUsageGraceMs = nonNegativeInteger(30_000).parse(
      raw.AI_PROVIDER_USAGE_GRACE_MS,
    );
    const jobWorkerEnabled = strictBoolean.parse(raw.AI_JOB_WORKER_ENABLED);
    const jobConcurrency = positiveInteger(2).parse(raw.AI_JOB_CONCURRENCY);
    const jobDispatchIntervalMs = positiveInteger(1_000).parse(
      raw.AI_JOB_DISPATCH_INTERVAL_MS,
    );
    const jobEnqueueLeaseMs = positiveInteger(30_000).parse(
      raw.AI_JOB_ENQUEUE_LEASE_MS,
    );
    const jobExecutionLeaseMs = positiveInteger(30_000).parse(
      raw.AI_JOB_EXECUTION_LEASE_MS,
    );
    const jobHeartbeatIntervalMs = positiveInteger(10_000).parse(
      raw.AI_JOB_HEARTBEAT_INTERVAL_MS,
    );
    const jobReconcileAgeMs = positiveInteger(60_000).parse(
      raw.AI_JOB_RECONCILE_AGE_MS,
    );
    const jobQueuePrefix = z.string().trim().min(1).default('aicourse').parse(
      raw.AI_JOB_QUEUE_PREFIX,
    );
    const workerHeartbeatIntervalMs = positiveInteger(10_000).parse(
      raw.AI_WORKER_HEARTBEAT_INTERVAL_MS,
    );
    const workerHeartbeatTtlMs = positiveInteger(30_000).parse(
      raw.AI_WORKER_HEARTBEAT_TTL_MS,
    );
    const jobUserConcurrency = positiveInteger(2).parse(raw.AI_JOB_USER_CONCURRENCY);
    const jobSemaphoreTtlMs = positiveInteger(45_000).parse(raw.AI_JOB_SEMAPHORE_TTL_MS);
    const coursePlanReservedTokens = positiveInteger(12_000).parse(
      raw.AI_COURSE_PLAN_RESERVED_TOKENS,
    );
    const coursePlanReservedCostUsd = z.preprocess(
      (value) => (value === undefined || value === '' ? 0.12 : Number(value)),
      z.number().nonnegative(),
    ).parse(raw.AI_COURSE_PLAN_RESERVED_COST_USD);
    const budgetReservationTtlMs = positiveInteger(86_400_000).parse(
      raw.AI_BUDGET_RESERVATION_TTL_MS,
    );
    const operationsAlertWebhookUrl = z.preprocess(
      (value) => (value === undefined || value === '' ? undefined : value),
      z.string().url().refine((value) => value.startsWith('https://'), 'AI alert webhook must use HTTPS').optional(),
    ).parse(raw.AI_OPS_ALERT_WEBHOOK ?? raw.AI_OPERATIONS_ALERT_WEBHOOK_URL);
    const operationsAlertCooldownMs = positiveInteger(900_000).parse(
      raw.AI_OPERATIONS_ALERT_COOLDOWN_MS,
    );

    if (budgetWarnRatio >= budgetStopRatio) {
      throw new Error('AI_BUDGET_WARN_RATIO must be lower than AI_BUDGET_STOP_RATIO');
    }
    if (nodeEnv === 'production' && enabled && !operationsAlertWebhookUrl) {
      throw new Error('AI_OPS_ALERT_WEBHOOK is required when AI personal courses are enabled in production');
    }
    if (jobHeartbeatIntervalMs >= jobExecutionLeaseMs) {
      throw new Error(
        'AI_JOB_HEARTBEAT_INTERVAL_MS must be lower than AI_JOB_EXECUTION_LEASE_MS',
      );
    }
    if (workerHeartbeatIntervalMs >= workerHeartbeatTtlMs) {
      throw new Error(
        'AI_WORKER_HEARTBEAT_INTERVAL_MS must be lower than AI_WORKER_HEARTBEAT_TTL_MS',
      );
    }
    if (jobHeartbeatIntervalMs >= jobSemaphoreTtlMs) {
      throw new Error(
        'AI_JOB_HEARTBEAT_INTERVAL_MS must be lower than AI_JOB_SEMAPHORE_TTL_MS',
      );
    }

    return {
      ...raw,
      NODE_ENV: nodeEnv,
      AI_PERSONAL_COURSES_ENABLED: enabled,
      AI_PLATFORM_DAILY_BUDGET_USD: platformDailyBudgetUsd,
      AI_USER_DAILY_PLATFORM_TOKENS: userDailyPlatformTokens,
      AI_USER_DAILY_BYOK_TOKENS: userDailyByokTokens,
      AI_FEATURE_DAILY_BUDGET_RATIOS: featureDailyBudgetRatios,
      AI_BUDGET_WARN_RATIO: budgetWarnRatio,
      AI_BUDGET_STOP_RATIO: budgetStopRatio,
      AI_PROVIDER_TIMEOUT_MS: providerTimeoutMs,
      AI_PROVIDER_USAGE_GRACE_MS: providerUsageGraceMs,
      AI_JOB_WORKER_ENABLED: jobWorkerEnabled,
      AI_JOB_CONCURRENCY: jobConcurrency,
      AI_JOB_DISPATCH_INTERVAL_MS: jobDispatchIntervalMs,
      AI_JOB_ENQUEUE_LEASE_MS: jobEnqueueLeaseMs,
      AI_JOB_EXECUTION_LEASE_MS: jobExecutionLeaseMs,
      AI_JOB_HEARTBEAT_INTERVAL_MS: jobHeartbeatIntervalMs,
      AI_JOB_RECONCILE_AGE_MS: jobReconcileAgeMs,
      AI_JOB_QUEUE_PREFIX: jobQueuePrefix,
      AI_WORKER_HEARTBEAT_INTERVAL_MS: workerHeartbeatIntervalMs,
      AI_WORKER_HEARTBEAT_TTL_MS: workerHeartbeatTtlMs,
      AI_JOB_USER_CONCURRENCY: jobUserConcurrency,
      AI_JOB_SEMAPHORE_TTL_MS: jobSemaphoreTtlMs,
      AI_COURSE_PLAN_RESERVED_TOKENS: coursePlanReservedTokens,
      AI_COURSE_PLAN_RESERVED_COST_USD: coursePlanReservedCostUsd,
      AI_BUDGET_RESERVATION_TTL_MS: budgetReservationTtlMs,
      AI_OPERATIONS_ALERT_WEBHOOK_URL: operationsAlertWebhookUrl,
      AI_OPS_ALERT_WEBHOOK: operationsAlertWebhookUrl,
      AI_OPERATIONS_ALERT_COOLDOWN_MS: operationsAlertCooldownMs,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid AI personal-course configuration: ${message}`);
  }
}

export function readAiPersonalCoursesConfig(
  config: Record<string, unknown>,
): AiPersonalCoursesConfig {
  return {
    enabled: config.AI_PERSONAL_COURSES_ENABLED === true,
    platformDailyBudgetUsd: Number(config.AI_PLATFORM_DAILY_BUDGET_USD),
    userDailyPlatformTokens: Number(config.AI_USER_DAILY_PLATFORM_TOKENS),
    userDailyByokTokens: Number(config.AI_USER_DAILY_BYOK_TOKENS),
    featureDailyBudgetRatios: config.AI_FEATURE_DAILY_BUDGET_RATIOS as AiFeatureBudgetRatios,
    budgetWarnRatio: Number(config.AI_BUDGET_WARN_RATIO),
    budgetStopRatio: Number(config.AI_BUDGET_STOP_RATIO),
    providerTimeoutMs: Number(config.AI_PROVIDER_TIMEOUT_MS),
    providerUsageGraceMs: Number(config.AI_PROVIDER_USAGE_GRACE_MS),
    jobWorkerEnabled: config.AI_JOB_WORKER_ENABLED === true,
    jobConcurrency: Number(config.AI_JOB_CONCURRENCY),
    jobDispatchIntervalMs: Number(config.AI_JOB_DISPATCH_INTERVAL_MS),
    jobEnqueueLeaseMs: Number(config.AI_JOB_ENQUEUE_LEASE_MS),
    jobExecutionLeaseMs: Number(config.AI_JOB_EXECUTION_LEASE_MS),
    jobHeartbeatIntervalMs: Number(config.AI_JOB_HEARTBEAT_INTERVAL_MS),
    jobReconcileAgeMs: Number(config.AI_JOB_RECONCILE_AGE_MS),
    jobQueuePrefix: String(config.AI_JOB_QUEUE_PREFIX),
    workerHeartbeatIntervalMs: Number(config.AI_WORKER_HEARTBEAT_INTERVAL_MS),
    workerHeartbeatTtlMs: Number(config.AI_WORKER_HEARTBEAT_TTL_MS),
    jobUserConcurrency: Number(config.AI_JOB_USER_CONCURRENCY),
    jobSemaphoreTtlMs: Number(config.AI_JOB_SEMAPHORE_TTL_MS),
    coursePlanReservedTokens: Number(config.AI_COURSE_PLAN_RESERVED_TOKENS),
    coursePlanReservedCostUsd: Number(config.AI_COURSE_PLAN_RESERVED_COST_USD),
    budgetReservationTtlMs: Number(config.AI_BUDGET_RESERVATION_TTL_MS),
    operationsAlertWebhookUrl: config.AI_OPERATIONS_ALERT_WEBHOOK_URL
      ? String(config.AI_OPERATIONS_ALERT_WEBHOOK_URL)
      : undefined,
    operationsAlertCooldownMs: Number(config.AI_OPERATIONS_ALERT_COOLDOWN_MS),
  };
}

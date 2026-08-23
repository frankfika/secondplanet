import {
  DEFAULT_AI_FEATURE_DAILY_BUDGET_RATIOS,
  readAiPersonalCoursesConfig,
  validateAiPersonalCourseEnv,
} from './ai-personal-courses.config';

describe('validateAiPersonalCourseEnv', () => {
  it('keeps the feature disabled and applies development defaults', () => {
    const result = validateAiPersonalCourseEnv({ NODE_ENV: 'development' });

    expect(readAiPersonalCoursesConfig(result)).toEqual({
      enabled: false,
      platformDailyBudgetUsd: 10,
      userDailyPlatformTokens: 200_000,
      userDailyByokTokens: 500_000,
      featureDailyBudgetRatios: DEFAULT_AI_FEATURE_DAILY_BUDGET_RATIOS,
      budgetWarnRatio: 0.8,
      budgetStopRatio: 1,
      providerTimeoutMs: 60_000,
      providerUsageGraceMs: 30_000,
      jobWorkerEnabled: false,
      jobConcurrency: 2,
      jobDispatchIntervalMs: 1_000,
      jobEnqueueLeaseMs: 30_000,
      jobExecutionLeaseMs: 30_000,
      jobHeartbeatIntervalMs: 10_000,
      jobReconcileAgeMs: 60_000,
      jobQueuePrefix: 'aicourse',
      workerHeartbeatIntervalMs: 10_000,
      workerHeartbeatTtlMs: 30_000,
      jobUserConcurrency: 2,
      jobSemaphoreTtlMs: 45_000,
      coursePlanReservedTokens: 12_000,
      coursePlanReservedCostUsd: 0.12,
      budgetReservationTtlMs: 86_400_000,
      operationsAlertWebhookUrl: undefined,
      operationsAlertCooldownMs: 900_000,
    });
  });

  it('uses the smaller test budget and parses strict scalar values', () => {
    const result = validateAiPersonalCourseEnv({
      NODE_ENV: 'test',
      AI_PERSONAL_COURSES_ENABLED: 'true',
      AI_PROVIDER_TIMEOUT_MS: '45000',
      AI_PROVIDER_USAGE_GRACE_MS: '0',
      AI_JOB_WORKER_ENABLED: 'true',
      AI_JOB_CONCURRENCY: '4',
    });

    expect(result.AI_PERSONAL_COURSES_ENABLED).toBe(true);
    expect(result.AI_PLATFORM_DAILY_BUDGET_USD).toBe(1);
    expect(result.AI_PROVIDER_TIMEOUT_MS).toBe(45_000);
    expect(result.AI_PROVIDER_USAGE_GRACE_MS).toBe(0);
    expect(result.AI_JOB_WORKER_ENABLED).toBe(true);
    expect(result.AI_JOB_CONCURRENCY).toBe(4);
  });

  it('requires an explicit positive platform budget in production', () => {
    expect(() => validateAiPersonalCourseEnv({ NODE_ENV: 'production' })).toThrow(
      'AI_PLATFORM_DAILY_BUDGET_USD is required in production',
    );
    expect(() =>
      validateAiPersonalCourseEnv({
        NODE_ENV: 'production',
        AI_PLATFORM_DAILY_BUDGET_USD: '0',
      }),
    ).toThrow('Invalid AI personal-course configuration');
  });

  it('rejects an unknown NODE_ENV instead of falling back to development', () => {
    expect(() => validateAiPersonalCourseEnv({ NODE_ENV: 'prod' })).toThrow();
  });

  it('rejects ambiguous booleans and invalid ratio ordering', () => {
    expect(() =>
      validateAiPersonalCourseEnv({ AI_PERSONAL_COURSES_ENABLED: 'yes' }),
    ).toThrow('Invalid AI personal-course configuration');
    expect(() =>
      validateAiPersonalCourseEnv({
        AI_BUDGET_WARN_RATIO: '1',
        AI_BUDGET_STOP_RATIO: '1',
      }),
    ).toThrow('AI_BUDGET_WARN_RATIO must be lower than AI_BUDGET_STOP_RATIO');
  });

  it('accepts JSON feature ratios only when all keys sum to one', () => {
    const valid = JSON.stringify({
      course_plan: 0.2,
      lesson_content: 0.4,
      lesson_variant: 0.1,
      assessment_generate: 0.1,
      assessment_grade: 0.1,
      tutor: 0.1,
    });
    expect(
      validateAiPersonalCourseEnv({ AI_FEATURE_DAILY_BUDGET_RATIOS: valid })
        .AI_FEATURE_DAILY_BUDGET_RATIOS,
    ).toEqual(JSON.parse(valid));

    expect(() =>
      validateAiPersonalCourseEnv({
        AI_FEATURE_DAILY_BUDGET_RATIOS: JSON.stringify({
          ...DEFAULT_AI_FEATURE_DAILY_BUDGET_RATIOS,
          tutor: 0.2,
        }),
      }),
    ).toThrow('AI feature budget ratios must sum to 1');
  });

  it('requires heartbeat to renew before the execution lease expires', () => {
    expect(() =>
      validateAiPersonalCourseEnv({
        AI_JOB_HEARTBEAT_INTERVAL_MS: '30000',
        AI_JOB_EXECUTION_LEASE_MS: '30000',
      }),
    ).toThrow(
      'AI_JOB_HEARTBEAT_INTERVAL_MS must be lower than AI_JOB_EXECUTION_LEASE_MS',
    );
  });

  it('requires worker heartbeat to renew before its Redis TTL expires', () => {
    expect(() =>
      validateAiPersonalCourseEnv({
        AI_WORKER_HEARTBEAT_INTERVAL_MS: '30000',
        AI_WORKER_HEARTBEAT_TTL_MS: '30000',
      }),
    ).toThrow(
      'AI_WORKER_HEARTBEAT_INTERVAL_MS must be lower than AI_WORKER_HEARTBEAT_TTL_MS',
    );
  });

  it('accepts only HTTPS operations alert webhooks and normalizes cooldown', () => {
    expect(validateAiPersonalCourseEnv({
      AI_OPERATIONS_ALERT_WEBHOOK_URL: 'https://alerts.example.test/hook',
      AI_OPERATIONS_ALERT_COOLDOWN_MS: '120000',
    })).toMatchObject({
      AI_OPERATIONS_ALERT_WEBHOOK_URL: 'https://alerts.example.test/hook',
      AI_OPERATIONS_ALERT_COOLDOWN_MS: 120000,
    });
    expect(() => validateAiPersonalCourseEnv({
      AI_OPERATIONS_ALERT_WEBHOOK_URL: 'http://127.0.0.1/hook',
    })).toThrow('AI alert webhook must use HTTPS');
  });

  it('requires the canonical ops webhook when production enables personal courses', () => {
    expect(() => validateAiPersonalCourseEnv({
      NODE_ENV: 'production', AI_PERSONAL_COURSES_ENABLED: 'true', AI_PLATFORM_DAILY_BUDGET_USD: '10',
    })).toThrow('AI_OPS_ALERT_WEBHOOK is required');
    expect(validateAiPersonalCourseEnv({
      NODE_ENV: 'production', AI_PERSONAL_COURSES_ENABLED: 'true', AI_PLATFORM_DAILY_BUDGET_USD: '10',
      AI_OPS_ALERT_WEBHOOK: 'https://alerts.invalid.test/hook',
    }).AI_OPS_ALERT_WEBHOOK).toBe('https://alerts.invalid.test/hook');
  });
});

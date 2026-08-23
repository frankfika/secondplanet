import { ConfigService } from '@nestjs/config';
import {
  AiBudgetReservationStatus,
  Prisma,
} from '@prisma/client';
import { AiBudgetService } from './ai-budget.service';
import {
  AiBudgetExecutionConflictException,
  AiBudgetExceededException,
  ReserveAiBudgetInput,
} from './ai-budget.types';

const NOW = new Date('2026-08-22T08:00:00.000Z');
const EXPIRES_AT = new Date('2026-08-23T08:00:00.000Z');

function reservation(overrides: Record<string, unknown> = {}) {
  return {
    id: `reservation-${Math.random()}`,
    userId: 'user-1',
    projectId: 'project-1',
    jobId: 'job-1',
    requestKey: 'request-1',
    executionNo: 1,
    feature: 'course_plan',
    providerSource: 'platform',
    periodKey: '2026-08-22',
    reservedTokens: 1_000,
    reservedCost: new Prisma.Decimal('0.5'),
    actualTokens: null,
    actualCost: null,
    status: AiBudgetReservationStatus.reserved,
    expiresAt: EXPIRES_AT,
    createdAt: NOW,
    settledAt: null,
    ...overrides,
  };
}

function input(overrides: Partial<ReserveAiBudgetInput> = {}): ReserveAiBudgetInput {
  return {
    userId: 'user-1',
    projectId: 'project-1',
    jobId: 'job-1',
    requestKey: 'request-1',
    executionNo: 1,
    feature: 'course_plan',
    providerSource: 'platform',
    reservedTokens: 1_000,
    reservedCost: '0.5',
    expiresAt: EXPIRES_AT,
    ...overrides,
  };
}

function makeHarness(options: {
  reservations?: ReturnType<typeof reservation>[];
  runtime?: { personalCoursesDisabled: boolean; platformProviderBudgetDisabled: boolean };
  jobs?: Record<string, { providerRequestStartedAt: Date | null; providerRequestDeadlineAt: Date | null }>;
  config?: Record<string, unknown>;
} = {}) {
  const reservations = [...(options.reservations ?? [])];
  const usages: Record<string, unknown>[] = [];
  const jobs = options.jobs ?? {
    'job-1': { providerRequestStartedAt: null, providerRequestDeadlineAt: null },
  };
  const runtime = {
    id: 1,
    personalCoursesDisabled: false,
    platformProviderBudgetDisabled: false,
    platformBudgetDisabledAt: null as Date | null,
    ...options.runtime,
  };
  const transactionOptions: unknown[] = [];

  const tx = {
    aiBudgetReservation: {
      findUnique: jest.fn(async ({ where, include }: any) => {
        const key = where.requestKey_executionNo;
        const row = reservations.find(
          (item) => item.requestKey === key.requestKey && item.executionNo === key.executionNo,
        );
        if (!row) return null;
        if (!include?.job) return row;
        return { ...row, job: row.jobId ? { id: row.jobId, ...jobs[row.jobId] } : null };
      }),
      findMany: jest.fn(async ({ where }: any) => reservations.filter((row) => {
        if (where.userId !== undefined && row.userId !== where.userId) return false;
        if (where.feature !== undefined && row.feature !== where.feature) return false;
        if (row.providerSource !== where.providerSource || row.periodKey !== where.periodKey) return false;
        return where.status.in.includes(row.status);
      }).map((row) => ({
        status: row.status,
        reservedTokens: row.reservedTokens,
        reservedCost: row.reservedCost,
        actualTokens: row.actualTokens,
        actualCost: row.actualCost,
      }))),
      create: jest.fn(async ({ data }: any) => {
        const row = reservation({
          ...data,
          id: `reservation-${reservations.length + 1}`,
          projectId: data.projectId ?? null,
          jobId: data.jobId ?? null,
          reservedCost: new Prisma.Decimal(data.reservedCost),
        });
        reservations.push(row);
        return row;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const row = reservations.find((item) => item.id === where.id);
        if (!row) throw new Error('missing fake reservation');
        Object.assign(row, data, {
          actualCost: data.actualCost === undefined
            ? row.actualCost
            : new Prisma.Decimal(data.actualCost),
        });
        return row;
      }),
    },
    aiRuntimeControl: {
      findUnique: jest.fn(async () => runtime),
      updateMany: jest.fn(async ({ where, data }: any) => {
        if (runtime.id !== where.id ||
          (where.platformProviderBudgetDisabled !== undefined &&
            runtime.platformProviderBudgetDisabled !== where.platformProviderBudgetDisabled)) {
          return { count: 0 };
        }
        Object.assign(runtime, data);
        return { count: 1 };
      }),
    },
    aiGenerationJob: {
      updateMany: jest.fn(async ({ where, data }: any) => {
        const job = jobs[where.id];
        if (!job || (where.providerRequestStartedAt === null && job.providerRequestStartedAt)) {
          return { count: 0 };
        }
        Object.assign(job, data);
        return { count: 1 };
      }),
      findUnique: jest.fn(async ({ where }: any) => jobs[where.id] ?? null),
    },
    aiUsage: {
      create: jest.fn(async ({ data }: any) => {
        usages.push(data);
        return data;
      }),
    },
  };

  const prisma = {
    ...tx,
    $transaction: jest.fn(async (work: any, transactionOption: unknown) => {
      transactionOptions.push(transactionOption);
      return work(tx);
    }),
  };
  const configValues: Record<string, unknown> = {
    AI_PLATFORM_DAILY_BUDGET_USD: 10,
    AI_USER_DAILY_PLATFORM_TOKENS: 200_000,
    AI_USER_DAILY_BYOK_TOKENS: 500_000,
    AI_FEATURE_DAILY_BUDGET_RATIOS: {
      course_plan: 0.15,
      lesson_content: 0.45,
      lesson_variant: 0.1,
      assessment_generate: 0.1,
      assessment_grade: 0.1,
      tutor: 0.1,
    },
    AI_BUDGET_WARN_RATIO: 0.8,
    AI_BUDGET_STOP_RATIO: 1,
    AI_PROVIDER_TIMEOUT_MS: 60_000,
    AI_PROVIDER_USAGE_GRACE_MS: 30_000,
    ...options.config,
  };
  const config = { get: jest.fn((key: string) => configValues[key]) };
  const service = new AiBudgetService(
    prisma as any,
    config as unknown as ConfigService,
  );
  return { service, prisma, tx, reservations, usages, jobs, runtime, transactionOptions };
}

describe('AiBudgetService', () => {
  it('reserves platform budget atomically in a serializable transaction', async () => {
    const harness = makeHarness();

    const result = await harness.service.reserve(input(), NOW);

    expect(result.idempotent).toBe(false);
    expect(result.reservation.periodKey).toBe('2026-08-22');
    expect(result.reservation.status).toBe(AiBudgetReservationStatus.reserved);
    expect(harness.transactionOptions).toEqual([
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ]);
  });

  it('replays the same execution without consuming quota twice', async () => {
    const harness = makeHarness();

    const first = await harness.service.reserve(input(), NOW);
    const second = await harness.service.reserve(input(), NOW);

    expect(second.idempotent).toBe(true);
    expect(second.reservation.id).toBe(first.reservation.id);
    expect(harness.reservations).toHaveLength(1);
  });

  it('creates an independent reservation for a manual retry execution', async () => {
    const harness = makeHarness();

    await harness.service.reserve(input(), NOW);
    const retried = await harness.service.reserve(input({
      executionNo: 2,
      jobId: 'job-2',
    }), NOW);

    expect(retried.idempotent).toBe(false);
    expect(retried.reservation.executionNo).toBe(2);
    expect(harness.reservations).toHaveLength(2);
  });

  it('rejects an execution-key replay with changed immutable budget inputs', async () => {
    const harness = makeHarness({ reservations: [reservation()] });

    await expect(
      harness.service.reserve(input({ reservedTokens: 2_000 }), NOW),
    ).rejects.toBeInstanceOf(AiBudgetExecutionConflictException);
  });

  it('enforces per-user platform token allowance', async () => {
    const harness = makeHarness({
      reservations: [reservation({
        id: 'old', requestKey: 'old', jobId: 'old-job', reservedTokens: 199_500,
      })],
    });

    await expect(harness.service.reserve(input(), NOW)).rejects.toMatchObject({
      code: 'BUDGET_EXCEEDED',
      reason: 'USER_DAILY_TOKENS',
    });
    expect(harness.reservations).toHaveLength(1);
  });

  it('enforces feature cost allowance independently of global platform cost', async () => {
    const harness = makeHarness({
      reservations: [reservation({
        id: 'old', requestKey: 'old', jobId: 'old-job', reservedCost: new Prisma.Decimal('1.2'),
      })],
    });

    await expect(harness.service.reserve(input(), NOW)).rejects.toMatchObject({
      reason: 'FEATURE_DAILY_COST',
    });
    expect(harness.runtime.platformProviderBudgetDisabled).toBe(false);
  });

  it('counts settled actual usage, keeps active reservations, and excludes releases', async () => {
    const harness = makeHarness({
      config: { AI_USER_DAILY_PLATFORM_TOKENS: 2_100 },
      reservations: [
        reservation({
          id: 'settled', requestKey: 'settled', jobId: 'settled',
          status: AiBudgetReservationStatus.settled,
          reservedTokens: 10_000, actualTokens: 500,
          reservedCost: new Prisma.Decimal('1'), actualCost: new Prisma.Decimal('0.2'),
        }),
        reservation({
          id: 'active', requestKey: 'active', jobId: 'active',
          reservedTokens: 500, reservedCost: new Prisma.Decimal('0.2'),
        }),
        reservation({
          id: 'released', requestKey: 'released', jobId: 'released',
          status: AiBudgetReservationStatus.released,
          reservedTokens: 100_000, reservedCost: new Prisma.Decimal('100'),
        }),
      ],
    });

    await expect(harness.service.reserve(input(), NOW)).resolves.toMatchObject({
      idempotent: false,
    });
  });

  it('commits the platform switch when a reservation would exceed the stop threshold', async () => {
    const existing = [
      reservation({ id: 'a', requestKey: 'a', jobId: 'a', feature: 'lesson_content', reservedCost: new Prisma.Decimal('4.5') }),
      reservation({ id: 'b', requestKey: 'b', jobId: 'b', feature: 'lesson_variant', reservedCost: new Prisma.Decimal('1') }),
      reservation({ id: 'c', requestKey: 'c', jobId: 'c', feature: 'assessment_generate', reservedCost: new Prisma.Decimal('1') }),
      reservation({ id: 'd', requestKey: 'd', jobId: 'd', feature: 'assessment_grade', reservedCost: new Prisma.Decimal('1') }),
      reservation({ id: 'e', requestKey: 'e', jobId: 'e', feature: 'tutor', reservedCost: new Prisma.Decimal('1') }),
      reservation({ id: 'f', requestKey: 'f', jobId: 'f', feature: 'course_plan', reservedCost: new Prisma.Decimal('1.4') }),
    ];
    const harness = makeHarness({ reservations: existing });

    await expect(
      harness.service.reserve(input({ reservedCost: '0.2' }), NOW),
    ).rejects.toBeInstanceOf(AiBudgetExceededException);
    expect(harness.runtime.platformProviderBudgetDisabled).toBe(true);
    expect(harness.reservations).toHaveLength(existing.length);
  });

  it('allows the reservation that reaches 100%, then disables later platform reservations', async () => {
    const existing = [
      reservation({ id: 'a', requestKey: 'a', jobId: 'a', feature: 'lesson_content', reservedCost: new Prisma.Decimal('4.5') }),
      reservation({ id: 'b', requestKey: 'b', jobId: 'b', feature: 'lesson_variant', reservedCost: new Prisma.Decimal('1') }),
      reservation({ id: 'c', requestKey: 'c', jobId: 'c', feature: 'assessment_generate', reservedCost: new Prisma.Decimal('1') }),
      reservation({ id: 'd', requestKey: 'd', jobId: 'd', feature: 'assessment_grade', reservedCost: new Prisma.Decimal('1') }),
      reservation({ id: 'e', requestKey: 'e', jobId: 'e', feature: 'tutor', reservedCost: new Prisma.Decimal('1') }),
      reservation({ id: 'f', requestKey: 'f', jobId: 'f', feature: 'course_plan', reservedCost: new Prisma.Decimal('1') }),
    ];
    const harness = makeHarness({ reservations: existing });

    const result = await harness.service.reserve(input(), NOW);

    expect(result.warningThresholdReached).toBe(true);
    expect(result.platformBudgetDisabled).toBe(true);
    expect(harness.runtime.platformProviderBudgetDisabled).toBe(true);
  });

  it('keeps BYOK available while the platform switch is open and enforces BYOK tokens', async () => {
    const harness = makeHarness({
      runtime: { personalCoursesDisabled: false, platformProviderBudgetDisabled: true },
      config: { AI_USER_DAILY_BYOK_TOKENS: 1_500 },
    });
    const byok = input({ providerSource: 'byok', reservedCost: 0 });

    await expect(harness.service.reserve(byok, NOW)).resolves.toMatchObject({
      idempotent: false,
    });
    await expect(harness.service.reserve({
      ...byok,
      requestKey: 'request-2',
      jobId: 'job-2',
      reservedTokens: 600,
    }, NOW)).rejects.toMatchObject({ reason: 'USER_DAILY_TOKENS' });
    expect(harness.runtime.platformProviderBudgetDisabled).toBe(true);
  });

  it.each(['platform', 'byok'] as const)(
    'blocks %s reservations only when the global personal-course kill switch is open',
    async (providerSource) => {
      const harness = makeHarness({
        runtime: { personalCoursesDisabled: true, platformProviderBudgetDisabled: false },
      });

      await expect(harness.service.reserve(input({
        providerSource,
        reservedCost: providerSource === 'byok' ? 0 : '0.5',
      }), NOW)).rejects.toThrow('AI_PERSONAL_COURSES_DISABLED');
      expect(harness.reservations).toHaveLength(0);
    },
  );

  it('rejects platform reservations while its runtime budget switch is open', async () => {
    const harness = makeHarness({
      runtime: { personalCoursesDisabled: false, platformProviderBudgetDisabled: true },
    });

    await expect(harness.service.reserve(input(), NOW)).rejects.toMatchObject({
      code: 'BUDGET_EXCEEDED',
      reason: 'PLATFORM_BUDGET_DISABLED',
    });
    expect(harness.reservations).toHaveLength(0);
  });

  it('requires BYOK reservations to carry zero platform cost', async () => {
    const harness = makeHarness();

    await expect(harness.service.reserve(input({
      providerSource: 'byok',
      reservedCost: '0.01',
    }), NOW)).rejects.toThrow('BYOK reservedCost must be zero');
    expect(harness.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('retries a serializable transaction conflict', async () => {
    const harness = makeHarness();
    const conflict = new Prisma.PrismaClientKnownRequestError('transaction conflict', {
      code: 'P2034',
      clientVersion: '6.2.0',
    });
    harness.prisma.$transaction.mockRejectedValueOnce(conflict);

    await expect(harness.service.reserve(input(), NOW)).resolves.toMatchObject({
      idempotent: false,
    });
    expect(harness.prisma.$transaction).toHaveBeenCalledTimes(2);
  });

  it('settles once with actual usage and rejects a changed replay', async () => {
    const harness = makeHarness({ reservations: [reservation()] });

    const settled = await harness.service.settle({
      requestKey: 'request-1', executionNo: 1, actualTokens: 750, actualCost: '0.35', settledAt: NOW,
    });
    const replay = await harness.service.settle({
      requestKey: 'request-1', executionNo: 1, actualTokens: 750, actualCost: '0.35', settledAt: NOW,
    });

    expect(settled.status).toBe(AiBudgetReservationStatus.settled);
    expect(replay.id).toBe(settled.id);
    await expect(harness.service.settle({
      requestKey: 'request-1', executionNo: 1, actualTokens: 751, actualCost: '0.35',
    })).rejects.toBeInstanceOf(AiBudgetExecutionConflictException);
  });

  it('releases only reservations whose provider request never started', async () => {
    const uncalled = makeHarness({ reservations: [reservation()] });
    const released = await uncalled.service.releaseUncalled({ requestKey: 'request-1', executionNo: 1 });
    expect(released.status).toBe(AiBudgetReservationStatus.released);
    expect(released.actualTokens).toBe(0);

    const called = makeHarness({
      reservations: [reservation()],
      jobs: {
        'job-1': {
          providerRequestStartedAt: NOW,
          providerRequestDeadlineAt: new Date(NOW.getTime() + 60_000),
        },
      },
    });
    await expect(
      called.service.releaseUncalled({ requestKey: 'request-1', executionNo: 1 }),
    ).rejects.toThrow('AI_PROVIDER_REQUEST_ALREADY_STARTED');
    expect(called.reservations[0].status).toBe(AiBudgetReservationStatus.reserved);
  });

  it('fails closed when release has no linked job evidence', async () => {
    const harness = makeHarness({
      reservations: [reservation({ jobId: null })],
    });

    await expect(
      harness.service.releaseUncalled({ requestKey: 'request-1', executionNo: 1 }),
    ).rejects.toThrow('AI_BUDGET_JOB_EVIDENCE_MISSING');
    expect(harness.reservations[0].status).toBe(AiBudgetReservationStatus.reserved);
  });

  it('records a fixed provider deadline idempotently', async () => {
    const harness = makeHarness();

    const first = await harness.service.recordProviderRequestStarted('job-1', NOW);
    const second = await harness.service.recordProviderRequestStarted(
      'job-1', new Date(NOW.getTime() + 10_000),
    );

    expect(first.providerRequestDeadlineAt).toEqual(new Date(NOW.getTime() + 60_000));
    expect(second.providerRequestStartedAt).toEqual(NOW);
    expect(second.providerRequestDeadlineAt).toEqual(first.providerRequestDeadlineAt);
  });

  it('conservatively settles unknown provider usage only after deadline plus grace', async () => {
    const deadline = new Date(NOW.getTime() + 60_000);
    const harness = makeHarness({
      reservations: [reservation({ providerSource: 'byok', reservedCost: new Prisma.Decimal(0) })],
      jobs: {
        'job-1': { providerRequestStartedAt: NOW, providerRequestDeadlineAt: deadline },
      },
    });
    const key = { requestKey: 'request-1', executionNo: 1 };

    await expect(
      harness.service.settleUnknownUsage(key, new Date(deadline.getTime() + 29_999)),
    ).rejects.toThrow('AI_PROVIDER_USAGE_GRACE_ACTIVE');
    const settled = await harness.service.settleUnknownUsage(
      key,
      new Date(deadline.getTime() + 30_000),
    );
    const replay = await harness.service.settleUnknownUsage(
      key,
      new Date(deadline.getTime() + 40_000),
    );

    expect(settled.status).toBe(AiBudgetReservationStatus.settled);
    expect(settled.actualTokens).toBe(settled.reservedTokens);
    expect(replay.id).toBe(settled.id);
    expect(harness.usages).toHaveLength(1);
    expect(harness.usages[0]).toMatchObject({
      status: 'PROVIDER_USAGE_UNKNOWN',
      usageEstimated: true,
      tokensIn: settled.reservedTokens,
      tokensOut: 0,
    });
  });

  it('rejects a provider deadline that was extended beyond the frozen timeout', async () => {
    const harness = makeHarness({
      reservations: [reservation()],
      jobs: {
        'job-1': {
          providerRequestStartedAt: NOW,
          providerRequestDeadlineAt: new Date(NOW.getTime() + 120_000),
        },
      },
    });

    await expect(harness.service.settleUnknownUsage(
      { requestKey: 'request-1', executionNo: 1 },
      new Date(NOW.getTime() + 300_000),
    )).rejects.toThrow('AI_PROVIDER_DEADLINE_INVALID');
    expect(harness.reservations[0].status).toBe(AiBudgetReservationStatus.reserved);
    expect(harness.usages).toHaveLength(0);
  });
});

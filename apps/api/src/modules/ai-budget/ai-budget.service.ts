import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AiBudgetReservation,
  AiBudgetReservationStatus,
  Prisma,
} from '@prisma/client';
import {
  AI_FEATURE_BUDGET_KEYS,
  AiFeatureBudgetRatios,
  DEFAULT_AI_FEATURE_DAILY_BUDGET_RATIOS,
} from '../../config/ai-personal-courses.config';
import { PrismaService } from '../prisma/prisma.service';
import {
  AiBudgetExecutionConflictException,
  AiBudgetExecutionKey,
  AiBudgetExceededException,
  AiBudgetProviderSource,
  AiBudgetReserveResult,
  ReserveAiBudgetInput,
  SettleAiBudgetInput,
} from './ai-budget.types';

type TransactionClient = Prisma.TransactionClient;

interface LedgerRow {
  status: AiBudgetReservationStatus;
  reservedTokens: number;
  reservedCost: Prisma.Decimal;
  actualTokens: number | null;
  actualCost: Prisma.Decimal | null;
}

interface LedgerUsage {
  tokens: number;
  cost: Prisma.Decimal;
}

type ReserveDecision =
  | { allowed: true; result: AiBudgetReserveResult }
  | {
      allowed: false;
      reason: ConstructorParameters<typeof AiBudgetExceededException>[0];
      retryAfter: number;
    };

const SERIALIZABLE_RETRIES = 3;

@Injectable()
export class AiBudgetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Reserves the worst-case allowance for one immutable job execution. The
   * SERIALIZABLE transaction makes quota aggregation and ledger insertion one
   * atomic decision; P2002/P2034 races are retried and converge on the same
   * requestKey+executionNo row.
   */
  async reserve(input: ReserveAiBudgetInput, now = new Date()): Promise<AiBudgetReserveResult> {
    this.validateReserveInput(input, now);
    let decision: ReserveDecision;
    try {
      decision = await this.serializable((tx) => this.reserveInTransaction(tx, input, now));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AiBudgetExecutionConflictException();
      }
      throw error;
    }
    if (!decision.allowed) {
      throw new AiBudgetExceededException(decision.reason, decision.retryAfter);
    }
    return decision.result;
  }

  /**
   * Transaction-aware variant for the API path that creates a job and its
   * reservation together. Callers must use a SERIALIZABLE transaction and let
   * a denied decision commit before translating it to an HTTP/job failure.
   */
  async reserveInTransaction(
    tx: TransactionClient,
    input: ReserveAiBudgetInput,
    now = new Date(),
  ): Promise<ReserveDecision> {
    this.validateReserveInput(input, now);
    const periodKey = this.periodKey(now);
    const existing = await tx.aiBudgetReservation.findUnique({
      where: {
        requestKey_executionNo: {
          requestKey: input.requestKey,
          executionNo: input.executionNo,
        },
      },
    });
    if (existing) {
      this.assertSameExecution(existing, input);
      return {
        allowed: true,
        result: {
          reservation: existing,
          idempotent: true,
          warningThresholdReached: false,
          platformBudgetDisabled: false,
        },
      };
    }

    const runtime = await tx.aiRuntimeControl.findUnique({ where: { id: 1 } });
    if (!runtime) throw new ServiceUnavailableException('AI_RUNTIME_CONTROL_MISSING');
    if (runtime.personalCoursesDisabled) {
      throw new ServiceUnavailableException('AI_PERSONAL_COURSES_DISABLED');
    }

    const retryAfter = this.secondsUntilNextPeriod(now);
    if (input.providerSource === 'platform' && runtime.platformProviderBudgetDisabled) {
      return { allowed: false, reason: 'PLATFORM_BUDGET_DISABLED', retryAfter };
    }

    const userUsage = await this.readUsage(tx, {
      userId: input.userId,
      providerSource: input.providerSource,
      periodKey,
    });
    const userTokenLimit = input.providerSource === 'platform'
      ? this.numberConfig('AI_USER_DAILY_PLATFORM_TOKENS', 200_000)
      : this.numberConfig('AI_USER_DAILY_BYOK_TOKENS', 500_000);
    if (userUsage.tokens + input.reservedTokens > userTokenLimit) {
      return { allowed: false, reason: 'USER_DAILY_TOKENS', retryAfter };
    }

    const reservedCost = this.decimal(input.reservedCost);
    let warningThresholdReached = false;
    let platformBudgetDisabled = false;
    if (input.providerSource === 'platform') {
      const platformUsage = await this.readUsage(tx, {
        providerSource: 'platform',
        periodKey,
      });
      const featureUsage = await this.readUsage(tx, {
        feature: input.feature,
        providerSource: 'platform',
        periodKey,
      });
      const dailyBudget = this.decimal(
        this.numberConfig('AI_PLATFORM_DAILY_BUDGET_USD', 10),
      );
      const stopAt = dailyBudget.mul(this.numberConfig('AI_BUDGET_STOP_RATIO', 1));
      const warnAt = dailyBudget.mul(this.numberConfig('AI_BUDGET_WARN_RATIO', 0.8));
      const nextPlatformCost = platformUsage.cost.add(reservedCost);
      const featureCap = dailyBudget.mul(this.featureRatios()[input.feature]);
      const nextFeatureCost = featureUsage.cost.add(reservedCost);

      if (nextPlatformCost.gt(stopAt)) {
        await this.disablePlatformBudget(tx, now);
        return { allowed: false, reason: 'PLATFORM_DAILY_COST', retryAfter };
      }
      if (nextFeatureCost.gt(featureCap)) {
        return { allowed: false, reason: 'FEATURE_DAILY_COST', retryAfter };
      }
      warningThresholdReached = nextPlatformCost.gte(warnAt);
      platformBudgetDisabled = nextPlatformCost.gte(stopAt);
    }

    const reservation = await tx.aiBudgetReservation.create({
      data: {
        userId: input.userId,
        projectId: input.projectId,
        jobId: input.jobId,
        requestKey: input.requestKey,
        executionNo: input.executionNo,
        feature: input.feature,
        providerSource: input.providerSource,
        periodKey,
        reservedTokens: input.reservedTokens,
        reservedCost,
        expiresAt: input.expiresAt,
      },
    });
    if (platformBudgetDisabled) await this.disablePlatformBudget(tx, now);

    return {
      allowed: true,
      result: {
        reservation,
        idempotent: false,
        warningThresholdReached,
        platformBudgetDisabled,
      },
    };
  }

  async settle(input: SettleAiBudgetInput): Promise<AiBudgetReservation> {
    this.validateExecutionKey(input);
    this.validateNonNegativeInteger(input.actualTokens, 'actualTokens');
    const actualCost = this.decimal(input.actualCost);
    if (!actualCost.isFinite() || actualCost.isNegative()) {
      throw new BadRequestException('actualCost must be a finite non-negative amount');
    }
    const settledAt = input.settledAt ?? new Date();

    return this.serializable(async (tx) => {
      const reservation = await this.findExecution(tx, input);
      if (reservation.status === AiBudgetReservationStatus.released) {
        throw new ConflictException('AI_BUDGET_RESERVATION_RELEASED');
      }
      if (reservation.status === AiBudgetReservationStatus.settled) {
        if (
          reservation.actualTokens !== input.actualTokens ||
          !reservation.actualCost?.equals(actualCost)
        ) {
          throw new AiBudgetExecutionConflictException();
        }
        return reservation;
      }

      const settled = await tx.aiBudgetReservation.update({
        where: { id: reservation.id },
        data: {
          status: AiBudgetReservationStatus.settled,
          actualTokens: input.actualTokens,
          actualCost,
          settledAt,
        },
      });
      await this.maybeDisablePlatformAfterSettlement(tx, settled, settledAt);
      return settled;
    });
  }

  /** Releases only work that provably never started a provider request. */
  async releaseUncalled(input: AiBudgetExecutionKey): Promise<AiBudgetReservation> {
    this.validateExecutionKey(input);
    return this.serializable(async (tx) => {
      const reservation = await tx.aiBudgetReservation.findUnique({
        where: {
          requestKey_executionNo: {
            requestKey: input.requestKey,
            executionNo: input.executionNo,
          },
        },
        include: {
          job: { select: { providerRequestStartedAt: true } },
        },
      });
      if (!reservation) throw new ConflictException('AI_BUDGET_RESERVATION_NOT_FOUND');
      if (reservation.status !== AiBudgetReservationStatus.reserved) return reservation;
      if (!reservation.job) {
        throw new ConflictException('AI_BUDGET_JOB_EVIDENCE_MISSING');
      }
      if (reservation.job.providerRequestStartedAt) {
        throw new ConflictException('AI_PROVIDER_REQUEST_ALREADY_STARTED');
      }
      return tx.aiBudgetReservation.update({
        where: { id: reservation.id },
        data: {
          status: AiBudgetReservationStatus.released,
          actualTokens: 0,
          actualCost: this.decimal(0),
          settledAt: new Date(),
        },
      });
    });
  }

  /** Atomically fixes the provider deadline on first invocation. */
  async recordProviderRequestStarted(jobId: string, startedAt = new Date()) {
    if (!jobId.trim()) throw new BadRequestException('jobId is required');
    const deadlineAt = new Date(
      startedAt.getTime() + this.numberConfig('AI_PROVIDER_TIMEOUT_MS', 60_000),
    );
    await this.prisma.aiGenerationJob.updateMany({
      where: { id: jobId, providerRequestStartedAt: null },
      data: {
        providerRequestStartedAt: startedAt,
        providerRequestDeadlineAt: deadlineAt,
      },
    });
    const job = await this.prisma.aiGenerationJob.findUnique({
      where: { id: jobId },
      select: {
        providerRequestStartedAt: true,
        providerRequestDeadlineAt: true,
      },
    });
    if (!job) throw new ConflictException('AI_JOB_NOT_FOUND');
    if (!job.providerRequestStartedAt || !job.providerRequestDeadlineAt) {
      throw new ConflictException('AI_PROVIDER_DEADLINE_NOT_RECORDED');
    }
    return job;
  }

  /**
   * Reconciles a provider request whose usage is unknowable after deadline +
   * grace. The full reservation is charged and exactly one estimated usage row
   * is emitted because settlement and evidence share one transaction.
   */
  async settleUnknownUsage(
    input: AiBudgetExecutionKey,
    now = new Date(),
  ): Promise<AiBudgetReservation> {
    this.validateExecutionKey(input);
    return this.serializable(async (tx) => {
      const reservation = await tx.aiBudgetReservation.findUnique({
        where: {
          requestKey_executionNo: {
            requestKey: input.requestKey,
            executionNo: input.executionNo,
          },
        },
        include: {
          job: {
            select: {
              id: true,
              providerRequestStartedAt: true,
              providerRequestDeadlineAt: true,
            },
          },
        },
      });
      if (!reservation) throw new ConflictException('AI_BUDGET_RESERVATION_NOT_FOUND');
      if (reservation.status === AiBudgetReservationStatus.released) {
        throw new ConflictException('AI_BUDGET_RESERVATION_RELEASED');
      }
      if (reservation.status === AiBudgetReservationStatus.settled) return reservation;
      if (!reservation.job?.providerRequestStartedAt || !reservation.job.providerRequestDeadlineAt) {
        throw new ConflictException('AI_PROVIDER_REQUEST_NOT_STARTED');
      }
      const fixedDeadlineAt = new Date(
        reservation.job.providerRequestStartedAt.getTime() +
          this.numberConfig('AI_PROVIDER_TIMEOUT_MS', 60_000),
      );
      if (reservation.job.providerRequestDeadlineAt.getTime() !== fixedDeadlineAt.getTime()) {
        throw new ConflictException('AI_PROVIDER_DEADLINE_INVALID');
      }
      const eligibleAt = new Date(
        fixedDeadlineAt.getTime() +
          this.numberConfig('AI_PROVIDER_USAGE_GRACE_MS', 30_000),
      );
      if (now < eligibleAt) throw new ConflictException('AI_PROVIDER_USAGE_GRACE_ACTIVE');

      const settled = await tx.aiBudgetReservation.update({
        where: { id: reservation.id },
        data: {
          status: AiBudgetReservationStatus.settled,
          actualTokens: reservation.reservedTokens,
          actualCost: reservation.reservedCost,
          settledAt: now,
        },
      });
      await tx.aiUsage.create({
        data: {
          userId: reservation.userId,
          projectId: reservation.projectId,
          jobId: reservation.job.id,
          feature: reservation.feature,
          status: 'PROVIDER_USAGE_UNKNOWN',
          usageEstimated: true,
          tokensIn: reservation.reservedTokens,
          tokensOut: 0,
          cost: reservation.reservedCost,
        },
      });
      await this.maybeDisablePlatformAfterSettlement(tx, settled, now);
      return settled;
    });
  }

  private async readUsage(
    tx: TransactionClient,
    where: {
      userId?: string;
      feature?: string;
      providerSource: AiBudgetProviderSource;
      periodKey: string;
    },
  ): Promise<LedgerUsage> {
    const rows = await tx.aiBudgetReservation.findMany({
      where: {
        ...where,
        status: {
          in: [AiBudgetReservationStatus.reserved, AiBudgetReservationStatus.settled],
        },
      },
      select: {
        status: true,
        reservedTokens: true,
        reservedCost: true,
        actualTokens: true,
        actualCost: true,
      },
    }) as LedgerRow[];
    return rows.reduce<LedgerUsage>((usage, row) => {
      const settled = row.status === AiBudgetReservationStatus.settled;
      return {
        tokens: usage.tokens + (settled ? row.actualTokens ?? row.reservedTokens : row.reservedTokens),
        cost: usage.cost.add(settled ? row.actualCost ?? row.reservedCost : row.reservedCost),
      };
    }, { tokens: 0, cost: this.decimal(0) });
  }

  private async maybeDisablePlatformAfterSettlement(
    tx: TransactionClient,
    reservation: AiBudgetReservation,
    now: Date,
  ) {
    if (reservation.providerSource !== 'platform') return;
    const usage = await this.readUsage(tx, {
      providerSource: 'platform',
      periodKey: reservation.periodKey,
    });
    const stopAt = this.decimal(
      this.numberConfig('AI_PLATFORM_DAILY_BUDGET_USD', 10),
    ).mul(this.numberConfig('AI_BUDGET_STOP_RATIO', 1));
    if (usage.cost.gte(stopAt)) await this.disablePlatformBudget(tx, now);
  }

  private async disablePlatformBudget(tx: TransactionClient, now: Date) {
    await tx.aiRuntimeControl.updateMany({
      where: { id: 1, platformProviderBudgetDisabled: false },
      data: {
        platformProviderBudgetDisabled: true,
        platformBudgetDisabledAt: now,
      },
    });
  }

  private async findExecution(tx: TransactionClient, input: AiBudgetExecutionKey) {
    const reservation = await tx.aiBudgetReservation.findUnique({
      where: {
        requestKey_executionNo: {
          requestKey: input.requestKey,
          executionNo: input.executionNo,
        },
      },
    });
    if (!reservation) throw new ConflictException('AI_BUDGET_RESERVATION_NOT_FOUND');
    return reservation;
  }

  private assertSameExecution(
    existing: AiBudgetReservation,
    input: ReserveAiBudgetInput,
  ) {
    if (
      existing.userId !== input.userId ||
      existing.projectId !== (input.projectId ?? null) ||
      existing.jobId !== (input.jobId ?? null) ||
      existing.feature !== input.feature ||
      existing.providerSource !== input.providerSource ||
      existing.reservedTokens !== input.reservedTokens ||
      !existing.reservedCost.equals(this.decimal(input.reservedCost))
    ) {
      throw new AiBudgetExecutionConflictException();
    }
  }

  private validateReserveInput(input: ReserveAiBudgetInput, now: Date) {
    this.validateExecutionKey(input);
    if (!input.userId.trim()) throw new BadRequestException('userId is required');
    if (!input.jobId.trim()) throw new BadRequestException('jobId is required');
    if (!AI_FEATURE_BUDGET_KEYS.includes(input.feature)) {
      throw new BadRequestException('Unsupported AI budget feature');
    }
    this.validateNonNegativeInteger(input.reservedTokens, 'reservedTokens');
    if (input.reservedTokens === 0) {
      throw new BadRequestException('reservedTokens must be positive');
    }
    const cost = this.decimal(input.reservedCost);
    if (!cost.isFinite() || cost.isNegative()) {
      throw new BadRequestException('reservedCost must be a finite non-negative amount');
    }
    if (input.providerSource === 'byok' && !cost.isZero()) {
      throw new BadRequestException('BYOK reservedCost must be zero');
    }
    if (!(input.expiresAt instanceof Date) || !Number.isFinite(input.expiresAt.getTime())) {
      throw new BadRequestException('expiresAt must be a valid date');
    }
    if (input.expiresAt <= now) throw new BadRequestException('expiresAt must be in the future');
  }

  private validateExecutionKey(input: AiBudgetExecutionKey) {
    if (!input.requestKey?.trim()) throw new BadRequestException('requestKey is required');
    if (!Number.isSafeInteger(input.executionNo) || input.executionNo < 1) {
      throw new BadRequestException('executionNo must be a positive integer');
    }
  }

  private validateNonNegativeInteger(value: number, name: string) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new BadRequestException(`${name} must be a non-negative integer`);
    }
  }

  private featureRatios(): AiFeatureBudgetRatios {
    return this.config.get<AiFeatureBudgetRatios>('AI_FEATURE_DAILY_BUDGET_RATIOS') ??
      DEFAULT_AI_FEATURE_DAILY_BUDGET_RATIOS;
  }

  private numberConfig(key: string, fallback: number) {
    return this.config.get<number>(key) ?? fallback;
  }

  private decimal(value: Prisma.Decimal | string | number) {
    try {
      return new Prisma.Decimal(value);
    } catch {
      throw new BadRequestException('Invalid budget amount');
    }
  }

  private periodKey(now: Date) {
    return now.toISOString().slice(0, 10);
  }

  private secondsUntilNextPeriod(now: Date) {
    const next = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1,
    );
    return Math.max(1, Math.ceil((next - now.getTime()) / 1000));
  }

  private async serializable<T>(work: (tx: TransactionClient) => Promise<T>): Promise<T> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= SERIALIZABLE_RETRIES; attempt += 1) {
      try {
        return await this.prisma.$transaction(work, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });
      } catch (error) {
        lastError = error;
        if (!this.isRetryableTransactionError(error) || attempt === SERIALIZABLE_RETRIES) {
          throw error;
        }
      }
    }
    throw lastError;
  }

  private isRetryableTransactionError(error: unknown) {
    return error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === 'P2002' || error.code === 'P2034');
  }
}

import { HttpException, HttpStatus } from '@nestjs/common';
import { AiBudgetReservation, Prisma } from '@prisma/client';
import { AiFeatureBudgetKey } from '../../config/ai-personal-courses.config';

export type AiBudgetProviderSource = 'platform' | 'byok';

export interface ReserveAiBudgetInput {
  userId: string;
  projectId?: string;
  jobId: string;
  requestKey: string;
  executionNo: number;
  feature: AiFeatureBudgetKey;
  providerSource: AiBudgetProviderSource;
  reservedTokens: number;
  reservedCost: Prisma.Decimal | string | number;
  expiresAt: Date;
}

export interface AiBudgetExecutionKey {
  requestKey: string;
  executionNo: number;
}

export interface SettleAiBudgetInput extends AiBudgetExecutionKey {
  actualTokens: number;
  actualCost: Prisma.Decimal | string | number;
  settledAt?: Date;
}

export interface AiBudgetReserveResult {
  reservation: AiBudgetReservation;
  idempotent: boolean;
  warningThresholdReached: boolean;
  platformBudgetDisabled: boolean;
}

export type AiBudgetDenialReason =
  | 'PLATFORM_BUDGET_DISABLED'
  | 'PLATFORM_DAILY_COST'
  | 'USER_DAILY_TOKENS'
  | 'FEATURE_DAILY_COST';

export class AiBudgetExceededException extends HttpException {
  readonly code = 'BUDGET_EXCEEDED';

  constructor(
    readonly reason: AiBudgetDenialReason,
    readonly retryAfter: number,
  ) {
    super(
      { code: 'BUDGET_EXCEEDED', reason, retryAfter },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

export class AiBudgetExecutionConflictException extends HttpException {
  readonly code = 'AI_BUDGET_EXECUTION_CONFLICT';

  constructor() {
    super('AI_BUDGET_EXECUTION_CONFLICT', HttpStatus.CONFLICT);
  }
}

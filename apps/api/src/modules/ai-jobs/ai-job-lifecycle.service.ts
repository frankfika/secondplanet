import { ConflictException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiGenerationJob } from '@prisma/client';
import { AiBudgetService } from '../ai-budget/ai-budget.service';
import { PrismaService } from '../prisma/prisma.service';
import { AiJobLifecycleHooks, AiJobProcessingError } from './ai-job-processor';
import { AiJobSemaphore } from './ai-job-semaphore';

@Injectable()
export class AiJobLifecycleService extends AiJobLifecycleHooks {
  constructor(
    private readonly semaphore: AiJobSemaphore,
    private readonly budget: AiBudgetService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    super();
  }

  async acquireAttempt(job: AiGenerationJob, attemptId: string): Promise<void> {
    if (!(await this.semaphore.acquire(job.userId, attemptId))) {
      throw new AiJobProcessingError(
        'AI_USER_CONCURRENCY_LIMIT',
        true,
        'The user already has the maximum number of AI jobs running',
      );
    }
  }

  async heartbeatAttempt(job: AiGenerationJob, attemptId: string): Promise<boolean> {
    return this.semaphore.acquire(job.userId, attemptId);
  }

  async releaseAttempt(job: AiGenerationJob, attemptId: string): Promise<void> {
    await this.semaphore.release(job.userId, attemptId);
  }

  async finalFailure(job: AiGenerationJob): Promise<void> {
    await this.cleanupReservation(job);
  }

  async cancelled(job: AiGenerationJob): Promise<void> {
    await this.cleanupReservation(job);
  }

  private async cleanupReservation(job: AiGenerationJob): Promise<void> {
    const current = await this.prisma.aiGenerationJob.findUnique({
      where: { id: job.id },
      select: { providerRequestStartedAt: true, providerRequestDeadlineAt: true },
    });
    if (!current?.providerRequestStartedAt) {
      await this.ignoreMissingOrSettled(() =>
        this.budget.releaseUncalled({ requestKey: job.requestKey, executionNo: job.executionNo }),
      );
      return;
    }
    const configuredGrace = Number(this.config.get<number>('AI_PROVIDER_USAGE_GRACE_MS'));
    const graceMs = Number.isFinite(configuredGrace) ? configuredGrace : 30_000;
    if (current.providerRequestDeadlineAt && current.providerRequestDeadlineAt.getTime() + graceMs <= Date.now()) {
      await this.ignoreMissingOrSettled(() =>
        this.budget.settleUnknownUsage({ requestKey: job.requestKey, executionNo: job.executionNo }),
      );
    }
  }

  private async ignoreMissingOrSettled(work: () => Promise<unknown>): Promise<void> {
    try {
      await work();
    } catch (error) {
      if (error instanceof ConflictException) return;
      throw error;
    }
  }
}

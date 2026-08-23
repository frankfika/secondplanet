import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiBudgetReservationStatus, AiEnqueueStatus, AiJobStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { LearningProjectsService } from '../learning-projects/learning-projects.service';
import type { AiOperationsMetrics } from './ai-operations.types';
import { AiWorkerHeartbeatService } from '../ai-jobs/ai-worker-heartbeat.service';

@Injectable()
export class AiOperationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly learningProjects: LearningProjectsService,
    private readonly config: ConfigService,
    private readonly heartbeat: AiWorkerHeartbeatService,
  ) {}

  async metrics(windowMinutes = 60): Promise<AiOperationsMetrics> {
    const now = new Date();
    const since = new Date(now.getTime() - windowMinutes * 60_000);
    const periodKey = now.toISOString().slice(0, 10);
    const [pendingDispatch, queued, running, oldestQueued, stranded, finalFailed, retried,
      providerErrors, providerRequests, settled, reserved, worker] = await Promise.all([
      this.prisma.aiGenerationJob.count({ where: { status: AiJobStatus.queued, enqueueStatus: AiEnqueueStatus.pending } }),
      this.prisma.aiGenerationJob.count({ where: { status: AiJobStatus.queued } }),
      this.prisma.aiGenerationJob.count({ where: { status: AiJobStatus.running } }),
      this.prisma.aiGenerationJob.findFirst({
        where: { status: AiJobStatus.queued }, orderBy: { createdAt: 'asc' }, select: { createdAt: true },
      }),
      this.prisma.aiGenerationJob.count({
        where: { status: AiJobStatus.running, executionLeaseExpiresAt: { lte: now } },
      }),
      this.prisma.aiGenerationJob.count({ where: { status: AiJobStatus.failed, finishedAt: { gte: since } } }),
      this.prisma.aiGenerationJob.count({
        where: { updatedAt: { gte: since }, OR: [{ queueAttempts: { gt: 0 } }, { manualRetries: { gt: 0 } }] },
      }),
      this.prisma.aiUsage.count({
        where: { status: 'failed', createdAt: { gte: since }, deletedAt: null, jobId: { not: null } },
      }),
      this.prisma.aiUsage.count({
        where: { createdAt: { gte: since }, deletedAt: null, jobId: { not: null } },
      }),
      this.prisma.aiBudgetReservation.aggregate({
        where: { periodKey, status: AiBudgetReservationStatus.settled }, _sum: { actualCost: true, actualTokens: true },
      }),
      this.prisma.aiBudgetReservation.aggregate({
        where: { periodKey, status: AiBudgetReservationStatus.reserved }, _sum: { reservedCost: true, reservedTokens: true },
      }),
      this.heartbeat.read(now.getTime()),
    ]);
    const settledUsd = Number(settled._sum.actualCost ?? 0);
    const reservedUsd = Number(reserved._sum.reservedCost ?? 0);
    const budgetUsd = Number(this.config.get<number>('AI_PLATFORM_DAILY_BUDGET_USD')) || 0;

    return {
      sampledAt: now.toISOString(),
      windowMinutes,
      queue: {
        pendingDispatch,
        queued,
        running,
        oldestQueuedAgeSeconds: oldestQueued
          ? Math.max(0, Math.floor((now.getTime() - oldestQueued.createdAt.getTime()) / 1000))
          : null,
        stranded,
      },
      failures: {
        finalFailed, retried, providerErrors, providerRequests,
        providerErrorRate: providerRequests === 0 ? 0 : providerErrors / providerRequests,
      },
      worker: {
        status: worker.status,
        ageSeconds: worker.ageMs === null ? null : Math.floor(worker.ageMs / 1000),
        ...(worker.reason ? { reason: worker.reason } : {}),
      },
      cost: {
        periodKey,
        settledUsd,
        reservedUsd,
        budgetUsd,
        budgetUsedPercent: budgetUsd > 0 ? ((settledUsd + reservedUsd) / budgetUsd) * 100 : 0,
        settledTokens: Number(settled._sum.actualTokens ?? 0),
        reservedTokens: Number(reserved._sum.reservedTokens ?? 0),
      },
    };
  }

  async listDlq(limit = 50, cursor?: string) {
    const rows = await this.prisma.aiGenerationJob.findMany({
      where: { status: AiJobStatus.failed },
      orderBy: [{ finishedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: {
        id: true, projectId: true, userId: true, type: true, errorCode: true,
        manualRetries: true, queueAttempts: true, finishedAt: true, createdAt: true,
      },
    });
    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit);
    return { items, nextCursor: hasMore ? items.at(-1)?.id ?? null : null };
  }

  async replay(jobId: string, adminUserId: string) {
    const job = await this.prisma.aiGenerationJob.findUnique({
      where: { id: jobId }, select: { id: true, projectId: true, status: true },
    });
    if (!job || job.status !== AiJobStatus.failed) {
      throw new NotFoundException('Failed AI generation job not found');
    }
    return this.learningProjects.retryJob(job.projectId, job.id, {
      userId: adminUserId,
      role: UserRole.admin,
    });
  }
}

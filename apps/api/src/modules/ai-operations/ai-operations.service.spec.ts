import { NotFoundException } from '@nestjs/common';
import { AiJobStatus, UserRole } from '@prisma/client';
import { AiOperationsService } from './ai-operations.service';
import { ConfigService } from '@nestjs/config';

describe('AiOperationsService', () => {
  const prisma = {
    aiGenerationJob: { count: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), findUnique: jest.fn() },
    aiUsage: { count: jest.fn() },
    aiBudgetReservation: { aggregate: jest.fn() },
  } as any;
  const learningProjects = { retryJob: jest.fn() } as any;
  const heartbeat = { read: jest.fn().mockResolvedValue({ status: 'ok', ageMs: 5_000 }) } as any;
  const service = new AiOperationsService(
    prisma, learningProjects, new ConfigService({ AI_PLATFORM_DAILY_BUDGET_USD: 10 }), heartbeat,
  );

  beforeEach(() => jest.clearAllMocks());

  it('returns queue lag, retries, stranded/provider errors and cost without content', async () => {
    prisma.aiGenerationJob.count
      .mockResolvedValueOnce(2).mockResolvedValueOnce(5).mockResolvedValueOnce(3)
      .mockResolvedValueOnce(1).mockResolvedValueOnce(4).mockResolvedValueOnce(6);
    prisma.aiGenerationJob.findFirst.mockResolvedValue({ createdAt: new Date(Date.now() - 90_000) });
    prisma.aiUsage.count.mockResolvedValueOnce(7).mockResolvedValueOnce(20);
    prisma.aiBudgetReservation.aggregate
      .mockResolvedValueOnce({ _sum: { actualCost: '1.25', actualTokens: 1000 } })
      .mockResolvedValueOnce({ _sum: { reservedCost: '0.50', reservedTokens: 500 } });

    const result = await service.metrics(60);

    expect(result.queue).toMatchObject({ pendingDispatch: 2, queued: 5, running: 3, stranded: 1 });
    expect(result.queue.oldestQueuedAgeSeconds).toBeGreaterThanOrEqual(89);
    expect(result.failures).toEqual({ finalFailed: 4, retried: 6, providerErrors: 7, providerRequests: 20, providerErrorRate: 0.35 });
    expect(result.worker).toEqual({ status: 'ok', ageSeconds: 5 });
    expect(result.cost).toMatchObject({ settledUsd: 1.25, reservedUsd: 0.5, budgetUsd: 10, budgetUsedPercent: 17.5, settledTokens: 1000, reservedTokens: 500 });
    expect(JSON.stringify(result)).not.toContain('prompt');
  });

  it('uses the existing budgeted retry path and an admin principal for DLQ replay', async () => {
    prisma.aiGenerationJob.findUnique.mockResolvedValue({ id: 'job-1', projectId: 'project-1', status: AiJobStatus.failed });
    learningProjects.retryJob.mockResolvedValue({ id: 'job-2', status: AiJobStatus.queued });
    await expect(service.replay('job-1', 'admin-1')).resolves.toEqual({ id: 'job-2', status: AiJobStatus.queued });
    expect(learningProjects.retryJob).toHaveBeenCalledWith('project-1', 'job-1', {
      userId: 'admin-1', role: UserRole.admin,
    });
  });

  it('does not replay non-failed jobs', async () => {
    prisma.aiGenerationJob.findUnique.mockResolvedValue({ id: 'job-1', projectId: 'project-1', status: AiJobStatus.running });
    await expect(service.replay('job-1', 'admin-1')).rejects.toBeInstanceOf(NotFoundException);
    expect(learningProjects.retryJob).not.toHaveBeenCalled();
  });
});

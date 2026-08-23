import { AiJobStatus } from '@prisma/client';
import { AiProviderDeadlineJanitorService } from './ai-provider-deadline-janitor.service';

describe('AiProviderDeadlineJanitorService', () => {
  const prisma = {
    aiGenerationJob: { findMany: jest.fn(), updateMany: jest.fn() },
  };
  const budget = { settleUnknownUsage: jest.fn(), releaseUncalled: jest.fn() };
  const config = { get: jest.fn((key: string) => key === 'AI_PROVIDER_USAGE_GRACE_MS' ? 0 : undefined) };

  beforeEach(() => jest.clearAllMocks());

  it('charges the full reservation and clears a stranded running lease', async () => {
    prisma.aiGenerationJob.findMany
      .mockResolvedValueOnce([{ id: 'j1', requestKey: 'r1', executionNo: 1, status: AiJobStatus.running }])
      .mockResolvedValueOnce([]);
    prisma.aiGenerationJob.updateMany.mockResolvedValue({ count: 1 });
    budget.settleUnknownUsage.mockResolvedValue({});
    const service = new AiProviderDeadlineJanitorService(prisma as never, budget as never, config as never);
    const now = new Date('2026-08-23T00:00:00.000Z');

    await service.reconcile(now);
    expect(budget.settleUnknownUsage).toHaveBeenCalledWith(
      { requestKey: 'r1', executionNo: 1 }, now,
    );
    expect(prisma.aiGenerationJob.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        status: AiJobStatus.failed,
        errorCode: 'PROVIDER_USAGE_UNKNOWN',
        executionLeaseOwner: null,
      }),
    }));
  });

  it('releases cancelled work that provably never reached the provider', async () => {
    prisma.aiGenerationJob.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ requestKey: 'r2', executionNo: 1 }]);
    budget.releaseUncalled.mockResolvedValue({});
    const service = new AiProviderDeadlineJanitorService(prisma as never, budget as never, config as never);
    await service.reconcile();
    expect(budget.releaseUncalled).toHaveBeenCalledWith({ requestKey: 'r2', executionNo: 1 });
  });

  it('continues deadline cleanup scheduling while the feature flag is disabled', async () => {
    jest.useFakeTimers();
    const service = new AiProviderDeadlineJanitorService(prisma as never, budget as never, config as never);
    const reconcile = jest.spyOn(service, 'reconcile').mockResolvedValue(undefined);

    service.onModuleInit();
    await jest.advanceTimersByTimeAsync(1_000);
    service.onModuleDestroy();

    expect(reconcile).toHaveBeenCalled();
    jest.useRealTimers();
  });
});

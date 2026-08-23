import { AiJobLifecycleService } from './ai-job-lifecycle.service';

describe('AiJobLifecycleService', () => {
  const job = { id: 'j1', userId: 'u1', requestKey: 'r1', executionNo: 1 } as never;
  const semaphore = { acquire: jest.fn(), release: jest.fn() };
  const budget = { releaseUncalled: jest.fn(), settleUnknownUsage: jest.fn() };
  const prisma = { aiGenerationJob: { findUnique: jest.fn() } };
  const config = { get: jest.fn((key: string) => key === 'AI_PROVIDER_USAGE_GRACE_MS' ? 0 : undefined) };
  let service: AiJobLifecycleService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AiJobLifecycleService(semaphore as never, budget as never, prisma as never, config as never);
  });

  it('releases an uncalled reservation on final failure', async () => {
    prisma.aiGenerationJob.findUnique.mockResolvedValue({
      providerRequestStartedAt: null, providerRequestDeadlineAt: null,
    });
    budget.releaseUncalled.mockResolvedValue({});
    await service.finalFailure(job);
    expect(budget.releaseUncalled).toHaveBeenCalledWith({ requestKey: 'r1', executionNo: 1 });
    expect(budget.settleUnknownUsage).not.toHaveBeenCalled();
  });

  it('conservatively settles a started request only after its deadline', async () => {
    prisma.aiGenerationJob.findUnique.mockResolvedValue({
      providerRequestStartedAt: new Date(Date.now() - 1000),
      providerRequestDeadlineAt: new Date(Date.now() - 1),
    });
    budget.settleUnknownUsage.mockResolvedValue({});
    await service.cancelled(job);
    expect(budget.settleUnknownUsage).toHaveBeenCalledWith({ requestKey: 'r1', executionNo: 1 });
    expect(budget.releaseUncalled).not.toHaveBeenCalled();
  });
});

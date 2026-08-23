import { AiBudgetReservationStatus, AiJobStatus, AiJobType } from '@prisma/client';
import { AiJobProviderBoundaryService } from './ai-job-provider-boundary.service';

describe('AiJobProviderBoundaryService', () => {
  const job = {
    id: 'j1', requestKey: 'r1', executionNo: 1,
    type: AiJobType.course_plan, status: AiJobStatus.running,
    executionLeaseOwner: 'worker-1', resultRef: null,
  };
  const budget = {
    recordProviderRequestStarted: jest.fn(),
    settle: jest.fn(),
  };
  const prisma = {
    aiGenerationJob: { updateMany: jest.fn() },
    aiBudgetReservation: { findUnique: jest.fn() },
  };

  beforeEach(() => jest.clearAllMocks());

  it('records provider start before the call and settles observed usage', async () => {
    budget.recordProviderRequestStarted.mockResolvedValue({});
    budget.settle.mockResolvedValue({});
    prisma.aiGenerationJob.updateMany.mockResolvedValue({ count: 1 });
    const service = new AiJobProviderBoundaryService(budget as never, prisma as never);
    const call = jest.fn().mockResolvedValue({ value: 'ok', actualTokens: 42, actualCost: 0.01 });

    await expect(service.run(job as never, call)).resolves.toBe('ok');
    expect(budget.recordProviderRequestStarted.mock.invocationCallOrder[0])
      .toBeLessThan(call.mock.invocationCallOrder[0]);
    expect(budget.settle).toHaveBeenCalledWith({
      requestKey: 'r1', executionNo: 1, actualTokens: 42, actualCost: '0.01',
    });
    expect(prisma.aiGenerationJob.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        executionLeaseOwner: 'worker-1',
        resultRef: { equals: expect.anything() },
      }),
      data: expect.objectContaining({
        resultRef: expect.objectContaining({
          checkpointVersion: 1,
          kind: AiJobType.course_plan,
          payload: 'ok',
          usage: { actualTokens: 42, actualCost: '0.01' },
        }),
      }),
    }));
  });

  it('leaves the reservation unsettled when provider outcome is unknown', async () => {
    budget.recordProviderRequestStarted.mockResolvedValue({});
    const service = new AiJobProviderBoundaryService(budget as never, prisma as never);
    await expect(service.run(job as never, async () => { throw new Error('socket lost'); }))
      .rejects.toThrow('socket lost');
    expect(budget.settle).not.toHaveBeenCalled();
    expect(prisma.aiGenerationJob.updateMany).not.toHaveBeenCalled();
  });

  it('reuses a durable checkpoint after commit failure without another provider call or charge', async () => {
    budget.recordProviderRequestStarted.mockResolvedValue({});
    budget.settle.mockResolvedValue({});
    let checkpoint: unknown;
    prisma.aiGenerationJob.updateMany.mockImplementation(({ data }) => {
      checkpoint = data.resultRef;
      return Promise.resolve({ count: 1 });
    });
    const service = new AiJobProviderBoundaryService(budget as never, prisma as never);
    const providerCall = jest.fn().mockResolvedValue({
      value: { title: 'generated' }, actualTokens: 125, actualCost: '0.02',
    });

    const generated = await service.run(job as never, providerCall);
    expect(() => {
      void generated;
      throw new Error('transient commit failure');
    }).toThrow('transient commit failure');

    prisma.aiBudgetReservation.findUnique.mockResolvedValue({
      status: AiBudgetReservationStatus.settled,
    });
    await expect(service.run({ ...job, resultRef: checkpoint } as never, providerCall))
      .resolves.toEqual({ title: 'generated' });
    expect(providerCall).toHaveBeenCalledTimes(1);
    expect(budget.recordProviderRequestStarted).toHaveBeenCalledTimes(1);
    expect(budget.settle).toHaveBeenCalledTimes(1);
    expect(prisma.aiGenerationJob.updateMany).toHaveBeenCalledTimes(1);
  });

  it('settles a still-reserved checkpoint before resuming commit', async () => {
    const checkpoint = {
      checkpointVersion: 1,
      kind: AiJobType.course_plan,
      payload: { title: 'generated' },
      usage: { actualTokens: 125, actualCost: '0.02' },
    };
    prisma.aiBudgetReservation.findUnique.mockResolvedValue({
      status: AiBudgetReservationStatus.reserved,
    });
    budget.settle.mockResolvedValue({});
    const service = new AiJobProviderBoundaryService(budget as never, prisma as never);
    const providerCall = jest.fn();

    await expect(service.run({ ...job, resultRef: checkpoint } as never, providerCall))
      .resolves.toEqual({ title: 'generated' });
    expect(providerCall).not.toHaveBeenCalled();
    expect(budget.settle).toHaveBeenCalledWith({
      requestKey: 'r1', executionNo: 1, actualTokens: 125, actualCost: '0.02',
    });
  });

  it('refuses to persist credential fields in a checkpoint', async () => {
    budget.recordProviderRequestStarted.mockResolvedValue({});
    const service = new AiJobProviderBoundaryService(budget as never, prisma as never);
    await expect(service.run(job as never, async () => ({
      value: { prompt: 'secret prompt', apiKey: 'secret' },
      actualTokens: 1,
      actualCost: 0,
    }))).rejects.toMatchObject({ code: 'AI_JOB_CHECKPOINT_FORBIDDEN_FIELD' });
    expect(prisma.aiGenerationJob.updateMany).not.toHaveBeenCalled();
    expect(budget.settle).not.toHaveBeenCalled();
  });
});

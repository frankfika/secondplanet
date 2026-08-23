import { ConfigService } from '@nestjs/config';
import { AiOperationsAlertService } from './ai-operations-alert.service';

describe('AiOperationsAlertService', () => {
  const metrics = {
    sampledAt: '2026-08-23T00:00:00.000Z', windowMinutes: 60,
    queue: { pendingDispatch: 2, queued: 101, running: 1, oldestQueuedAgeSeconds: 400, stranded: 1 },
    failures: { finalFailed: 12, retried: 2, providerErrors: 11, providerRequests: 50, providerErrorRate: 0.22 },
    worker: { status: 'degraded', ageSeconds: 61, reason: 'stale' },
    cost: { periodKey: '2026-08-23', settledUsd: 9, reservedUsd: 1, budgetUsd: 10, budgetUsedPercent: 100, settledTokens: 1000, reservedTokens: 100 },
  };
  const operations = { metrics: jest.fn().mockResolvedValue(metrics) } as any;
  const redisClient = { set: jest.fn(), del: jest.fn().mockResolvedValue(1) };
  const redis = { getClient: () => redisClient } as any;
  const sender = { send: jest.fn().mockResolvedValue(undefined) };
  const config = new ConfigService({
    AI_OPS_ALERT_WEBHOOK: 'https://alerts.example.test/hook',
    AI_OPERATIONS_ALERT_COOLDOWN_MS: 900_000,
  });
  const service = new AiOperationsAlertService(operations, config, redis, sender);

  beforeEach(() => jest.clearAllMocks());

  it('sends an aggregate-only alert after claiming the Redis cooldown key', async () => {
    redisClient.set.mockResolvedValue('OK');
    const result = await service.evaluate();
    expect(result.sent).toBe(true);
    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(sender.send.mock.calls[0][1]).toEqual(expect.objectContaining({ event: 'ai_operations_alert' }));
    expect(JSON.stringify(sender.send.mock.calls[0][1])).not.toContain('prompt');
  });

  it('deduplicates the same alert during cooldown', async () => {
    redisClient.set.mockResolvedValue(null);
    const result = await service.evaluate();
    expect(result.sent).toBe(false);
    expect(sender.send).not.toHaveBeenCalled();
  });

  it('releases the cooldown claim when webhook delivery fails', async () => {
    redisClient.set.mockResolvedValue('OK');
    sender.send.mockRejectedValueOnce(new Error('down'));
    await expect(service.evaluate()).rejects.toThrow('down');
    expect(redisClient.del).toHaveBeenCalledTimes(1);
  });
});

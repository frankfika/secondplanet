import { AiJobSemaphore } from './ai-job-semaphore';

/** 测试替身 (只在本 spec 用, 生产代码不需要) */
class InMemoryAiJobSemaphore extends AiJobSemaphore {
  private readonly holders = new Map<string, Set<string>>();

  constructor(private readonly limit = 2) {
    super();
  }

  async acquire(userId: string, holderId: string): Promise<boolean> {
    const holders = this.holders.get(userId) ?? new Set<string>();
    if (!holders.has(holderId) && holders.size >= this.limit) return false;
    holders.add(holderId);
    this.holders.set(userId, holders);
    return true;
  }

  async release(userId: string, holderId: string): Promise<void> {
    const holders = this.holders.get(userId);
    holders?.delete(holderId);
    if (holders?.size === 0) this.holders.delete(userId);
  }
}

describe('InMemoryAiJobSemaphore', () => {
  it('limits a user to two holders and releases capacity', async () => {
    const semaphore = new InMemoryAiJobSemaphore(2);
    await expect(semaphore.acquire('u1', 'a1')).resolves.toBe(true);
    await expect(semaphore.acquire('u1', 'a2')).resolves.toBe(true);
    await expect(semaphore.acquire('u1', 'a3')).resolves.toBe(false);
    await semaphore.release('u1', 'a1');
    await expect(semaphore.acquire('u1', 'a3')).resolves.toBe(true);
  });

  it('treats renewal by the same holder as idempotent', async () => {
    const semaphore = new InMemoryAiJobSemaphore(1);
    await expect(semaphore.acquire('u1', 'a1')).resolves.toBe(true);
    await expect(semaphore.acquire('u1', 'a1')).resolves.toBe(true);
    await expect(semaphore.acquire('u1', 'a2')).resolves.toBe(false);
  });
});

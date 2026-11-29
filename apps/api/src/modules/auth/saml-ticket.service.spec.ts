import { RedisService } from '../../common/redis/redis.service';
import { SamlTicketService } from './saml-ticket.service';

/**
 * SamlTicketService 的行为约束:
 * 1. 票据是一次性的 —— 兑换即失效
 * 2. 票据有 TTL —— 不能长期可用
 * 3. 兑换必须是原子的 —— 并发请求不能把同一张票据兑换两次
 *
 * 这里用一个内存版 Redis 假件替身,断言落在「命令与参数」这一层,
 * 因此实现一旦从 `GET`+`DEL` 换成 `GETDEL`,测试会立刻失败。
 */
describe('SamlTicketService', () => {
  const store = new Map<string, string>();
  const calls: Array<[string, ...unknown[]]> = [];

  const client = {
    set: jest.fn(async (key: string, value: string, ...rest: unknown[]) => {
      calls.push(['set', key, value, ...rest]);
      store.set(key, value);
      return 'OK';
    }),
    getdel: jest.fn(async (key: string) => {
      calls.push(['getdel', key]);
      const value = store.get(key);
      store.delete(key);
      return value ?? null;
    }),
    get: jest.fn(async (key: string) => {
      calls.push(['get', key]);
      return store.get(key) ?? null;
    }),
    del: jest.fn(async (key: string) => {
      calls.push(['del', key]);
      return store.delete(key) ? 1 : 0;
    }),
  };

  const redis = { getClient: () => client } as unknown as RedisService;
  let service: SamlTicketService;

  beforeEach(() => {
    store.clear();
    calls.length = 0;
    jest.clearAllMocks();
    service = new SamlTicketService(redis);
  });

  const payload = {
    accessToken: 'access-1',
    refreshToken: 'refresh-1',
    userId: 'user-1',
  };

  it('签发票据时写入 Redis,并带上 120 秒 TTL', async () => {
    const ticket = await service.issue(payload);

    expect(ticket).toEqual(expect.any(String));
    expect(ticket.length).toBeGreaterThan(10);

    const setCall = calls.find((c) => c[0] === 'set');
    expect(setCall).toBeDefined();
    const [cmd, key, value, ...rest] = setCall as [string, string, string, ...unknown[]];
    expect(cmd).toBe('set');
    expect(key).toBe(`auth:sso:saml:ticket:${ticket}`);
    expect(JSON.parse(value)).toEqual(payload);
    // ioredis 的过期写法:SET key value EX <seconds>
    expect(rest).toEqual(['EX', 120]);
  });

  it('兑换成功时返回完整载荷', async () => {
    const ticket = await service.issue(payload);

    await expect(service.redeem(ticket)).resolves.toEqual(payload);
  });

  it('保留活动邀请码并仅允许一次兑换', async () => {
    const context = { ...payload, returnTo: '/hackathons/h1?invite=abc&register=1' };
    const ticket = await service.issue(context);
    await expect(service.redeem(ticket)).resolves.toEqual(context);
    await expect(service.redeem(ticket)).resolves.toBeNull();
  });

  it('票据是一次性的:第二次兑换返回 null', async () => {
    const ticket = await service.issue(payload);

    await expect(service.redeem(ticket)).resolves.toEqual(payload);
    await expect(service.redeem(ticket)).resolves.toBeNull();
  });

  it('兑换用 GETDEL 原子取并删,不做先 GET 再 DEL 的两步', async () => {
    const ticket = await service.issue(payload);
    calls.length = 0;

    await service.redeem(ticket);

    expect(calls).toEqual([['getdel', `auth:sso:saml:ticket:${ticket}`]]);
    expect(client.get).not.toHaveBeenCalled();
    expect(client.del).not.toHaveBeenCalled();
  });

  it('票据不存在时返回 null', async () => {
    await expect(service.redeem('never-issued')).resolves.toBeNull();
  });

  it('空票据与超长票据直接拒绝,不落到 Redis', async () => {
    await expect(service.redeem('')).resolves.toBeNull();
    await expect(service.redeem('x'.repeat(201))).resolves.toBeNull();

    expect(calls).toEqual([]);
  });

  it('票据内容不是合法 JSON 时返回 null', async () => {
    const ticket = 'broken-json';
    store.set(`auth:sso:saml:ticket:${ticket}`, 'not-json');

    await expect(service.redeem(ticket)).resolves.toBeNull();
  });

  it('票据内容缺字段时返回 null', async () => {
    const ticket = 'missing-fields';
    store.set(`auth:sso:saml:ticket:${ticket}`, JSON.stringify({ accessToken: 'a' }));

    await expect(service.redeem(ticket)).resolves.toBeNull();
  });
});

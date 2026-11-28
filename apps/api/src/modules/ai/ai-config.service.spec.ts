import { BadRequestException } from '@nestjs/common';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { AiConfigService, UpdateAiConfigDto, assertSafeAiBaseUrl } from './ai-config.service';

describe('assertSafeAiBaseUrl', () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origAllowLocalOllama = process.env.ALLOW_LOCAL_OLLAMA;

  afterEach(() => {
    process.env.NODE_ENV = origNodeEnv;
    if (origAllowLocalOllama === undefined) delete process.env.ALLOW_LOCAL_OLLAMA;
    else process.env.ALLOW_LOCAL_OLLAMA = origAllowLocalOllama;
  });

  it('rejects non-HTTPS cloud endpoints', async () => {
    await expect(assertSafeAiBaseUrl('openai', 'http://example.com/v1')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects private addresses for cloud providers', async () => {
    await expect(assertSafeAiBaseUrl('openai-compatible', 'https://127.0.0.1/v1')).rejects.toBeInstanceOf(BadRequestException);
    await expect(assertSafeAiBaseUrl('openai-compatible', 'https://169.254.169.254/latest')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects local Ollama by default when ALLOW_LOCAL_OLLAMA is not enabled', async () => {
    process.env.NODE_ENV = 'development';
    delete process.env.ALLOW_LOCAL_OLLAMA;

    await expect(assertSafeAiBaseUrl('ollama', 'http://localhost:11434')).rejects.toBeInstanceOf(BadRequestException);
    await expect(assertSafeAiBaseUrl('ollama', 'https://127.0.0.1:11434')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('allows local Ollama only in non-production when ALLOW_LOCAL_OLLAMA=true', async () => {
    process.env.NODE_ENV = 'development';
    process.env.ALLOW_LOCAL_OLLAMA = 'true';

    await expect(assertSafeAiBaseUrl('ollama', 'http://localhost:11434')).resolves.toBe('http://localhost:11434');
  });

  it('rejects local Ollama in production even if ALLOW_LOCAL_OLLAMA=true', async () => {
    process.env.NODE_ENV = 'production';
    process.env.ALLOW_LOCAL_OLLAMA = 'true';

    await expect(assertSafeAiBaseUrl('ollama', 'http://localhost:11434')).rejects.toBeInstanceOf(BadRequestException);
    await expect(assertSafeAiBaseUrl('ollama', 'https://localhost:11434')).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('UpdateAiConfigDto validation', () => {
  it('validates required provider/model and field types', async () => {
    const valid = plainToInstance(UpdateAiConfigDto, {
      provider: 'openai',
      model: 'gpt-4o',
      baseUrl: 'https://api.openai.com/v1',
      isActive: true,
    });
    expect(await validate(valid)).toHaveLength(0);

    const invalid = plainToInstance(UpdateAiConfigDto, {
      provider: '',
      model: 123,
      isActive: 'yes',
    });
    const errors = await validate(invalid);
    expect(errors.length).toBeGreaterThanOrEqual(3);
  });
});

describe('AiConfigService platform configuration', () => {
  const row = {
    id: 'cfg-1',
    provider: 'company-gateway',
    apiKeyEnc: 'encrypted',
    model: 'company-model',
    baseUrl: 'https://example.com/v1',
    isActive: true,
    verifiedAt: null,
    lastVerifyError: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  };
  const prisma: any = {
    aiConfig: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const crypto: any = {
    checkReady: jest.fn(() => null),
    encrypt: jest.fn(() => 'encrypted'),
    decrypt: jest.fn(() => 'plain-admin-key'),
  };
  const auditLog: any = { log: jest.fn() };
  let service: AiConfigService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AiConfigService(prisma, crypto, auditLog);
  });

  it('only returns an active configuration after Verify succeeded', async () => {
    prisma.aiConfig.findFirst.mockResolvedValue({ ...row, verifiedAt: new Date() });
    await expect(service.getActiveGlobal()).resolves.toMatchObject({
      provider: 'company-gateway',
      apiKey: 'plain-admin-key',
    });
    expect(prisma.aiConfig.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { isActive: true, verifiedAt: { not: null } },
    }));
  });

  it('accepts an arbitrary OpenAI-compatible provider and resets verification on save', async () => {
    prisma.aiConfig.findUnique.mockResolvedValue(null);
    prisma.aiConfig.upsert.mockResolvedValue(row);
    prisma.aiConfig.updateMany.mockResolvedValue({ count: 0 });
    prisma.$transaction.mockResolvedValue([{ count: 0 }, row]);

    await service.upsert({
      provider: 'company-gateway',
      apiKey: 'plain-admin-key',
      model: 'company-model',
      baseUrl: 'https://example.com/v1',
      isActive: true,
    });

    expect(prisma.aiConfig.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        provider: 'company-gateway',
        verifiedAt: null,
        lastVerifyError: null,
      }),
    }));
    expect(prisma.aiConfig.updateMany).toHaveBeenCalledWith({
      where: { provider: { not: 'company-gateway' }, isActive: true },
      data: { isActive: false },
    });
  });
});

describe('AiConfigService user provider configuration', () => {
  const row = {
    id: 'user-cfg-1',
    userId: 'user-1',
    provider: 'minimax',
    apiKeyEnc: 'encrypted-existing-key',
    model: 'MiniMax-M3',
    baseUrl: 'https://api.minimaxi.com/anthropic',
    isActive: true,
    verifiedAt: null,
    lastVerifyError: null,
  };
  const prisma: any = {
    userAiProviderConfig: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const crypto: any = {
    checkReady: jest.fn(() => null),
    encrypt: jest.fn((value: string) => `encrypted:${value}`),
    decrypt: jest.fn(() => 'plain-existing-key'),
  };
  const auditLog: any = { log: jest.fn() };
  let service: AiConfigService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AiConfigService(prisma, crypto, auditLog);
  });

  it('preserves an existing key when editing a provider with a blank key', async () => {
    prisma.userAiProviderConfig.findUnique.mockResolvedValue({ apiKeyEnc: 'encrypted-existing-key' });
    prisma.userAiProviderConfig.upsert.mockResolvedValue(row);
    prisma.userAiProviderConfig.updateMany.mockResolvedValue({ count: 1 });
    prisma.$transaction.mockResolvedValue([{ count: 1 }, row]);

    await service.upsertForUser('user-1', {
      provider: 'minimax',
      model: 'MiniMax-M3',
      baseUrl: 'https://api.minimaxi.com/anthropic',
      isActive: true,
    });

    expect(prisma.userAiProviderConfig.upsert).toHaveBeenCalledWith(expect.objectContaining({
      update: expect.not.objectContaining({ apiKeyEnc: expect.anything() }),
    }));
    expect(prisma.userAiProviderConfig.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', provider: { not: 'minimax' }, isActive: true },
      data: { isActive: false },
    });
  });

  it('requires a key for a new non-local provider', async () => {
    prisma.userAiProviderConfig.findUnique.mockResolvedValue(null);

    await expect(service.upsertForUser('user-1', {
      provider: 'minimax',
      model: 'MiniMax-M3',
      baseUrl: 'https://api.minimaxi.com/anthropic',
      isActive: true,
    })).rejects.toThrow('API Key 至少需要 8 个字符');
    expect(prisma.userAiProviderConfig.upsert).not.toHaveBeenCalled();
  });

  it('rejects upsertForUser when encryption master key is not ready', async () => {
    crypto.checkReady.mockReturnValueOnce('missing AI_KEY_SECRET');

    await expect(service.upsertForUser('user-1', {
      provider: 'openai',
      apiKey: 'sk-12345678',
      model: 'gpt-4o',
      baseUrl: 'https://api.openai.com/v1',
      isActive: true,
    })).rejects.toThrow('AI key 加密未就绪');
    expect(prisma.userAiProviderConfig.upsert).not.toHaveBeenCalled();
  });
});

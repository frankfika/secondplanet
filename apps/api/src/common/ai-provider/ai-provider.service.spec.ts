import { ServiceUnavailableException } from '@nestjs/common';
import { AiProviderService } from './ai-provider.service';

describe('AiProviderService', () => {
  const aiConfig = {
    getActiveGlobal: jest.fn(),
    getForVerification: jest.fn(),
  };
  const config = { get: jest.fn().mockReturnValue(45_000) };
  const transport = { generate: jest.fn(), generateStream: jest.fn() };
  let service: AiProviderService;

  beforeEach(() => {
    jest.resetAllMocks();
    config.get.mockReturnValue(45_000);
    service = new AiProviderService(aiConfig as any, config as any, transport);
  });

  afterEach(() => jest.restoreAllMocks());

  it('requires a verified active admin configuration', async () => {
    aiConfig.getActiveGlobal.mockResolvedValue(null);
    await expect(service.generateText('hello')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('uses the shared transport with the admin key and model', async () => {
    aiConfig.getActiveGlobal.mockResolvedValue({
      provider: 'deepseek',
      apiKey: 'admin-db-key',
      model: 'deepseek-chat',
      baseUrl: 'https://api.deepseek.com/v1',
    });
    transport.generate.mockResolvedValue({
      text: 'answer', tokensIn: 2, tokensOut: 1, usageEstimated: false,
    });

    await expect(service.generateText('hello', { maxOutputTokens: 42, temperature: 0.2 })).resolves.toBe('answer');
    expect(transport.generate).toHaveBeenCalledWith({
      credentials: expect.objectContaining({
        provider: 'deepseek', apiKey: 'admin-db-key', model: 'deepseek-chat',
      }),
      prompt: 'hello',
      maxOutputTokens: 42,
      temperature: 0.2,
      timeoutMs: 45_000,
      structuredOutput: false,
    });
  });

  it('verifies a newly saved provider before it becomes usable', async () => {
    aiConfig.getForVerification.mockResolvedValue({
      provider: 'custom-gateway',
      apiKey: 'custom-key',
      model: 'company-model',
      baseUrl: 'https://example.com/v1',
    });
    transport.generate.mockResolvedValue({
      text: 'ok', tokensIn: 2, tokensOut: 1, usageEstimated: false,
    });

    await expect(service.verify('custom-gateway')).resolves.toBe('ok');
    expect(transport.generate).toHaveBeenCalledWith(expect.objectContaining({
      credentials: expect.objectContaining({ provider: 'custom-gateway' }),
      maxOutputTokens: 16,
      temperature: 0,
      structuredOutput: false,
    }));
  });

  it('verifies MiniMax through the native Anthropic transport path', async () => {
    aiConfig.getForVerification.mockResolvedValue({
      provider: 'minimax',
      apiKey: 'minimax-key',
      model: 'MiniMax-M3',
      baseUrl: 'https://api.minimaxi.com/anthropic',
    });
    transport.generate.mockResolvedValue({
      text: 'ok', tokensIn: 8, tokensOut: 1, usageEstimated: false,
    });

    await expect(service.verify('minimax')).resolves.toBe('ok');
    expect(transport.generate).toHaveBeenCalledWith(expect.objectContaining({
      credentials: expect.objectContaining({
        provider: 'minimax',
        model: 'MiniMax-M3',
        baseUrl: 'https://api.minimaxi.com/anthropic',
      }),
    }));
  });
});

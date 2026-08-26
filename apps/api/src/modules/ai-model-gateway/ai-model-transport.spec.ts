import { ServiceUnavailableException } from '@nestjs/common';
import { assertSafeAiBaseUrl } from '../ai/ai-config.service';
import { HttpAiModelTransport, AiModelTransportRequest } from './ai-model-transport';

jest.mock('../ai/ai-config.service', () => ({
  assertSafeAiBaseUrl: jest.fn(async (_provider: string, url: string) => url.replace(/\/$/, '')),
}));

describe('HttpAiModelTransport', () => {
  const transport = new HttpAiModelTransport();
  const baseRequest: AiModelTransportRequest = {
    credentials: {
      provider: 'openai',
      apiKey: 'provider-key',
      model: 'model-1',
      baseUrl: 'https://ai.example.test/v1',
    },
    prompt: 'hello',
    maxOutputTokens: 100,
    temperature: 0.2,
    timeoutMs: 30_000,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('calls MiniMax with the Anthropic messages protocol and parses usage', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        content: [{ type: 'thinking', thinking: 'hidden' }, { type: 'text', text: 'ok' }],
        usage: { input_tokens: 11, output_tokens: 2 },
      }),
    } as Response);

    await expect(transport.generate({
      ...baseRequest,
      credentials: {
        provider: 'minimax',
        apiKey: 'minimax-key',
        model: 'MiniMax-M3',
        baseUrl: 'https://api.minimaxi.com/anthropic/',
      },
    })).resolves.toEqual({
      text: 'ok', tokensIn: 11, tokensOut: 2, usageEstimated: false,
    });

    expect(assertSafeAiBaseUrl).toHaveBeenCalledWith(
      'minimax',
      'https://api.minimaxi.com/anthropic/',
    );
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://api.minimaxi.com/anthropic/v1/messages',
      expect.objectContaining({
        headers: expect.objectContaining({
          'x-api-key': 'minimax-key',
          'anthropic-version': '2023-06-01',
        }),
        body: expect.stringContaining('"model":"MiniMax-M3"'),
      }),
    );
  });

  it('only asks OpenAI-compatible providers for JSON mode on structured requests', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'answer' } }] }),
    } as Response);

    await transport.generate(baseRequest);
    const textBody = JSON.parse((fetchSpy.mock.calls[0][1] as RequestInit).body as string);
    expect(textBody.response_format).toBeUndefined();

    await transport.generate({ ...baseRequest, structuredOutput: true });
    const structuredBody = JSON.parse((fetchSpy.mock.calls[1][1] as RequestInit).body as string);
    expect(structuredBody.response_format).toEqual({ type: 'json_object' });
  });

  it('maps non-success responses without exposing provider response bodies', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: false, status: 429 } as Response);

    await expect(transport.generate(baseRequest)).rejects.toThrow('AI_PROVIDER_HTTP_429');
  });

  it('aborts slow providers at the configured timeout', async () => {
    jest.useFakeTimers();
    jest.spyOn(global, 'fetch').mockImplementation((_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        const error = new Error('aborted');
        error.name = 'AbortError';
        reject(error);
      });
    }));

    const pending = expect(transport.generate({
      ...baseRequest,
      timeoutMs: 25,
    })).rejects.toBeInstanceOf(ServiceUnavailableException);
    await jest.advanceTimersByTimeAsync(25);
    await pending;
  });
});

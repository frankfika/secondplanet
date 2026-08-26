import {
  Injectable,
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { assertSafeAiBaseUrl } from '../ai/ai-config.service';

export interface AiProviderCredentials {
  provider: string;
  apiKey: string | null;
  model: string;
  baseUrl: string | null;
}

export interface AiModelTransportRequest {
  credentials: AiProviderCredentials;
  prompt: string;
  maxOutputTokens: number;
  temperature: number;
  timeoutMs: number;
  structuredOutput?: boolean;
}

export interface AiModelTransportResponse {
  text: string;
  tokensIn: number;
  tokensOut: number;
  usageEstimated: boolean;
}

export interface AiModelTransport {
  generate(request: AiModelTransportRequest): Promise<AiModelTransportResponse>;
}

export const AI_MODEL_TRANSPORT = Symbol('AI_MODEL_TRANSPORT');

const DEFAULT_BASE_URLS: Record<string, string> = {
  openai: 'https://api.openai.com/v1',
  claude: 'https://api.anthropic.com',
  minimax: 'https://api.minimaxi.com/anthropic',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  ollama: 'http://localhost:11434',
};

@Injectable()
export class HttpAiModelTransport implements AiModelTransport {
  async generate(request: AiModelTransportRequest): Promise<AiModelTransportResponse> {
    const { credentials } = request;
    const configuredBaseUrl = credentials.baseUrl || DEFAULT_BASE_URLS[credentials.provider];
    if (!configuredBaseUrl) {
      throw new ServiceUnavailableException('AI Base URL 未配置');
    }
    if (credentials.provider !== 'ollama' && !credentials.apiKey) {
      throw new ServiceUnavailableException('AI API Key 无效');
    }

    const baseUrl = await assertSafeAiBaseUrl(credentials.provider, configuredBaseUrl);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), request.timeoutMs);

    try {
      const wireRequest = this.buildRequest(baseUrl, request);
      const response = await fetch(wireRequest.url, {
        method: 'POST',
        headers: wireRequest.headers,
        body: JSON.stringify(wireRequest.body),
        signal: controller.signal,
        redirect: 'error',
      });
      if (!response.ok) {
        throw new ServiceUnavailableException(
          `AI_PROVIDER_HTTP_${response.status}`,
        );
      }
      const payload = await response.json() as Record<string, any>;
      const parsed = this.parseResponse(credentials.provider, payload);
      if (!parsed.text.trim()) {
        throw new ServiceUnavailableException('AI_PROVIDER_EMPTY_RESPONSE');
      }
      return parsed;
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ServiceUnavailableException('AI_PROVIDER_TIMEOUT');
      }
      throw new InternalServerErrorException('AI_PROVIDER_REQUEST_FAILED');
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private buildRequest(
    baseUrl: string,
    request: AiModelTransportRequest,
  ): { url: string; headers: Record<string, string>; body: unknown } {
    const { credentials, prompt, temperature, maxOutputTokens } = request;
    if (this.isAnthropicProvider(credentials.provider)) {
      return {
        url: `${baseUrl}/v1/messages`,
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': credentials.apiKey ?? '',
          'anthropic-version': '2023-06-01',
        },
        body: {
          model: credentials.model,
          max_tokens: maxOutputTokens,
          temperature,
          messages: [{ role: 'user', content: prompt }],
        },
      };
    }
    if (credentials.provider === 'gemini') {
      return {
        url: `${baseUrl}/models/${encodeURIComponent(credentials.model)}:generateContent?key=${encodeURIComponent(credentials.apiKey ?? '')}`,
        headers: { 'Content-Type': 'application/json' },
        body: {
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature, maxOutputTokens },
        },
      };
    }
    if (credentials.provider === 'ollama') {
      return {
        url: `${baseUrl}/api/chat`,
        headers: { 'Content-Type': 'application/json' },
        body: {
          model: credentials.model,
          stream: false,
          messages: [{ role: 'user', content: prompt }],
          options: { temperature, num_predict: maxOutputTokens },
        },
      };
    }
    return {
      url: `${baseUrl}/chat/completions`,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${credentials.apiKey}`,
      },
      body: {
        model: credentials.model,
        messages: [{ role: 'user', content: prompt }],
        temperature,
        max_tokens: maxOutputTokens,
        ...(request.structuredOutput
          ? { response_format: { type: 'json_object' } }
          : {}),
      },
    };
  }

  private parseResponse(provider: string, payload: Record<string, any>): AiModelTransportResponse {
    let text = '';
    let tokensIn = 0;
    let tokensOut = 0;
    if (this.isAnthropicProvider(provider)) {
      text = payload?.content?.map((part: any) => part?.text ?? '').join('') ?? '';
      tokensIn = Number(payload?.usage?.input_tokens ?? 0);
      tokensOut = Number(payload?.usage?.output_tokens ?? 0);
    } else if (provider === 'gemini') {
      text = payload?.candidates?.[0]?.content?.parts?.map((part: any) => part?.text ?? '').join('') ?? '';
      tokensIn = Number(payload?.usageMetadata?.promptTokenCount ?? 0);
      tokensOut = Number(payload?.usageMetadata?.candidatesTokenCount ?? 0);
    } else if (provider === 'ollama') {
      text = payload?.message?.content ?? '';
      tokensIn = Number(payload?.prompt_eval_count ?? 0);
      tokensOut = Number(payload?.eval_count ?? 0);
    } else {
      const content = payload?.choices?.[0]?.message?.content;
      text = typeof content === 'string'
        ? content
        : Array.isArray(content)
          ? content.map((part: any) => part?.text ?? '').join('')
          : '';
      tokensIn = Number(payload?.usage?.prompt_tokens ?? 0);
      tokensOut = Number(payload?.usage?.completion_tokens ?? 0);
    }
    return {
      text,
      tokensIn,
      tokensOut,
      usageEstimated: tokensIn === 0 && tokensOut === 0,
    };
  }

  private isAnthropicProvider(provider: string) {
    return provider === 'claude' || provider === 'minimax';
  }
}

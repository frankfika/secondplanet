import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiConfigService } from '../../modules/ai/ai-config.service';
import {
  AI_MODEL_TRANSPORT,
  AiModelStreamChunk,
  AiModelStreamOptions,
  AiModelTransport,
  AiProviderCredentials,
} from '../../modules/ai-model-gateway/ai-model-transport';

export interface GenerateTextOptions {
  maxOutputTokens?: number;
  temperature?: number;
}

/**
 * 平台级文本生成客户端。
 *
 * 与个人课程网关复用同一传输层，统一支持 Anthropic、Gemini、Ollama 和
 * OpenAI-compatible 协议，避免 Verify、全局助手和课程生成行为不一致。
 */
@Injectable()
export class AiProviderService {
  constructor(
    private readonly aiConfig: AiConfigService,
    private readonly config: ConfigService,
    @Inject(AI_MODEL_TRANSPORT) private readonly transport: AiModelTransport,
  ) {}

  async generateText(prompt: string, opts?: GenerateTextOptions): Promise<string> {
    const config = await this.aiConfig.getActiveGlobal();
    if (!config) {
      throw new ServiceUnavailableException(
        'AI 服务未配置，请由管理员在“管理后台 → AI 配置”中保存并验证模型服务',
      );
    }

    return this.generateTextWithCredentials(config, prompt, opts);
  }

  /** Verify 可以测试刚保存但尚未验证/启用的指定配置。 */
  async verify(provider: string): Promise<string> {
    const config = await this.aiConfig.getForVerification(provider);
    if (!config) throw new ServiceUnavailableException('找不到可验证的 AI 配置');
    return this.generateTextWithCredentials(config, 'Reply with the single word: ok', {
      maxOutputTokens: 16,
      temperature: 0,
    });
  }

  async generateTextWithCredentials(
    credentials: AiProviderCredentials,
    prompt: string,
    opts?: GenerateTextOptions,
  ): Promise<string> {
    const result = await this.transport.generate({
      credentials,
      prompt,
      temperature: opts?.temperature ?? 0.7,
      maxOutputTokens: opts?.maxOutputTokens ?? 800,
      timeoutMs: this.config.get<number>('AI_PROVIDER_TIMEOUT_MS') ?? 60_000,
      structuredOutput: false,
    });
    return result.text;
  }

  /**
   * v1.9-alpha.2 (C-02): 流式版本, 用法与 generateTextWithCredentials 相同,
   * 产出 AsyncIterable<AiModelStreamChunk>。批 5b SSE endpoint 会消费。
   */
  generateTextStreamWithCredentials(
    credentials: AiProviderCredentials,
    prompt: string,
    opts?: GenerateTextOptions,
    streamOpts?: AiModelStreamOptions,
  ): AsyncIterable<AiModelStreamChunk> {
    return this.transport.generateStream(
      {
        credentials,
        prompt,
        temperature: opts?.temperature ?? 0.7,
        maxOutputTokens: opts?.maxOutputTokens ?? 800,
        timeoutMs: this.config.get<number>('AI_PROVIDER_TIMEOUT_MS') ?? 60_000,
        structuredOutput: false,
      },
      streamOpts,
    );
  }

  /**
   * v1.9-alpha.2 (batch-5b): 平台默认配置的流式路径 (与 generateText 同源:
   * getActiveGlobal → credentials 流式)。无平台配置时抛 ServiceUnavailable。
   */
  async generateTextStream(
    prompt: string,
    opts?: GenerateTextOptions,
    streamOpts?: AiModelStreamOptions,
  ): Promise<AsyncIterable<AiModelStreamChunk>> {
    const config = await this.aiConfig.getActiveGlobal();
    if (!config) {
      throw new ServiceUnavailableException(
        'AI 服务未配置，请由管理员在“管理后台 → AI 配置”中保存并验证模型服务',
      );
    }
    return this.generateTextStreamWithCredentials(config, prompt, opts, streamOpts);
  }
}

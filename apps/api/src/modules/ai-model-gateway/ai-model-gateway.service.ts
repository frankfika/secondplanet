import {
  BadGatewayException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { PrismaService } from '../prisma/prisma.service';
import { AiConfigService } from '../ai/ai-config.service';
import {
  AI_MODEL_TRANSPORT,
  AiModelTransport,
  AiProviderCredentials,
} from './ai-model-transport';

const convertZodSchema = zodToJsonSchema as unknown as (
  schema: z.ZodTypeAny,
  options: { $refStrategy: 'none' },
) => unknown;

export type AiProviderSource = 'platform' | 'byok';

export interface GenerateStructuredInput<TSchema extends z.ZodTypeAny> {
  userId: string;
  projectId?: string;
  jobId?: string;
  feature: string;
  prompt: string;
  schema: TSchema;
  maxOutputTokens?: number;
  temperature?: number;
}

export interface GenerateStructuredResult<T> {
  data: T;
  provider: string;
  model: string;
  providerSource: AiProviderSource;
  tokensIn: number;
  tokensOut: number;
  repaired: boolean;
}

@Injectable()
export class AiModelGatewayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly aiConfig: AiConfigService,
    @Inject(AI_MODEL_TRANSPORT) private readonly transport: AiModelTransport,
  ) {}

  async generateStructured<TSchema extends z.ZodTypeAny>(
    input: GenerateStructuredInput<TSchema>,
  ): Promise<GenerateStructuredResult<z.infer<TSchema>>> {
    const runtime = await this.prisma.aiRuntimeControl.findUnique({ where: { id: 1 } });
    if (runtime?.personalCoursesDisabled) {
      throw new ServiceUnavailableException('AI_PERSONAL_COURSES_DISABLED');
    }

    const selected = await this.selectCredentials(input.userId);
    if (selected.source === 'platform' && runtime?.platformProviderBudgetDisabled) {
      throw new HttpException('AI_PLATFORM_BUDGET_DISABLED', HttpStatus.TOO_MANY_REQUESTS);
    }

    const outputContract = this.outputContract(input.schema);
    const structuredPrompt = [
      input.prompt,
      'Output contract: return exactly one JSON object matching this JSON Schema.',
      'Do not add markdown fences, commentary, or fields not permitted by the schema.',
      outputContract,
    ].join('\n\n');
    const first = await this.invoke(
      selected.credentials,
      selected.source,
      input,
      structuredPrompt,
      false,
    );
    const parsed = this.parseStructured(input.schema, first.text);
    if (parsed.success) {
      return {
        data: parsed.data,
        provider: selected.credentials.provider,
        model: selected.credentials.model,
        providerSource: selected.source,
        tokensIn: first.tokensIn,
        tokensOut: first.tokensOut,
        repaired: false,
      };
    }

    const repairPrompt = [
      'Return only one JSON object that satisfies the requested schema.',
      'Do not add markdown fences or commentary.',
      `JSON Schema: ${outputContract}`,
      `Validation errors: ${parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ').slice(0, 1500)}`,
      `Invalid output: ${first.text.slice(0, 12_000)}`,
    ].join('\n\n');
    const repaired = await this.invoke(
      selected.credentials,
      selected.source,
      input,
      repairPrompt,
      true,
    );
    const repairedParsed = this.parseStructured(input.schema, repaired.text);
    if (!repairedParsed.success) {
      throw new BadGatewayException('AI_STRUCTURED_OUTPUT_INVALID');
    }
    return {
      data: repairedParsed.data,
      provider: selected.credentials.provider,
      model: selected.credentials.model,
      providerSource: selected.source,
      tokensIn: first.tokensIn + repaired.tokensIn,
      tokensOut: first.tokensOut + repaired.tokensOut,
      repaired: true,
    };
  }

  async verifyUserProvider(userId: string, provider: string) {
    const credentials = await this.aiConfig.getUserForVerification(userId, provider);
    if (!credentials) throw new ServiceUnavailableException('AI_USER_PROVIDER_NOT_FOUND');
    try {
      const result = await this.transport.generate({
        credentials,
        prompt: 'Reply with the single word: ok',
        maxOutputTokens: 16,
        temperature: 0,
        timeoutMs: this.providerTimeoutMs,
      });
      const config = await this.aiConfig.recordUserVerification(userId, provider);
      return { ok: true, sample: result.text.slice(0, 50), config };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI_USER_PROVIDER_VERIFY_FAILED';
      await this.aiConfig.recordUserVerification(userId, provider, message);
      return { ok: false, error: message };
    }
  }

  private async selectCredentials(userId: string): Promise<{
    credentials: AiProviderCredentials;
    source: AiProviderSource;
  }> {
    const userConfig = await this.aiConfig.getUserActive(userId);
    if (userConfig && (userConfig.provider === 'ollama' || userConfig.apiKey)) {
      return { credentials: userConfig, source: 'byok' };
    }
    const global = await this.aiConfig.getActiveGlobal(true);
    if (!global) throw new ServiceUnavailableException('AI_PROVIDER_NOT_CONFIGURED');
    return { credentials: global, source: 'platform' };
  }

  private async invoke<TSchema extends z.ZodTypeAny>(
    credentials: AiProviderCredentials,
    source: AiProviderSource,
    input: GenerateStructuredInput<TSchema>,
    prompt: string,
    repair: boolean,
  ) {
    const requestId = randomUUID();
    const startedAt = Date.now();
    try {
      const result = await this.transport.generate({
        credentials,
        prompt,
        maxOutputTokens: input.maxOutputTokens ?? 2500,
        temperature: input.temperature ?? 0.3,
        timeoutMs: this.providerTimeoutMs,
        structuredOutput: true,
      });
      await this.prisma.aiUsage.create({
        data: {
          userId: input.userId,
          projectId: input.projectId,
          jobId: input.jobId,
          feature: repair ? `${input.feature}_repair` : input.feature,
          provider: credentials.provider,
          model: credentials.model,
          requestId,
          status: 'succeeded',
          latencyMs: Date.now() - startedAt,
          tokensIn: result.tokensIn,
          tokensOut: result.tokensOut,
          usageEstimated: result.usageEstimated,
          cost: 0,
        },
      });
      return result;
    } catch (error) {
      await this.prisma.aiUsage.create({
        data: {
          userId: input.userId,
          projectId: input.projectId,
          jobId: input.jobId,
          feature: repair ? `${input.feature}_repair` : input.feature,
          provider: credentials.provider,
          model: credentials.model,
          requestId,
          status: 'failed',
          latencyMs: Date.now() - startedAt,
          usageEstimated: true,
          cost: 0,
        },
      });
      throw error;
    }
  }

  private parseStructured<TSchema extends z.ZodTypeAny>(schema: TSchema, text: string) {
    const normalized = text.trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '');
    try {
      return schema.safeParse(JSON.parse(normalized));
    } catch {
      return schema.safeParse(undefined);
    }
  }

  private outputContract(schema: z.ZodTypeAny) {
    return JSON.stringify(convertZodSchema(schema, { $refStrategy: 'none' }));
  }

  private get providerTimeoutMs() {
    return this.config.get<number>('AI_PROVIDER_TIMEOUT_MS') ?? 60_000;
  }
}

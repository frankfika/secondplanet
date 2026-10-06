/**
 * ChatCapabilityService — v1.9-alpha.2 (batch-6 C-09' + A-08)
 *
 * 让 chat 与课程生成网关遵守同一套运行时开关：
 * - BYOK 路径(getUserActive → config) → 永远放行(用户自己的 key 不烧平台配额)
 * - 平台路径(getUserActive → null):
 *     - aiRuntimeControl.platformProviderBudgetDisabled = true → 429 AI_PLATFORM_BUDGET_DISABLED
 *     - 平台本身没配(getActiveGlobal → null) → 503 AI_PROVIDER_NOT_CONFIGURED
 *
 * personalCoursesDisabled 是"个人课程"开关, 与 chat 无关, 不参与判断。
 *
 * 两个公开方法:
 * - assertChatAllowed(userId): 用于 chat 流/非流路径, 失败抛 HttpException
 *   (429 / 503), 让 controller 映射到对应 HTTP 状态码。
 * - getChatCapability(userId): 用于 GET /chat/capabilities, 仅返回
 *   {enabled, reason} 不抛错, 让前端禁用输入框。
 */
import {
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AiConfigService } from '../ai/ai-config.service';

export type ChatCapabilityReason =
  | 'NOT_CONFIGURED'
  | 'BUDGET_DISABLED';

export interface ChatCapability {
  enabled: boolean;
  reason?: ChatCapabilityReason;
}

@Injectable()
export class ChatCapabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiConfig: AiConfigService,
  ) {}

  /**
   * v1.9-alpha.2 (batch-6 C-09'):
   * chat 路径必须在落 user message / RAG 之前调用, 失败抛 HttpException。
   * 不在 catch 里回退 BYOK — 那会在用户不知情情况下烧平台的钱。
   */
  async assertChatAllowed(userId: string): Promise<void> {
    const cap = await this.getChatCapability(userId);
    if (cap.enabled) return;
    if (cap.reason === 'BUDGET_DISABLED') {
      // v1.9-alpha.2 (batch-6 Claude acceptance r1): 对象体带 code 字段, 让
      // AllExceptionsFilter / 前端 friendlySendError 能直接拿到 code 走文案分支。
      throw new HttpException(
        { code: 'AI_PLATFORM_BUDGET_DISABLED', message: 'AI_PLATFORM_BUDGET_DISABLED' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    // NOT_CONFIGURED — 没配 BYOK 也没配平台 → 503
    throw new ServiceUnavailableException({
      code: 'AI_PROVIDER_NOT_CONFIGURED',
      message: 'AI_PROVIDER_NOT_CONFIGURED',
    });
  }

  /**
   * v1.9-alpha.2 (batch-6 A-08): GET /chat/capabilities 的返回体。
   * 不抛错, 失败状态作为返回值里的 reason。
   */
  async getChatCapability(userId: string): Promise<ChatCapability> {
    // BYOK 优先 — 哪怕平台预算关了, 用户自己的 key 也能用
    const userConfig = await this.aiConfig.getUserActive(userId);
    if (userConfig) return { enabled: true };

    // 平台路径: 先看运行时开关, 再看平台是否真有可用 config
    const runtime = await this.prisma.aiRuntimeControl.findUnique({
      where: { id: 1 },
      select: { platformProviderBudgetDisabled: true },
    });
    if (runtime?.platformProviderBudgetDisabled) {
      return { enabled: false, reason: 'BUDGET_DISABLED' };
    }
    const platformConfig = await this.aiConfig.getActiveGlobal();
    if (!platformConfig) {
      return { enabled: false, reason: 'NOT_CONFIGURED' };
    }
    return { enabled: true };
  }
}
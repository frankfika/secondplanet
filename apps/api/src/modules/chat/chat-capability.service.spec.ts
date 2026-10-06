/**
 * ChatCapabilityService — v1.9-alpha.2 (batch-6 C-09' / A-08)
 *
 * 4 个状态覆盖:
 * 1) BYOK 配置存在 → enabled=true
 * 2) 平台 + budget disabled → enabled=false, reason=BUDGET_DISABLED
 * 3) 平台 + budget enabled + 平台有 config → enabled=true
 * 4) 平台 + budget enabled + 平台无 config → enabled=false, reason=NOT_CONFIGURED
 *
 * assertChatAllowed 抛错映射:
 * - BUDGET_DISABLED → 429 AI_PLATFORM_BUDGET_DISABLED (HttpException)
 * - NOT_CONFIGURED → 503 AI_PROVIDER_NOT_CONFIGURED (ServiceUnavailableException)
 */
import {
  HttpException,
  HttpStatus,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ChatCapabilityService } from './chat-capability.service';

describe('ChatCapabilityService (batch-6)', () => {
  let prisma: any;
  let aiConfig: any;
  let svc: ChatCapabilityService;

  beforeEach(() => {
    prisma = {
      aiRuntimeControl: { findUnique: jest.fn() },
    };
    aiConfig = {
      getUserActive: jest.fn().mockResolvedValue(null),
      getActiveGlobal: jest.fn().mockResolvedValue(null),
    };
    svc = new ChatCapabilityService(prisma, aiConfig);
  });

  describe('getChatCapability (A-08)', () => {
    it('BYOK 优先: getUserActive → config → enabled=true (即便 budget 关)', async () => {
      aiConfig.getUserActive.mockResolvedValue({ provider: 'openai', apiKey: 'k' });
      prisma.aiRuntimeControl.findUnique.mockResolvedValue({
        platformProviderBudgetDisabled: true,
      });
      const cap = await svc.getChatCapability('u-1');
      expect(cap).toEqual({ enabled: true });
      // BYOK 命中后不应继续读 runtime / 平台 config
      expect(prisma.aiRuntimeControl.findUnique).not.toHaveBeenCalled();
      expect(aiConfig.getActiveGlobal).not.toHaveBeenCalled();
    });

    it('无 BYOK + budget 关 → enabled=false, reason=BUDGET_DISABLED', async () => {
      aiConfig.getUserActive.mockResolvedValue(null);
      aiConfig.getActiveGlobal.mockResolvedValue({ provider: 'openai' });
      prisma.aiRuntimeControl.findUnique.mockResolvedValue({
        platformProviderBudgetDisabled: true,
      });
      const cap = await svc.getChatCapability('u-1');
      expect(cap).toEqual({ enabled: false, reason: 'BUDGET_DISABLED' });
    });

    it('无 BYOK + budget 开 + 平台有 config → enabled=true', async () => {
      aiConfig.getUserActive.mockResolvedValue(null);
      aiConfig.getActiveGlobal.mockResolvedValue({ provider: 'openai' });
      prisma.aiRuntimeControl.findUnique.mockResolvedValue({
        platformProviderBudgetDisabled: false,
      });
      const cap = await svc.getChatCapability('u-1');
      expect(cap).toEqual({ enabled: true });
    });

    it('无 BYOK + budget 开 + 平台无 config → enabled=false, reason=NOT_CONFIGURED', async () => {
      aiConfig.getUserActive.mockResolvedValue(null);
      aiConfig.getActiveGlobal.mockResolvedValue(null);
      prisma.aiRuntimeControl.findUnique.mockResolvedValue({
        platformProviderBudgetDisabled: false,
      });
      const cap = await svc.getChatCapability('u-1');
      expect(cap).toEqual({ enabled: false, reason: 'NOT_CONFIGURED' });
    });

    it('runtime control 缺失 (Prisma 返回 null) → 视为 budget 未关', async () => {
      aiConfig.getUserActive.mockResolvedValue(null);
      aiConfig.getActiveGlobal.mockResolvedValue({ provider: 'openai' });
      prisma.aiRuntimeControl.findUnique.mockResolvedValue(null);
      const cap = await svc.getChatCapability('u-1');
      expect(cap).toEqual({ enabled: true });
    });
  });

  describe('assertChatAllowed (C-09\')', () => {
    it('放行: enabled=true 不抛错', async () => {
      aiConfig.getUserActive.mockResolvedValue({ provider: 'openai', apiKey: 'k' });
      await expect(svc.assertChatAllowed('u-1')).resolves.toBeUndefined();
    });

    it('拒绝: BUDGET_DISABLED → 429 HttpException({code, message})', async () => {
      aiConfig.getUserActive.mockResolvedValue(null);
      aiConfig.getActiveGlobal.mockResolvedValue({ provider: 'openai' });
      prisma.aiRuntimeControl.findUnique.mockResolvedValue({
        platformProviderBudgetDisabled: true,
      });
      let captured: unknown;
      try {
        await svc.assertChatAllowed('u-1');
      } catch (e) {
        captured = e;
      }
      expect(captured).toBeInstanceOf(HttpException);
      const ex = captured as HttpException;
      expect(ex.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
      // v1.9-alpha.2 (batch-6 Claude acceptance r1): 响应体对象带 code 字段,
      // 前端 friendlySendError 才能走"平台关停"分支文案。
      const body = ex.getResponse() as { code?: string; message?: string };
      expect(body.code).toBe('AI_PLATFORM_BUDGET_DISABLED');
      expect(body.message).toBe('AI_PLATFORM_BUDGET_DISABLED');
    });

    it('拒绝: NOT_CONFIGURED → 503 ServiceUnavailableException({code, message})', async () => {
      aiConfig.getUserActive.mockResolvedValue(null);
      aiConfig.getActiveGlobal.mockResolvedValue(null);
      prisma.aiRuntimeControl.findUnique.mockResolvedValue({
        platformProviderBudgetDisabled: false,
      });
      let captured: unknown;
      try {
        await svc.assertChatAllowed('u-1');
      } catch (e) {
        captured = e;
      }
      expect(captured).toBeInstanceOf(ServiceUnavailableException);
      const ex = captured as ServiceUnavailableException;
      expect(ex.getStatus()).toBe(503);
      const body = ex.getResponse() as { code?: string; message?: string };
      expect(body.code).toBe('AI_PROVIDER_NOT_CONFIGURED');
      expect(body.message).toBe('AI_PROVIDER_NOT_CONFIGURED');
    });
  });
});
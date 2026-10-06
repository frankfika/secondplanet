import { z } from 'zod';
import { AiModelGatewayService } from './ai-model-gateway.service';

describe('AiModelGatewayService', () => {
  const prisma = {
    aiRuntimeControl: { findUnique: jest.fn() },
    aiUsage: { create: jest.fn() },
  };
  const config = {
    get: jest.fn().mockReturnValue(60_000),
  };
  const aiConfig = {
    getUserActive: jest.fn(),
    getActiveGlobal: jest.fn(),
    getUserForVerification: jest.fn(),
    recordUserVerification: jest.fn(),
  };
  const transport = { generate: jest.fn(), generateStream: jest.fn() };
  const service = new AiModelGatewayService(
    prisma as never,
    config as never,
    aiConfig as never,
    transport,
  );
  const schema = z.object({ title: z.string(), lessons: z.array(z.string()) });

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.aiRuntimeControl.findUnique.mockResolvedValue({
      personalCoursesDisabled: false,
      platformProviderBudgetDisabled: false,
    });
    prisma.aiUsage.create.mockResolvedValue({ id: 'usage-1' });
    aiConfig.getUserActive.mockResolvedValue(null);
    aiConfig.getActiveGlobal.mockResolvedValue({
      provider: 'openai',
      apiKey: 'platform-key',
      model: 'test-model',
      baseUrl: 'https://api.example.test/v1',
    });
  });

  it('parses structured output and records provider usage', async () => {
    transport.generate.mockResolvedValue({
      text: '{"title":"Course","lessons":["One"]}',
      tokensIn: 100,
      tokensOut: 30,
      usageEstimated: false,
    });

    const result = await service.generateStructured({
      userId: 'user-1',
      projectId: 'project-1',
      jobId: 'job-1',
      feature: 'course_plan',
      prompt: 'make a plan',
      schema,
    });

    expect(result.data.title).toBe('Course');
    expect(result.providerSource).toBe('platform');
    expect(result.repaired).toBe(false);
    const firstPrompt = transport.generate.mock.calls[0][0].prompt as string;
    expect(firstPrompt).toContain('make a plan');
    expect(firstPrompt).toContain('Output contract:');
    expect(firstPrompt).toContain('"required":["title","lessons"]');
    expect(firstPrompt).toContain('"additionalProperties":false');
    expect(prisma.aiUsage.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        projectId: 'project-1',
        jobId: 'job-1',
        feature: 'course_plan',
        tokensIn: 100,
        tokensOut: 30,
      }),
    });
  });

  it('performs exactly one repair for invalid structured output', async () => {
    transport.generate
      .mockResolvedValueOnce({ text: 'not-json', tokensIn: 10, tokensOut: 5, usageEstimated: true })
      .mockResolvedValueOnce({
        text: '```json\n{"title":"Fixed","lessons":["One"]}\n```',
        tokensIn: 20,
        tokensOut: 10,
        usageEstimated: false,
      });

    const result = await service.generateStructured({
      userId: 'user-1',
      feature: 'course_plan',
      prompt: 'make a plan',
      schema,
    });

    expect(result.data.title).toBe('Fixed');
    expect(result.repaired).toBe(true);
    expect(transport.generate).toHaveBeenCalledTimes(2);
    expect(transport.generate.mock.calls[1][0].prompt).toContain('JSON Schema:');
    expect(transport.generate.mock.calls[1][0].prompt).toContain('"required":["title","lessons"]');
    expect(prisma.aiUsage.create).toHaveBeenNthCalledWith(
      2,
      { data: expect.objectContaining({ feature: 'course_plan_repair' }) },
    );
  });

  it('prefers a verified BYOK configuration and ignores platform budget disable', async () => {
    prisma.aiRuntimeControl.findUnique.mockResolvedValue({
      personalCoursesDisabled: false,
      platformProviderBudgetDisabled: true,
    });
    aiConfig.getUserActive.mockResolvedValue({
      provider: 'gemini', apiKey: 'user-key', model: 'user-model', baseUrl: null,
    });
    transport.generate.mockResolvedValue({
      text: '{"title":"BYOK","lessons":["One"]}',
      tokensIn: 1,
      tokensOut: 1,
      usageEstimated: false,
    });

    const result = await service.generateStructured({
      userId: 'user-1', feature: 'course_plan', prompt: 'plan', schema,
    });

    expect(result.providerSource).toBe('byok');
    expect(aiConfig.getActiveGlobal).not.toHaveBeenCalled();
  });

  it('blocks platform generation when its daily budget circuit is open', async () => {
    prisma.aiRuntimeControl.findUnique.mockResolvedValue({
      personalCoursesDisabled: false,
      platformProviderBudgetDisabled: true,
    });

    await expect(service.generateStructured({
      userId: 'user-1', feature: 'course_plan', prompt: 'plan', schema,
    })).rejects.toMatchObject({ status: 429 });
    expect(transport.generate).not.toHaveBeenCalled();
  });
});

import { AiCapabilitiesController } from './ai-capabilities.controller';

describe('AiCapabilitiesController', () => {
  it('returns false without reading runtime state when the deploy flag is off', async () => {
    const prisma = { aiRuntimeControl: { findUnique: jest.fn() } } as any;
    const controller = new AiCapabilitiesController({ get: () => false } as any, prisma);
    await expect(controller.getCapabilities()).resolves.toEqual({ enabled: false });
    expect(prisma.aiRuntimeControl.findUnique).not.toHaveBeenCalled();
  });

  it('combines the deploy flag with the manual global kill switch', async () => {
    const prisma = { aiRuntimeControl: { findUnique: jest.fn().mockResolvedValue({ personalCoursesDisabled: true }) } } as any;
    const controller = new AiCapabilitiesController({ get: () => true } as any, prisma);
    await expect(controller.getCapabilities()).resolves.toEqual({ enabled: false });
  });
});

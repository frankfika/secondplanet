import { ConflictException } from '@nestjs/common';
import { AiRuntimeControlService } from './ai-runtime-control.service';

describe('AiRuntimeControlService', () => {
  const row = {
    id: 1, personalCoursesDisabled: false, disabledReason: null, disabledAt: null,
    platformProviderBudgetDisabled: false, platformBudgetDisabledAt: null,
    updatedAt: new Date('2026-08-23T00:00:00.000Z'),
  };
  const tx = { aiRuntimeControl: { findUniqueOrThrow: jest.fn(), updateMany: jest.fn() } } as any;
  const prisma = {
    aiRuntimeControl: { findUniqueOrThrow: jest.fn() },
    $transaction: jest.fn((work: (client: typeof tx) => unknown) => work(tx)),
  } as any;
  const audit = { logInTransaction: jest.fn() } as any;
  const service = new AiRuntimeControlService(prisma, audit);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.aiRuntimeControl.findUniqueOrThrow.mockResolvedValue(row);
    prisma.$transaction.mockImplementation((work: (client: typeof tx) => unknown) => work(tx));
    tx.aiRuntimeControl.findUniqueOrThrow.mockResolvedValue(row);
    tx.aiRuntimeControl.updateMany.mockResolvedValue({ count: 1 });
    audit.logInTransaction.mockResolvedValue({ id: 'audit-1' });
  });

  it('CAS disables all personal courses and records a sanitized audit event', async () => {
    await service.setPersonalCourses({
      disabled: true, reason: ' incident ', expectedUpdatedAt: row.updatedAt.toISOString(),
    }, { userId: 'admin-1', ipAddress: '192.168.1.55', userAgent: 'Browser/1' });
    expect(tx.aiRuntimeControl.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 1, updatedAt: row.updatedAt },
      data: expect.objectContaining({ personalCoursesDisabled: true, disabledReason: 'incident' }),
    }));
    expect(audit.logInTransaction).toHaveBeenCalledWith(tx, expect.objectContaining({
      userId: 'admin-1', action: 'ai_personal_courses.disable', entity: 'ai_runtime_control',
    }));
  });

  it('changes only the platform budget switch so BYOK remains available', async () => {
    await service.setPlatformBudget({ disabled: true, expectedUpdatedAt: row.updatedAt.toISOString() }, { userId: 'admin-1' });
    const data = tx.aiRuntimeControl.updateMany.mock.calls[0][0].data;
    expect(data).toMatchObject({ platformProviderBudgetDisabled: true });
    expect(data).not.toHaveProperty('personalCoursesDisabled');
    expect(audit.logInTransaction).toHaveBeenCalledWith(tx, expect.objectContaining({ action: 'ai_platform_budget.disable' }));
  });

  it('rejects a stale CAS without writing an audit event', async () => {
    tx.aiRuntimeControl.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.setPlatformBudget({
      disabled: false, expectedUpdatedAt: row.updatedAt.toISOString(),
    }, { userId: 'admin-1' })).rejects.toBeInstanceOf(ConflictException);
    expect(audit.logInTransaction).not.toHaveBeenCalled();
  });

  it('aborts the transaction when the audit write fails', async () => {
    const auditFailure = new Error('audit unavailable');
    audit.logInTransaction.mockRejectedValueOnce(auditFailure);

    await expect(service.setPersonalCourses({
      disabled: true, reason: 'incident', expectedUpdatedAt: row.updatedAt.toISOString(),
    }, { userId: 'admin-1' })).rejects.toBe(auditFailure);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.aiRuntimeControl.updateMany).toHaveBeenCalled();
    expect(tx.aiRuntimeControl.findUniqueOrThrow).not.toHaveBeenCalled();
  });
});

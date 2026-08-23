import { ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';

type AuditContext = { userId: string; ipAddress?: string; userAgent?: string };

@Injectable()
export class AiRuntimeControlService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  get() {
    return this.prisma.aiRuntimeControl.findUniqueOrThrow({ where: { id: 1 } });
  }

  async setPersonalCourses(
    input: { disabled: boolean; reason?: string; expectedUpdatedAt: string },
    actor: AuditContext,
  ) {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.aiRuntimeControl.updateMany({
        where: { id: 1, updatedAt: new Date(input.expectedUpdatedAt) },
        data: {
          personalCoursesDisabled: input.disabled,
          disabledReason: input.disabled ? input.reason?.trim() || 'Manually disabled by administrator' : null,
          disabledAt: input.disabled ? now : null,
        },
      });
      if (changed.count !== 1) this.stale();
      await this.audit.logInTransaction(tx, {
        ...actor,
        action: input.disabled ? 'ai_personal_courses.disable' : 'ai_personal_courses.enable',
        entity: 'ai_runtime_control', entityId: '1',
        details: { personalCoursesDisabled: input.disabled, reason: input.disabled ? input.reason?.trim() || null : null },
      });
      return tx.aiRuntimeControl.findUniqueOrThrow({ where: { id: 1 } });
    });
  }

  async setPlatformBudget(
    input: { disabled: boolean; expectedUpdatedAt: string },
    actor: AuditContext,
  ) {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.aiRuntimeControl.updateMany({
        where: { id: 1, updatedAt: new Date(input.expectedUpdatedAt) },
        data: {
          platformProviderBudgetDisabled: input.disabled,
          platformBudgetDisabledAt: input.disabled ? now : null,
        },
      });
      if (changed.count !== 1) this.stale();
      await this.audit.logInTransaction(tx, {
        ...actor,
        action: input.disabled ? 'ai_platform_budget.disable' : 'ai_platform_budget.restore',
        entity: 'ai_runtime_control', entityId: '1',
        details: { platformProviderBudgetDisabled: input.disabled },
      });
      return tx.aiRuntimeControl.findUniqueOrThrow({ where: { id: 1 } });
    });
  }

  private stale(): never {
    throw new ConflictException({
      code: 'AI_RUNTIME_CONTROL_STALE', message: 'AI runtime control changed; reload before retrying',
    });
  }
}

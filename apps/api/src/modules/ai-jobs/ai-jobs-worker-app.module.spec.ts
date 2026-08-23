import { MODULE_METADATA } from '@nestjs/common/constants';
import { AuditModule } from '../audit/audit.module';
import { AiJobsWorkerAppModule } from './ai-jobs-worker-app.module';

describe('AiJobsWorkerAppModule', () => {
  it('imports the audit provider required by AiConfigService', () => {
    const imports = Reflect.getMetadata(
      MODULE_METADATA.IMPORTS,
      AiJobsWorkerAppModule,
    ) as unknown[];

    expect(imports).toContain(AuditModule);
  });
});

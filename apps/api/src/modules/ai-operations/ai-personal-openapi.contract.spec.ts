import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AiPersonalCoursesEnabledGuard } from '../../common/guards/ai-personal-courses-enabled.guard';
import { LearningProjectsController } from '../learning-projects/learning-projects.controller';
import { LearningProjectsService } from '../learning-projects/learning-projects.service';
import { AiOperationsAlertService } from './ai-operations-alert.service';
import { AiOperationsController } from './ai-operations.controller';
import { AiOperationsService } from './ai-operations.service';
import { AiCourseMetricsController } from './ai-course-metrics.controller';
import { AiCapabilitiesController } from './ai-capabilities.controller';
import { AiRuntimeControlService } from './ai-runtime-control.service';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

describe('AI personal-course OpenAPI contract', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [LearningProjectsController, AiOperationsController, AiCourseMetricsController, AiCapabilitiesController],
      providers: [
        { provide: LearningProjectsService, useValue: {} },
        { provide: AiOperationsService, useValue: {} },
        { provide: AiOperationsAlertService, useValue: {} },
        { provide: AiRuntimeControlService, useValue: {} },
        { provide: ConfigService, useValue: { get: () => false } },
        { provide: PrismaService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard).useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard).useValue({ canActivate: () => true })
      .overrideGuard(AiPersonalCoursesEnabledGuard).useValue({ canActivate: () => true })
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    await app.init();
  });

  afterAll(() => app.close());

  it('exports the idempotency header and expected success codes for user/admin paths', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build());
    const create = document.paths['/api/v1/learning-projects']?.post;
    expect(create?.parameters).toEqual(expect.arrayContaining([
      expect.objectContaining({ in: 'header', name: 'Idempotency-Key', required: true }),
    ]));
    expect(create?.responses).toHaveProperty('202');
    const budgetExceededResponse = create?.responses?.['429'] as
      | { content?: Record<string, { schema?: unknown }> }
      | undefined;
    expect(budgetExceededResponse?.content?.['application/json']?.schema).toEqual(expect.objectContaining({
      required: expect.arrayContaining(['reason', 'retryAfter']),
    }));
    expect(document.paths['/api/v1/learning-projects/{projectId}/jobs/{jobId}']?.get?.responses).toHaveProperty('200');
    expect(document.paths['/api/v1/admin/ai-operations/metrics']?.get?.responses).toHaveProperty('200');
    expect(document.paths['/api/v1/admin/ai-course-metrics']?.get?.responses).toHaveProperty('200');
    expect(document.paths['/api/v1/admin/ai-operations/dlq']?.get?.responses).toHaveProperty('200');
    expect(document.paths['/api/v1/admin/ai-operations/dlq/{jobId}/replay']?.post?.responses).toHaveProperty('202');
    expect(document.paths['/api/v1/ai-personal-courses/capabilities']?.get?.responses).toHaveProperty('200');
    expect(document.paths['/api/v1/admin/ai-operations/runtime-control']?.get?.responses).toHaveProperty('200');
    expect(document.paths['/api/v1/admin/ai-operations/runtime-control/personal-courses']?.patch?.responses).toHaveProperty('200');
    expect(document.paths['/api/v1/admin/ai-operations/runtime-control/platform-budget']?.patch?.responses).toHaveProperty('200');
  });
});

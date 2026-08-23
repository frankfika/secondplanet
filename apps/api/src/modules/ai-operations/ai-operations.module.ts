import { Module } from '@nestjs/common';
import { LearningProjectsModule } from '../learning-projects/learning-projects.module';
import { AiOperationsAlertService } from './ai-operations-alert.service';
import { AiOperationsController } from './ai-operations.controller';
import { AiOperationsService } from './ai-operations.service';
import { AI_OPERATIONS_ALERT_SENDER, type AiOperationsAlertSender } from './ai-operations.types';
import { AiCourseMetricsController } from './ai-course-metrics.controller';
import { AiJobsModule } from '../ai-jobs/ai-jobs.module';
import { AiCapabilitiesController } from './ai-capabilities.controller';
import { AiRuntimeControlService } from './ai-runtime-control.service';

const alertSender: AiOperationsAlertSender = {
  async send(url, payload, timeoutMs) {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') throw new Error('AI alert webhook must use HTTPS');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload), signal: controller.signal,
      });
      if (!response.ok) throw new Error(`AI alert webhook returned ${response.status}`);
    } finally {
      clearTimeout(timer);
    }
  },
};

@Module({
  imports: [LearningProjectsModule, AiJobsModule],
  controllers: [AiOperationsController, AiCourseMetricsController, AiCapabilitiesController],
  providers: [
    AiOperationsService,
    AiOperationsAlertService,
    AiRuntimeControlService,
    { provide: AI_OPERATIONS_ALERT_SENDER, useValue: alertSender },
  ],
})
export class AiOperationsModule {}

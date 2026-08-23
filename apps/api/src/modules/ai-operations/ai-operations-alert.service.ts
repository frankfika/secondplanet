import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../../common/redis/redis.service';
import { AiOperationsService } from './ai-operations.service';
import { AI_OPERATIONS_ALERT_SENDER, type AiOperationsAlertSender } from './ai-operations.types';

@Injectable()
export class AiOperationsAlertService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AiOperationsAlertService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly operations: AiOperationsService,
    private readonly config: ConfigService,
    private readonly redis: RedisService,
    @Inject(AI_OPERATIONS_ALERT_SENDER) private readonly sender: AiOperationsAlertSender,
  ) {}

  onModuleInit() {
    if (!(this.config.get<string>('AI_OPS_ALERT_WEBHOOK') ??
      this.config.get<string>('AI_OPERATIONS_ALERT_WEBHOOK_URL'))?.trim()) return;
    this.timer = setInterval(() => {
      void this.evaluate().catch((error) => {
        this.logger.warn(`Scheduled AI operations alert evaluation failed: ${(error as Error).message}`);
      });
    }, this.number('AI_OPERATIONS_ALERT_EVALUATION_INTERVAL_MS', 60_000));
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async evaluate() {
    const metrics = await this.operations.metrics(5);
    const reasons: string[] = [];
    if (metrics.queue.queued >= this.number('AI_ALERT_QUEUE_DEPTH', 100)) reasons.push('queue_depth');
    if ((metrics.queue.oldestQueuedAgeSeconds ?? 0) >= this.number('AI_ALERT_OLDEST_QUEUED_SECONDS', 300)) reasons.push('queue_lag');
    if (metrics.queue.stranded > 0) reasons.push('stranded_jobs');
    if (metrics.failures.finalFailed >= this.number('AI_ALERT_FAILED_JOBS', 10)) reasons.push('failed_jobs');
    if (metrics.failures.providerRequests >= 10 && metrics.failures.providerErrorRate > 0.1) reasons.push('provider_error_rate');
    if (metrics.worker.status === 'degraded' && (metrics.worker.ageSeconds === null || metrics.worker.ageSeconds > 60)) reasons.push('worker_heartbeat_stale');
    if (metrics.cost.budgetUsedPercent >= 100) reasons.push('budget_100_percent');
    else if (metrics.cost.budgetUsedPercent >= 80) reasons.push('budget_80_percent');
    if (reasons.length === 0) return { sent: false, reasons, metrics };

    const url = (this.config.get<string>('AI_OPS_ALERT_WEBHOOK') ??
      this.config.get<string>('AI_OPERATIONS_ALERT_WEBHOOK_URL'))?.trim();
    if (!url) return { sent: false, reasons, metrics };
    const dedupeKey = `ai-ops:alert:${reasons.slice().sort().join(',')}`;
    const claimed = await this.redis.getClient().set(
      dedupeKey, metrics.sampledAt, 'PX', this.number('AI_OPERATIONS_ALERT_COOLDOWN_MS', 900_000), 'NX',
    );
    if (claimed !== 'OK') return { sent: false, reasons, metrics };

    try {
      await this.sender.send(url, { event: 'ai_operations_alert', reasons, metrics }, 5_000);
      return { sent: true, reasons, metrics };
    } catch (error) {
      await this.redis.getClient().del(dedupeKey).catch(() => undefined);
      this.logger.warn(`AI operations alert delivery failed: ${(error as Error).message}`);
      throw error;
    }
  }

  private number(key: string, fallback: number) {
    const value = Number(this.config.get<number | string>(key));
    return Number.isFinite(value) && value > 0 ? value : fallback;
  }
}

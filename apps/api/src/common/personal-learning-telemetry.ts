import { Logger } from '@nestjs/common';
import { LearningEventType, Prisma } from '@prisma/client';

type LearningEventWriter = {
  learningEvent?: {
    create(args: Prisma.LearningEventCreateArgs): Promise<unknown>;
  };
};

const logger = new Logger('PersonalLearningTelemetry');

/**
 * Writes server-authoritative funnel events. Metadata is intentionally an
 * allowlisted set of opaque identifiers/versions; prompts, answers and lesson
 * content must never be passed here.
 */
export function recordPersonalLearningEvent(
  client: LearningEventWriter,
  input: {
    userId: string;
    eventType: Extract<LearningEventType, `personal_${string}`>;
    lessonId?: string;
    projectId: string;
    jobId?: string;
    planVersion?: number;
    contentVersion?: number;
    attemptId?: string;
  },
) {
  const { userId, eventType, lessonId, ...metadata } = input;
  // Some isolated unit-test transaction fakes intentionally expose only the
  // model under test. Real Prisma clients always expose learningEvent.
  if (!client.learningEvent) {
    // 不再静默吞掉: 打一条 warn, 否则漏斗事件丢失时完全无线索
    logger.warn(
      `learning event skipped: client has no learningEvent model (user=${userId} type=${eventType} project=${input.projectId})`,
    );
    return Promise.resolve(undefined);
  }
  return client.learningEvent.create({
    data: {
      userId,
      eventType,
      lessonId,
      metadata: metadata as Prisma.InputJsonValue,
    },
  });
}

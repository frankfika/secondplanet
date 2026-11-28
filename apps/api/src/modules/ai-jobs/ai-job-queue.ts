import { AiJobType } from '@prisma/client';

/**
 * 队列名。
 *
 * ⚠️ 语义与实际负载不符 (P3-7 2026-11-27): 名字叫 'ai-course-generation',
 * 但这条队列实际承载 schema.prisma 的全部 5 种 AiJobType
 * (course_plan / lesson_content / lesson_variant / assessment_generate /
 * assessment_grade)。**不要改名** —— 改名会让生产 Redis 里在途的任务失联
 * (worker 监听不到, 任务卡在 running 直到超时)。要改语义请改代码里的引用,
 * 不要改这个字符串。
 */
export const AI_JOB_QUEUE_NAME = 'ai-course-generation';

export interface AiJobQueuePayload {
  id: string;
  type: AiJobType;
}
export abstract class AiJobQueue {
  abstract add(payload: AiJobQueuePayload): Promise<void>;
  abstract has(jobId: string): Promise<boolean>;
  abstract remove(jobId: string): Promise<void>;
  abstract close(): Promise<void>;
}

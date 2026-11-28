/**
 * ai-job-queue.constants.ts — AI 任务队列的共享常量
 *
 * P2-5 2026-11-27: BullMQ key prefix 的兜底值 'aicourse' 之前在 4 处各写一份
 * (ai-job-semaphore / ai-job-worker-runtime / bullmq-ai-job-queue /
 * ai-worker-heartbeat), 改环境变量默认值时容易漏改一处, 导致 semaphore key
 * 与队列 key 落到不同 namespace。现在收敛到这里。
 */

/**
 * AI_JOB_QUEUE_PREFIX 未配置时的兜底值。
 *
 * 注意各调用点原来的取值方式不同 (`||` vs `??`): `||` 还会把空字符串兜底成
 * 'aicourse', `??` 不会。这里只统一**值**, 各调用点保留原有运算符, 行为不变。
 */
export const AI_JOB_QUEUE_PREFIX_FALLBACK = 'aicourse';

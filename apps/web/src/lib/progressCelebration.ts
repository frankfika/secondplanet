/**
 * progressCelebration — 把「完成课时 / 完成实践项目」的奖励结果翻译成庆祝提示
 *
 * 背景(P1-5):
 *   后端 `POST /api/v1/progress/lessons/:id/complete` 会返回
 *   `pointsAwarded` 与 `newlyUnlockedBadges`, 但前端此前一个地方都没读 ——
 *   学员点完「标记完成」屏幕上什么变化都没有, 积分和徽章是「静默入账」的。
 *   主学习播放器(PlatformLearningContainer)尤其明显: 那里连 toast 都没有。
 *
 * 设计:
 *   - 纯函数, 不依赖 React —— 好测、好复用。
 *   - 对缺失字段**宽容**: 实践项目完成接口目前不返回积分/徽章
 *     (后端那边是 fire-and-forget 发奖, 见 practices.service.ts),
 *     所以读取时按「有就用、没有就跳过」处理, 不当成错误。
 *   - 文案统一在这里出, 避免三处各写一遍。
 */

export interface NewlyUnlockedBadge {
  badgeId: string;
  name: string;
  pointsAwarded?: number;
}

/** 后端 complete 接口返回体里我们关心的两个字段(都可能是 undefined) */
export interface CompletionReward {
  pointsAwarded?: number | null;
  newlyUnlockedBadges?: NewlyUnlockedBadge[] | null;
}

/**
 * 由完成结果生成庆祝文案。
 *
 * @returns 空数组 = 没有可展示的奖励(不弹任何提示)
 */
export function buildCompletionCelebration(result: CompletionReward | null | undefined): string[] {
  const messages: string[] = [];
  if (!result) return messages;

  const points = typeof result.pointsAwarded === 'number' ? result.pointsAwarded : 0;
  if (points > 0) {
    messages.push(`完成奖励 +${points} 积分`);
  }

  const badges = Array.isArray(result.newlyUnlockedBadges) ? result.newlyUnlockedBadges : [];
  for (const badge of badges) {
    const name = typeof badge?.name === 'string' ? badge.name.trim() : '';
    if (name) {
      messages.push(`解锁徽章「${name}」`);
    }
  }

  return messages;
}

/**
 * 把庆祝文案推给 toast。showToast 形参与 useToast() 的 showToast 一致。
 *
 * @returns 实际弹出的提示条数
 */
export function announceCompletion(
  result: CompletionReward | null | undefined,
  showToast: (message: string, variant?: 'success' | 'error' | 'info' | 'warning', durationMs?: number) => void,
  options?: { fallbackMessage?: string; durationMs?: number },
): number {
  const messages = buildCompletionCelebration(result);
  if (messages.length === 0) {
    if (options?.fallbackMessage) {
      showToast(options.fallbackMessage, 'success', options.durationMs);
      return 1;
    }
    return 0;
  }
  const durationMs = options?.durationMs ?? 5000;
  for (const message of messages) {
    showToast(message, 'success', durationMs);
  }
  return messages.length;
}

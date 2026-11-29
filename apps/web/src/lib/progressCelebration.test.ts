/**
 * progressCelebration — 完成课时 / 实践项目后的积分与徽章提示
 *
 * 覆盖 P1-5: 后端 complete 接口返回的 pointsAwarded / newlyUnlockedBadges
 * 此前前端一个地方都没读, 学员点完「标记完成」屏幕上零变化。
 */
import { describe, expect, it, vi } from 'vitest';
import { announceCompletion, buildCompletionCelebration } from './progressCelebration';

describe('buildCompletionCelebration', () => {
  it('积分 > 0 → 生成一条积分提示', () => {
    expect(buildCompletionCelebration({ pointsAwarded: 10 })).toEqual(['完成奖励 +10 积分']);
  });

  it('积分 = 0 → 不生成积分提示(幂等重复完成时不刷屏)', () => {
    expect(buildCompletionCelebration({ pointsAwarded: 0, newlyUnlockedBadges: [] })).toEqual([]);
  });

  it('徽章 → 每枚徽章一条提示, 名称保留中文书名号', () => {
    expect(
      buildCompletionCelebration({
        pointsAwarded: 0,
        newlyUnlockedBadges: [
          { badgeId: 'b1', name: '初出茅庐', pointsAwarded: 50 },
          { badgeId: 'b2', name: '持之以恒', pointsAwarded: 80 },
        ],
      }),
    ).toEqual(['解锁徽章「初出茅庐」', '解锁徽章「持之以恒」']);
  });

  it('积分 + 徽章同时存在 → 积分在前, 徽章在后', () => {
    const messages = buildCompletionCelebration({
      pointsAwarded: 10,
      newlyUnlockedBadges: [{ badgeId: 'b1', name: '初出茅庐' }],
    });
    expect(messages).toEqual(['完成奖励 +10 积分', '解锁徽章「初出茅庐」']);
  });

  it('缺字段 / null / undefined → 返回空数组, 不抛异常(实践项目接口目前不返回这两个字段)', () => {
    expect(buildCompletionCelebration(null)).toEqual([]);
    expect(buildCompletionCelebration(undefined)).toEqual([]);
    expect(buildCompletionCelebration({})).toEqual([]);
    expect(buildCompletionCelebration({ pointsAwarded: null, newlyUnlockedBadges: null })).toEqual([]);
  });

  it('徽章没有 name → 跳过该条, 不弹空文案', () => {
    expect(
      buildCompletionCelebration({ newlyUnlockedBadges: [{ badgeId: 'b1', name: '  ' }] }),
    ).toEqual([]);
  });
});

describe('announceCompletion', () => {
  it('把每条庆祝文案推给 toast', () => {
    const showToast = vi.fn();
    const count = announceCompletion(
      { pointsAwarded: 10, newlyUnlockedBadges: [{ badgeId: 'b1', name: '初出茅庐' }] },
      showToast,
    );
    expect(count).toBe(2);
    expect(showToast).toHaveBeenCalledTimes(2);
    expect(showToast).toHaveBeenNthCalledWith(1, '完成奖励 +10 积分', 'success', 5000);
    expect(showToast).toHaveBeenNthCalledWith(2, '解锁徽章「初出茅庐」', 'success', 5000);
  });

  it('没有奖励但给了 fallbackMessage → 弹一条通用成功提示', () => {
    const showToast = vi.fn();
    const count = announceCompletion({}, showToast, { fallbackMessage: '实践项目已标记完成' });
    expect(count).toBe(1);
    expect(showToast).toHaveBeenCalledWith('实践项目已标记完成', 'success', undefined);
  });

  it('没有奖励也没有 fallbackMessage → 不弹任何提示', () => {
    const showToast = vi.fn();
    expect(announceCompletion({}, showToast)).toBe(0);
    expect(showToast).not.toHaveBeenCalled();
  });
});

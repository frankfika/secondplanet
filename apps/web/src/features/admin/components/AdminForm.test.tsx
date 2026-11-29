/**
 * AdminForm — AdminLabel 的 label 关联 (P2-3)
 *
 * 之前 AdminLabel 渲染的是「没有 htmlFor 的裸 <label>」:
 *   - 它跟任何控件都没有关联, 屏幕阅读器读不出它指向谁;
 *   - axe 也判不出 label 指向谁。
 * 现在: 传 htmlFor → 真正的 <label for>; 不传 → 分组标题(<span> + id),
 * 分组容器用 aria-labelledby 引用。
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AdminLabel } from './AdminForm';

describe('AdminLabel', () => {
  it('传 htmlFor → 渲染 <label for>, 目标控件可被 getByLabelText 找到', () => {
    render(
      <>
        <AdminLabel htmlFor="course-search">搜索课程</AdminLabel>
        <input id="course-search" type="text" />
      </>,
    );

    const label = screen.getByText('搜索课程');
    expect(label.tagName).toBe('LABEL');
    expect(label).toHaveAttribute('for', 'course-search');
    expect(screen.getByLabelText('搜索课程')).toHaveAttribute('id', 'course-search');
  });

  it('不传 htmlFor → 渲染分组标题 <span>, 且带可用 id 供 aria-labelledby 引用', () => {
    render(
      <>
        <AdminLabel id="rule-group-label">嵌套规则</AdminLabel>
        <div role="group" aria-labelledby="rule-group-label">
          <input type="text" aria-label="叶子条件" />
        </div>
      </>,
    );

    const label = screen.getByText('嵌套规则');
    expect(label.tagName).toBe('SPAN');
    expect(label).toHaveAttribute('id', 'rule-group-label');
    // 分组容器的可访问名来自这个标题
    expect(screen.getByRole('group')).toHaveAccessibleName('嵌套规则');
  });

  it('不传 htmlFor 也不传 id → 仍渲染分组标题, 不产生指向空目标的 for 属性', () => {
    render(<AdminLabel>纯分组标题</AdminLabel>);
    const label = screen.getByText('纯分组标题');
    expect(label.tagName).toBe('SPAN');
    expect(label).not.toHaveAttribute('for');
    expect(label.id).toBeTruthy();
  });
});

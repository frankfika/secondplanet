/**
 * EmptyState — 基础组件
 *
 * 全站空态统一组件:icon + title + description + 可选 action
 * 用法:课程列表空 / 搜索无结果 / 通知列表空 等场景。
 *
 * 设计系统约定(见 DESIGN.md §9):
 *   - 空态是设计过的,不是「没内容」的副产品:有图标位、有标题、有下一步动作
 *   - 不用插画、不用 3D 胖图标 —— 图标容器 6px 圆角 + 单色描边
 *   - 描边用 dashed:这是「这里本该有东西」的约定,不是装饰
 */
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center py-12 px-6',
        'rounded-2xl bg-neutral-50',
        'border border-dashed border-neutral-300',
        className,
      )}
    >
      {icon && (
        <div
          className={cn(
            'w-12 h-12 rounded-xl flex items-center justify-center mb-4',
            'bg-neutral-100 text-neutral-700',
          )}
          aria-hidden="true"
        >
          {icon}
        </div>
      )}
      <h3 className="text-heading-3 font-semibold text-neutral-900">{title}</h3>
      {description && (
        <p className="mt-1.5 text-body-sm text-neutral-600 max-w-sm">{description}</p>
      )}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

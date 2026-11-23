/**
 * Card — 基础组件
 *
 * variant: default(描边卡片) / elevated(带浮层阴影) / outlined(无底,只留描边)
 * padding: sm / md / lg / none
 * hoverable:可选 —— hover 只加阴影或升描边,**不做位移**(见 DESIGN.md §9)
 *
 * 设计系统约定:
 *   - 底 neutral-0,描边 neutral-200,圆角 12px(rounded-lg),内边距 24px(md)
 *   - 层级靠表面阶梯 + 发丝描边,阴影只是补充(DESIGN.md §7)
 *   - 暗色下卡片比页面底浅一档(neutral-0 > neutral-50),靠 surface 阶梯而非阴影
 */
import { forwardRef, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/cn';

export type CardVariant = 'default' | 'elevated' | 'outlined';
export type CardPadding = 'sm' | 'md' | 'lg' | 'none';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  padding?: CardPadding;
  hoverable?: boolean;
  children?: ReactNode;
}

const variantClass: Record<CardVariant, string> = {
  default: 'bg-neutral-0 border border-neutral-200',
  elevated: 'bg-neutral-0 border border-neutral-200 shadow-md',
  outlined: 'bg-transparent border border-neutral-200',
};

const paddingClass: Record<CardPadding, string> = {
  none: '',
  sm: 'p-4',
  md: 'p-6',
  lg: 'p-8',
};

export const Card = forwardRef<HTMLDivElement, CardProps>(function Card(
  { variant = 'default', padding = 'md', hoverable = false, className, children, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      className={cn(
        'rounded-lg transition-[border-color,box-shadow]',
        variantClass[variant],
        paddingClass[padding],
        hoverable && 'hover:border-neutral-300 hover:shadow-sm cursor-pointer',
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
});

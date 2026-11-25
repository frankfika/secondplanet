/**
 * Input — 基础组件
 *
 * 支持:
 *   - label(顶部) / hint(底部辅助) / error(底部红字)
 *   - leftIcon / rightIcon
 *   - 受控(value/onChange) + 非受控(defaultValue) 都支持
 *   - forwardRef 暴露原生 <input> ref
 *
 * 设计系统约定(见 DESIGN.md §9):
 *   - 高 40px(移动端 44px),圆角 8px,描边 neutral-300
 *   - focus 描边升 brand-500 + 2px 环
 *   - **移动端字号 ≥ 16px**(iOS 会自动放大页面),桌面 13px
 *   - label 用 neutral-700,不用 900 —— label 不该跟正文抢
 */
import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/cn';

export type InputSize = 'sm' | 'md' | 'lg';

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: string;
  hint?: string;
  error?: string;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  size?: InputSize;
  fullWidth?: boolean;
}

const sizeClass: Record<InputSize, string> = {
  sm: 'h-8 max-sm:min-h-11 text-[16px] sm:text-body-sm px-3',
  md: 'h-10 max-sm:min-h-11 text-[16px] sm:text-body-sm px-4',
  lg: 'h-12 max-sm:min-h-11 text-[16px] sm:text-body px-4',
};

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    label,
    hint,
    error,
    leftIcon,
    rightIcon,
    size = 'md',
    fullWidth = false,
    disabled,
    className,
    id,
    required,
    ...rest
  },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  const hasError = Boolean(error);

  return (
    <div className={cn('flex flex-col gap-1.5', fullWidth && 'w-full')}>
      {label && (
        <label htmlFor={inputId} className="text-body-sm font-medium text-neutral-700">
          {label}
          {required && <span className="text-danger-500 ml-1">*</span>}
        </label>
      )}
      <div
        className={cn(
          'relative flex items-center rounded-xl border transition-colors',
          'bg-neutral-50/70 focus-within:bg-neutral-0',
          hasError
            ? 'border-danger-500 focus-within:ring-2 focus-within:ring-danger-500/20'
            : 'border-neutral-200 hover:border-neutral-300 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/20',
          disabled && 'opacity-50 cursor-not-allowed',
        )}
      >
        {leftIcon && (
          <span className="pl-3 text-neutral-500 inline-flex shrink-0" aria-hidden="true">
            {leftIcon}
          </span>
        )}
        <input
          ref={ref}
          id={inputId}
          disabled={disabled}
          required={required}
          aria-invalid={hasError || undefined}
          aria-describedby={describedBy}
          className={cn(
            'w-full bg-transparent outline-none',
            'text-neutral-900 placeholder:text-neutral-400',
            sizeClass[size],
            leftIcon && 'pl-2',
            rightIcon && 'pr-2',
            className,
          )}
          {...rest}
        />
        {rightIcon && (
          <span className="pr-3 text-neutral-500 inline-flex shrink-0">{rightIcon}</span>
        )}
      </div>
      {hint && !error && (
        <p id={hintId} className="text-caption text-neutral-600">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-caption text-danger-700" role="alert">
          {error}
        </p>
      )}
    </div>
  );
});

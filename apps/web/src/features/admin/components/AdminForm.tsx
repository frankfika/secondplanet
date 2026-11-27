/**
 * AdminForm — 公共管理后台表单与页头组件（统一温暖轻编辑体风格）
 */
import { useId, type ReactNode } from 'react';
import { cn } from '../../../lib/cn';

export type AdminButtonVariant = 'primary' | 'secondary' | 'danger';
export type AdminButtonSize = 'sm' | 'md';

export const ADMIN_INPUT_CLASS =
  'w-full rounded-xl border border-neutral-200 bg-neutral-50/70 px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-brand-500 focus:bg-neutral-0 focus:outline-none focus:ring-2 focus:ring-brand-500/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

export const ADMIN_CARD_CLASS =
  'rounded-2xl border border-neutral-200/80 bg-neutral-0 shadow-sm';

// =============================================================
// AdminPageHeader — 统一后台页头（对齐 AdminLayout / AdminDegreesPage）
// =============================================================
export function AdminPageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex items-end justify-between flex-wrap gap-4 mb-6', className)}>
      <div className="min-w-0">
        {eyebrow && (
          <div className="text-xs font-semibold text-brand-700 mb-1">{eyebrow}</div>
        )}
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">
          {title}
        </h2>
        {description && (
          <p className="mt-1 text-xs sm:text-sm text-neutral-500 leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex items-center flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

// =============================================================
// AdminField — text / number input + textarea
// =============================================================
export function AdminField({
  label,
  value,
  onChange,
  type = 'text',
  required,
  multiline,
  disabled,
  placeholder,
  rows,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  multiline?: boolean;
  disabled?: boolean;
  placeholder?: string;
  rows?: number;
}) {
  const id = useId();
  return (
    <div>
      <label
        htmlFor={id}
        className="text-xs font-medium text-neutral-700 mb-1.5 flex items-center gap-1"
      >
        {label}
        {required && <span className="text-danger-700">*</span>}
      </label>
      {multiline ? (
        <textarea
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={rows ?? 3}
          required={required}
          disabled={disabled}
          placeholder={placeholder}
          className={cn(ADMIN_INPUT_CLASS, 'resize-y')}
        />
      ) : (
        <input
          id={id}
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={required}
          disabled={disabled}
          placeholder={placeholder}
          className={ADMIN_INPUT_CLASS}
        />
      )}
    </div>
  );
}

// =============================================================
// AdminSelect — select 下拉
// =============================================================
export function AdminSelect({
  label,
  value,
  onChange,
  options,
  required,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  required?: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div>
      <label
        htmlFor={id}
        className="text-xs font-medium text-neutral-700 mb-1.5 flex items-center gap-1"
      >
        {label}
        {required && <span className="text-danger-700">*</span>}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        disabled={disabled}
        className={ADMIN_INPUT_CLASS}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

// =============================================================
// AdminButton — primary / secondary / danger
// =============================================================
export function AdminButton({
  children,
  onClick,
  variant = 'primary',
  size = 'md',
  disabled,
  type = 'button',
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: AdminButtonVariant;
  size?: AdminButtonSize;
  disabled?: boolean;
  type?: 'button' | 'submit';
  className?: string;
}) {
  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-full font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap';
  const sizeCls = size === 'sm' ? 'px-3.5 py-1.5 text-xs' : 'px-5 py-2.5 text-xs sm:text-sm';
  const variantCls = {
    primary: 'bg-neutral-900 text-neutral-0 hover:bg-neutral-800',
    secondary:
      'border border-neutral-200 bg-neutral-0 text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900 hover:border-neutral-300',
    danger:
      'border border-danger-500/30 bg-danger-100 text-danger-700 hover:bg-danger-500 hover:text-ink-fg',
  }[variant];
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cn(base, sizeCls, variantCls, className)}
    >
      {children}
    </button>
  );
}

// =============================================================
// AdminLabel — 小标题(用于表单内分组)
// =============================================================
export function AdminLabel({ children }: { children: ReactNode }) {
  return (
    <label className="text-xs font-medium text-neutral-700 mb-1.5 block">
      {children}
    </label>
  );
}

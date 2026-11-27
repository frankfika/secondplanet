import type { ReactNode } from 'react';
import { ADMIN_INPUT_CLASS, ADMIN_CARD_CLASS } from '../components/AdminForm';
import { cn } from '../../../lib/cn';

export const inputClass = ADMIN_INPUT_CLASS;

export function Field({
  label,
  value,
  onChange,
  type = 'text',
  required,
  multiline,
  placeholder,
  min,
  max,
  step,
  error,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  multiline?: boolean;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  error?: string;
}) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-neutral-700 mb-1.5 flex items-center gap-1">
        {label}
        {required && <span className="text-danger-700">*</span>}
      </span>
      {multiline ? (
        <textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          rows={3}
          required={required}
          placeholder={placeholder}
          className={cn(inputClass, 'resize-y')}
        />
      ) : (
        <input
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          required={required}
          placeholder={placeholder}
          min={min}
          max={max}
          step={step}
          aria-invalid={!!error}
          className={inputClass}
        />
      )}
      {error && (
        <p role="alert" className="mt-1 text-xs text-danger-700">
          {error}
        </p>
      )}
    </label>
  );
}

export function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<{ value: string; label: string }>;
}) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-neutral-700 mb-1.5 block">
        {label}
      </span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Panel({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className={cn(ADMIN_CARD_CLASS, 'p-5 md:p-6')}>
      <div className="flex items-center justify-between gap-3 mb-4">
        <h3 className="text-sm sm:text-base font-semibold tracking-tight text-neutral-900">
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export const actionButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-full bg-neutral-900 text-neutral-0 px-4 py-2 text-xs font-semibold whitespace-nowrap hover:bg-neutral-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

export const outlineButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-0 text-neutral-700 px-4 py-2 text-xs font-semibold whitespace-nowrap hover:bg-neutral-50 hover:text-neutral-900 hover:border-neutral-300 transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

export const dangerButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-full border border-danger-500/30 bg-danger-100 text-danger-700 px-4 py-2 text-xs font-semibold whitespace-nowrap hover:bg-danger-500 hover:text-ink-fg transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

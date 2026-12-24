'use client';

import { sanitizeDecimalDraft, sanitizeIntegerDraft } from '@/lib/numeric';

export interface NumericInputProps {
  id?: string;
  name?: string;
  mode: 'integer' | 'decimal';
  /** Controlled string value so users can temporarily clear and replace text naturally. */
  value: string;
  onValueChange: (value: string) => void;
  onBlur?: () => void;
  min?: number;
  max?: number;
  step?: number;
  maxDecimals?: number;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  error?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
}

/**
 * String-backed numeric input without distracting browser spinner arrows.
 * Preserves full keyboard editing (including ArrowUp/ArrowDown stepping for integers)
 * and never coerces empty text to a default value mid-keystroke.
 */
export function NumericInput({
  id,
  name,
  mode,
  value,
  onValueChange,
  onBlur,
  min,
  max,
  step = 1,
  maxDecimals = 2,
  placeholder,
  className = 'input tabular-nums',
  disabled,
  readOnly,
  required,
  error,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
}: NumericInputProps) {
  const errId = id && error ? `${id}-error` : undefined;
  const describedBy = [ariaDescribedBy, errId].filter(Boolean).join(' ') || undefined;

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value;
    onValueChange(
      mode === 'integer'
        ? sanitizeIntegerDraft(raw)
        : sanitizeDecimalDraft(raw, maxDecimals),
    );
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (disabled || readOnly || mode !== 'integer') return;
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const cur = /^\d+$/.test(value.trim()) ? Number(value.trim()) : (min ?? 0) - step;
    const delta = e.key === 'ArrowUp' ? step : -step;
    let next = cur + delta;
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    onValueChange(String(next));
  }

  return (
    <input
      id={id}
      name={name}
      type="text"
      inputMode={mode === 'integer' ? 'numeric' : 'decimal'}
      autoComplete="off"
      className={className}
      placeholder={placeholder}
      value={value}
      disabled={disabled}
      readOnly={readOnly}
      required={required}
      aria-invalid={error ? true : undefined}
      aria-label={ariaLabel}
      aria-describedby={describedBy}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      onBlur={onBlur}
    />
  );
}

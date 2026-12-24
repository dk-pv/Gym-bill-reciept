/** Pure string-first numeric input helpers. Never coerce empty text to a default while typing. */

export function sanitizeIntegerDraft(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function sanitizeDecimalDraft(raw: string, maxDecimals = 2): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const dotIndex = cleaned.indexOf('.');
  if (dotIndex === -1) return cleaned;
  const intPart = cleaned.slice(0, dotIndex);
  const fracPart = cleaned
    .slice(dotIndex + 1)
    .replace(/\./g, '')
    .slice(0, maxDecimals);
  return `${intPart}.${fracPart}`;
}

export interface IntegerValidationOptions {
  label: string;
  min: number;
  max: number;
  required?: boolean;
}

export function validateIntegerInput(
  raw: string,
  { label, min, max, required = true }: IntegerValidationOptions,
): { value?: number; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return required ? { error: `${label} is required.` } : {};
  }
  if (!/^\d+$/.test(trimmed)) {
    return { error: `Enter a whole number between ${min} and ${max}.` };
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    return { error: `Enter a whole number between ${min} and ${max}.` };
  }
  return { value };
}

export interface DecimalValidationOptions {
  label: string;
  min?: number;
  max?: number;
  allowZero?: boolean;
  required?: boolean;
  maxDecimals?: number;
}

export function validateDecimalInput(
  raw: string,
  {
    label,
    min = 0,
    max,
    allowZero = false,
    required = true,
    maxDecimals = 2,
  }: DecimalValidationOptions,
): { value?: string; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return required ? { error: `${label} is required.` } : {};
  }
  const pattern = new RegExp(`^\\d{1,10}(?:\\.\\d{1,${maxDecimals}})?$`);
  if (!pattern.test(trimmed)) {
    return { error: `Enter a valid amount (up to ${maxDecimals} decimal places).` };
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value)) {
    return { error: `Enter a valid ${label.toLowerCase()}.` };
  }
  if (!allowZero && value <= 0) {
    return { error: `${label} must be greater than 0.` };
  }
  if (value < min) {
    return { error: `${label} must be at least ${min}.` };
  }
  if (max !== undefined && value > max) {
    return { error: `${label} cannot exceed ${max}.` };
  }
  return { value: trimmed };
}

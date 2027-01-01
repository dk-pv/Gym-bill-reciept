const YMD_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isValidYmd(value: string): boolean {
  if (!YMD_PATTERN.test(value)) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function addMonthsYmd(startYmd: string, months: number): string {
  const [y, m, d] = startYmd.split('-').map(Number);
  const rawMonth = m - 1 + months;
  const targetYear = y + Math.floor(rawMonth / 12);
  const targetMonth = ((rawMonth % 12) + 12) % 12;
  const maxDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, targetMonth, Math.min(d, maxDay)))
    .toISOString()
    .slice(0, 10);
}

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * Validates a required Personal Training start date ("YYYY-MM-DD") against today (IST).
 * Past dates are allowed; future dates are rejected.
 */
export function validatePtStartYmd(
  value: string | null | undefined,
  todayYmd: string,
): string | undefined {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return 'Please select a PT Start Date.';
  if (!isValidYmd(trimmed)) return 'Enter a valid PT Start Date.';
  if (trimmed > todayYmd) return 'PT Start Date cannot be in the future.';
  return undefined;
}

/**
 * Inclusive validity end date for Personal Training ("YYYY-MM-DD"), matching
 * backend `computePtValidUntil` in `src/receipts/numbering.ts`.
 * Adds `durationMonths` calendar months (clamping month-end / leap-day cleanly)
 * and subtracts 1 calendar day:
 * - 2027-01-01 + 1 month  -> 2027-01-31
 * - 2027-01-15 + 3 months -> 2027-04-14
 */
export function computePtValidUntil(
  startYmd: string,
  durationMonths: number,
): string {
  if (!isValidYmd(startYmd)) return '';
  if (!Number.isInteger(durationMonths) || durationMonths < 1 || durationMonths > 12) {
    return '';
  }
  return addDaysYmd(addMonthsYmd(startYmd, durationMonths), -1);
}

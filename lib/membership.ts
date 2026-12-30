import type { DurationUnit, MembershipPeriodStatus } from './api/types';

const YMD_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isValidYmdDate(value: string): boolean {
  if (!YMD_PATTERN.test(value)) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function validateMembershipStartYmd(
  value: string,
  todayYmd: string,
): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return 'Please select a Membership Start Date.';
  if (!isValidYmdDate(trimmed)) return 'Enter a valid Membership Start Date.';
  if (trimmed > todayYmd) return 'Membership Start Date cannot be in the future.';
  return undefined;
}

export function resolveEffectiveMembershipAnchor(
  todayYmd: string,
  existingExpiryIsoDates: Array<string | null | undefined>,
  selectedStartYmd: string,
): { anchor: string; deferredByExistingSchedule: boolean } {
  const sequentialAnchor = resolveScheduleAnchorYmd(todayYmd, existingExpiryIsoDates);
  if (sequentialAnchor > todayYmd) {
    return { anchor: sequentialAnchor, deferredByExistingSchedule: true };
  }
  if (!isValidYmdDate(selectedStartYmd) || selectedStartYmd > todayYmd) {
    return { anchor: '', deferredByExistingSchedule: false };
  }
  return { anchor: selectedStartYmd, deferredByExistingSchedule: false };
}

export function todayIst(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function addPlanDuration(startYmd: string, value: number, unit: DurationUnit): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startYmd)) return '';
  const [y, m, d] = startYmd.split('-').map(Number);
  if (unit === 'DAYS') {
    return new Date(Date.UTC(y, m - 1, d + value)).toISOString().slice(0, 10);
  }
  if (unit === 'WEEKS') {
    return new Date(Date.UTC(y, m - 1, d + value * 7)).toISOString().slice(0, 10);
  }
  const months = unit === 'YEARS' ? value * 12 : value;
  const rawMonth = m - 1 + months;
  const targetYear = y + Math.floor(rawMonth / 12);
  const targetMonth = ((rawMonth % 12) + 12) % 12;
  const maxDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, targetMonth, Math.min(d, maxDay))).toISOString().slice(0, 10);
}

export function resolveScheduleAnchorYmd(
  todayYmd: string,
  expiryIsoDates: Array<string | null | undefined>,
): string {
  let latest = todayYmd;
  for (const raw of expiryIsoDates) {
    const ymd = raw?.slice(0, 10);
    if (ymd && /^\d{4}-\d{2}-\d{2}$/.test(ymd) && ymd > latest) {
      latest = ymd;
    }
  }
  return latest;
}

export function classifyPeriodPreviewStatus(
  startYmd: string,
  expiryYmd: string,
  todayYmd: string,
): MembershipPeriodStatus {
  if (expiryYmd < todayYmd || (expiryYmd > startYmd && expiryYmd <= todayYmd)) {
    return 'EXPIRED';
  }
  if (startYmd > todayYmd) return 'UPCOMING';
  return 'ACTIVE';
}

export function previewSequentialSchedule(
  anchorYmd: string,
  plans: Array<{ durationValue: number; durationUnit: DurationUnit }>,
  todayYmd: string,
): Array<{ start: string; end: string; status: MembershipPeriodStatus }> {
  let cursor = anchorYmd;
  return plans.map((plan) => {
    const start = cursor;
    const end = addPlanDuration(start, plan.durationValue, plan.durationUnit);
    const status = classifyPeriodPreviewStatus(start, end, todayYmd);
    cursor = end;
    return { start, end, status };
  });
}

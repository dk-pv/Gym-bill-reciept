import type { DurationUnit } from './api/types';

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

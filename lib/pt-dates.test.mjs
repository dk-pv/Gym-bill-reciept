import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { todayIst } from './membership.ts';
import { computePtValidUntil, validatePtStartYmd } from './pt-dates.ts';

describe('validatePtStartYmd', () => {
  const today = '2027-01-01';

  it('accepts today (default IST date) and past dates', () => {
    assert.equal(validatePtStartYmd(today, today), undefined);
    assert.equal(validatePtStartYmd('2026-12-31', today), undefined);
    assert.equal(validatePtStartYmd('2024-02-29', today), undefined);
    assert.match(todayIst(), /^\d{4}-\d{2}-\d{2}$/);
  });

  it('rejects empty, invalid calendar, and future dates', () => {
    assert.ok(validatePtStartYmd('', today));
    assert.ok(validatePtStartYmd(undefined, today));
    assert.ok(validatePtStartYmd('2026-02-30', today));
    assert.ok(validatePtStartYmd('2027-01-02', today)?.includes('future'));
  });
});

describe('computePtValidUntil', () => {
  it('matches inclusive 1-month and multi-month validity examples', () => {
    assert.equal(computePtValidUntil('2027-01-01', 1), '2027-01-31');
    assert.equal(computePtValidUntil('2027-01-15', 3), '2027-04-14');
    assert.equal(computePtValidUntil('2027-01-01', 12), '2027-12-31');
    assert.equal(computePtValidUntil('2027-12-15', 2), '2028-02-14');
  });

  it('handles month-end and leap-year boundaries identically to backend', () => {
    assert.equal(computePtValidUntil('2027-01-31', 1), '2027-02-27');
    assert.equal(computePtValidUntil('2027-02-01', 1), '2027-02-28');
    assert.equal(computePtValidUntil('2027-03-31', 1), '2027-04-29');
    assert.equal(computePtValidUntil('2028-01-31', 1), '2028-02-28');
    assert.equal(computePtValidUntil('2028-02-01', 1), '2028-02-29');
    assert.equal(computePtValidUntil('2028-02-29', 12), '2029-02-27');
  });

  it('returns empty string for invalid date or out-of-range duration', () => {
    assert.equal(computePtValidUntil('', 1), '');
    assert.equal(computePtValidUntil('2027-02-30', 1), '');
    assert.equal(computePtValidUntil('2027-01-01', 0), '');
    assert.equal(computePtValidUntil('2027-01-01', 13), '');
  });
});

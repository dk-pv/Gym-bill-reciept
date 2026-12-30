import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addPlanDuration,
  classifyPeriodPreviewStatus,
  isValidYmdDate,
  previewSequentialSchedule,
  resolveEffectiveMembershipAnchor,
  resolveScheduleAnchorYmd,
  todayIst,
  validateMembershipStartYmd,
} from './membership.ts';

describe('membership preview scheduling parity', () => {
  it('handles month-end, year-end, and leap-year boundaries matching backend numbering.ts', () => {
    assert.equal(addPlanDuration('2024-01-31', 1, 'MONTHS'), '2024-02-29');
    assert.equal(addPlanDuration('2025-01-31', 1, 'MONTHS'), '2025-02-28');
    assert.equal(addPlanDuration('2024-02-29', 1, 'YEARS'), '2025-02-28');
    assert.equal(addPlanDuration('2024-02-29', 4, 'YEARS'), '2028-02-29');
    assert.equal(addPlanDuration('2024-02-28', 1, 'DAYS'), '2024-02-29');
    assert.equal(addPlanDuration('2025-02-28', 1, 'DAYS'), '2025-03-01');
    assert.equal(addPlanDuration('2026-12-31', 1, 'DAYS'), '2027-01-01');
    assert.equal(addPlanDuration('2026-12-28', 1, 'WEEKS'), '2027-01-04');
    assert.equal(addPlanDuration('2026-12-31', 1, 'MONTHS'), '2027-01-31');
    assert.equal(addPlanDuration('2026-12-31', 2, 'MONTHS'), '2027-02-28');
  });

  it('queues sequential plans without overlap using half-open intervals', () => {
    const monthly = { durationValue: 1, durationUnit: 'MONTHS' };
    assert.deepEqual(
      previewSequentialSchedule('2024-01-31', [monthly, monthly, monthly], '2024-01-31'),
      [
        { start: '2024-01-31', end: '2024-02-29', status: 'ACTIVE' },
        { start: '2024-02-29', end: '2024-03-29', status: 'UPCOMING' },
        { start: '2024-03-29', end: '2024-04-29', status: 'UPCOMING' },
      ],
    );
    assert.equal(classifyPeriodPreviewStatus('2026-12-24', '2027-12-24', '2027-12-24'), 'EXPIRED');
    assert.equal(classifyPeriodPreviewStatus('2027-12-24', '2028-12-24', '2027-12-24'), 'ACTIVE');
    assert.equal(
      resolveScheduleAnchorYmd('2026-12-25', ['2026-11-01T00:00:00.000Z', '2027-06-30T00:00:00.000Z']),
      '2027-06-30',
    );
    assert.equal(
      resolveScheduleAnchorYmd('2026-12-25', ['2025-12-31T00:00:00.000Z', null]),
      '2026-12-25',
    );
  });

  it('validates Membership Start Date and defers to existing active/upcoming schedules', () => {
    assert.match(todayIst(), /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(isValidYmdDate('2027-01-01'), true);
    assert.equal(isValidYmdDate('2026-02-30'), false);
    assert.equal(isValidYmdDate('01-01-2027'), false);

    assert.equal(validateMembershipStartYmd('', '2027-01-15'), 'Please select a Membership Start Date.');
    assert.equal(validateMembershipStartYmd('2026-02-30', '2027-01-15'), 'Enter a valid Membership Start Date.');
    assert.equal(
      validateMembershipStartYmd('2027-01-16', '2027-01-15'),
      'Membership Start Date cannot be in the future.',
    );
    assert.equal(validateMembershipStartYmd('2027-01-15', '2027-01-15'), undefined);
    assert.equal(validateMembershipStartYmd('2027-01-01', '2027-01-15'), undefined);

    // Backdated start anchors period when member has no active/upcoming plan.
    assert.deepEqual(
      resolveEffectiveMembershipAnchor('2027-01-15', ['2026-12-01T00:00:00.000Z', null], '2027-01-01'),
      { anchor: '2027-01-01', deferredByExistingSchedule: false },
    );
    // Existing active/upcoming plan overrides chosen backdated start date to prevent overlap.
    assert.deepEqual(
      resolveEffectiveMembershipAnchor('2027-01-15', ['2027-02-10T00:00:00.000Z'], '2027-01-01'),
      { anchor: '2027-02-10', deferredByExistingSchedule: true },
    );
    // Invalid or future selected date yields empty anchor when no active schedule exists.
    assert.deepEqual(
      resolveEffectiveMembershipAnchor('2027-01-15', [], '2027-01-16'),
      { anchor: '', deferredByExistingSchedule: false },
    );
  });
});

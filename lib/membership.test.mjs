import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addPlanDuration,
  classifyPeriodPreviewStatus,
  previewSequentialSchedule,
  resolveScheduleAnchorYmd,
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
});

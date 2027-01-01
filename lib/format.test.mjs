// The live preview must print the same strings as the server PDF (backend/src/receipts/receipt-pdf.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cardLastFourProblem,
  displayCatalogueName,
  isTemporaryCatalogueItem,
  itemLabel,
  itemMoney,
  ptBreakdownLabel,
  ptDetailLines,
  receiptDate,
  receiptDay,
  receiptMoney,
  receiptTime,
  upiIdProblem,
} from './format.ts';

test('receipt formats match the BAR N BOX reference receipt', () => {
  assert.equal(receiptMoney('40350'), '₹40350.00');
  assert.equal(receiptMoney('3000.5'), '₹3000.50');
  assert.equal(itemMoney('20000'), '₹20000');
  assert.equal(itemMoney('350.00'), '₹350');
  assert.equal(itemMoney('1499.5'), '₹1499.50');
  assert.equal(itemLabel('Personal Training', 2, '10000'), '2 x PERSONAL TRAINING @ ₹10000');
  assert.equal(itemLabel('Annual Membership', 1, '20000'), 'ANNUAL MEMBERSHIP');
  assert.equal(receiptDay('2027-12-05'), '05/12/2027');
  assert.equal(receiptDate('2026-12-15T13:15:02Z'), '15/12/2026');
  assert.match(receiptTime('2026-12-15T13:15:02Z'), /^06:45:02\sPM$/);
});

test('catalogue display helpers strip TEST - prefix without losing internal temporary status', () => {
  assert.equal(isTemporaryCatalogueItem('TEST - Monthly Membership'), true);
  assert.equal(isTemporaryCatalogueItem('Monthly Membership'), false);
  assert.equal(displayCatalogueName('TEST - Monthly Membership'), 'Monthly Membership');
  assert.equal(displayCatalogueName('Monthly Membership'), 'Monthly Membership');
});

test('payment field validators enforce 4-digit card suffix and UPI ID format', () => {
  assert.equal(cardLastFourProblem('4242'), undefined);
  assert.ok(cardLastFourProblem(''));
  assert.ok(cardLastFourProblem('424'));
  assert.ok(cardLastFourProblem('42a2'));
  assert.equal(upiIdProblem('  name@okaxis  '), undefined);
  assert.ok(upiIdProblem('   '));
  assert.ok(upiIdProblem('not-a-upi'));
});

test('personal training detail lines match receipt PDF format without multiplying by duration', () => {
  assert.deepEqual(ptDetailLines(10, 2, '650', '6500'), [
    'Sessions: 10',
    'Duration: 2 Months',
    'Rate per Session: ₹650',
    'Total: ₹6,500',
  ]);
  assert.deepEqual(ptDetailLines(1, 1, '650', '650'), [
    'Sessions: 1',
    'Duration: 1 Month',
    'Rate per Session: ₹650',
    'Total: ₹650',
  ]);
  assert.deepEqual(ptDetailLines(4, 3, '650.5', '2602'), [
    'Sessions: 4',
    'Duration: 3 Months',
    'Rate per Session: ₹650.50',
    'Total: ₹2,602',
  ]);
  assert.equal(
    ptBreakdownLabel(10, 2, '650'),
    'Sessions: 10 · Duration: 2 Months · Rate per Session: ₹650',
  );
  assert.deepEqual(ptDetailLines(10, 3, '800', '8000', 'Rahul'), [
    'PT Staff: Rahul',
    'Sessions: 10',
    'Duration: 3 Months',
    'Rate per Session: ₹800',
    'Total: ₹8,000',
  ]);
  assert.equal(
    ptBreakdownLabel(10, 3, '800', 'Rahul'),
    'PT Staff: Rahul · Sessions: 10 · Duration: 3 Months · Rate per Session: ₹800',
  );
  assert.deepEqual(ptDetailLines(10, 3, '800', '8000', null), [
    'Sessions: 10',
    'Duration: 3 Months',
    'Rate per Session: ₹800',
    'Total: ₹8,000',
  ]);
  assert.deepEqual(
    ptDetailLines(
      10,
      3,
      '800',
      '8000',
      'Rahul',
      '2027-01-15T00:00:00.000Z',
      '2027-04-14T00:00:00.000Z',
    ),
    [
      'PT Staff: Rahul',
      'Sessions: 10',
      'Duration: 3 Months',
      'PT Start Date: 15/01/2027',
      'PT Valid Until: 14/04/2027',
      'Rate per Session: ₹800',
      'Total: ₹8,000',
    ],
  );
  assert.equal(
    ptBreakdownLabel(10, 3, '800', 'Rahul', '2027-01-15', '2027-04-14'),
    'PT Staff: Rahul · Sessions: 10 · Duration: 3 Months · PT Start Date: 15/01/2027 · PT Valid Until: 14/04/2027 · Rate per Session: ₹800',
  );
  assert.equal(ptDetailLines(null, 2, '650', '6500'), null);
});

test('receiptDate uses Asia/Kolkata midnight boundary independently from membership dates', () => {
  assert.equal(receiptDate('2026-12-31T18:29:59Z'), '31/12/2026');
  assert.equal(receiptDate('2026-12-31T18:30:00Z'), '01/01/2027');
  assert.equal(receiptDay('2027-01-01'), '01/01/2027');
  assert.equal(receiptDay('2027-02-01'), '01/02/2027');
});

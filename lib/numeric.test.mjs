import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  sanitizeDecimalDraft,
  sanitizeIntegerDraft,
  validateDecimalInput,
  validateIntegerInput,
} from './numeric.ts';

test('integer drafts allow clearing, replacing, and typing digits only', () => {
  assert.equal(sanitizeIntegerDraft(''), '');
  assert.equal(sanitizeIntegerDraft('4'), '4');
  assert.equal(sanitizeIntegerDraft('12'), '12');
  assert.equal(sanitizeIntegerDraft('4a-5.9'), '459');
});

test('decimal drafts allow clearing, trailing dots, and 2 decimal places without rounding', () => {
  assert.equal(sanitizeDecimalDraft(''), '');
  assert.equal(sanitizeDecimalDraft('650'), '650');
  assert.equal(sanitizeDecimalDraft('650.'), '650.');
  assert.equal(sanitizeDecimalDraft('650.75'), '650.75');
  assert.equal(sanitizeDecimalDraft('650.759'), '650.75');
  assert.equal(sanitizeDecimalDraft('1.2.3'), '1.23');
  assert.equal(sanitizeDecimalDraft('₹650,25'), '65025');
});

test('integer validator enforces required, min, and max without silent defaults', () => {
  assert.match(
    validateIntegerInput('', { label: 'Number of digits', min: 3, max: 8 }).error ?? '',
    /required/i,
  );
  assert.match(
    validateIntegerInput('2', { label: 'Number of digits', min: 3, max: 8 }).error ?? '',
    /3 and 8/,
  );
  assert.match(
    validateIntegerInput('9', { label: 'Number of digits', min: 3, max: 8 }).error ?? '',
    /3 and 8/,
  );
  assert.equal(
    validateIntegerInput('4', { label: 'Number of digits', min: 3, max: 8 }).value,
    4,
  );
  assert.equal(
    validateIntegerInput('10', { label: 'Number of sections', min: 1, max: 100 }).value,
    10,
  );
  assert.ok(
    validateIntegerInput('101', { label: 'Number of sections', min: 1, max: 100 }).error,
  );
  assert.ok(
    validateIntegerInput('0', { label: 'Starting number', min: 1, max: 999999 }).error,
  );
});

test('decimal validator enforces precision, zero rules, and bounds', () => {
  assert.ok(validateDecimalInput('', { label: 'Price' }).error);
  assert.equal(validateDecimalInput('', { label: 'Discount', required: false, allowZero: true }).value, undefined);
  assert.equal(validateDecimalInput('', { label: 'Discount', required: false, allowZero: true }).error, undefined);
  assert.ok(validateDecimalInput('0', { label: 'Price' }).error);
  assert.equal(validateDecimalInput('0', { label: 'GST %', allowZero: true, max: 100 }).value, '0');
  assert.ok(validateDecimalInput('101', { label: 'GST %', allowZero: true, max: 100 }).error);
  assert.equal(validateDecimalInput('650.50', { label: 'Price per section' }).value, '650.50');
  assert.ok(validateDecimalInput('650.', { label: 'Price per section' }).error);
  assert.ok(validateDecimalInput('650.123', { label: 'Price per section' }).error);
});

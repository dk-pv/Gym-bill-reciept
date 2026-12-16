// Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { whatsAppNumber } from './whatsapp.ts';

test('Indian numbers in the ways front desks type them', () => {
  for (const n of ['9876543210', '98765 43210', '098765 43210', '+91 98765 43210', '+91 098765 43210', '+91-98765-43210', '+919876543210'])
    assert.deepEqual(whatsAppNumber(n), { digits: '919876543210' }, n);
});

test('other countries need their code', () => {
  assert.deepEqual(whatsAppNumber('+44 7700 900123'), { digits: '447700900123' });
  assert.deepEqual(whatsAppNumber('+1 (415) 555-0123'), { digits: '14155550123' });
});

test('bad numbers are refused, never turned into a wrong link', () => {
  for (const n of ['', '+91 ', '12345', '+91 12345 67890', '+91 98765 4321', 'abc', '+0 123456789', '+1234567890123456'])
    assert.ok('error' in whatsAppNumber(n), n);
});

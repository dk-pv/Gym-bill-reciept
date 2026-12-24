import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  COUNTRIES,
  DEFAULT_COUNTRY,
  compactInternationalPhone,
  filterCountries,
  formatDisplayPhone,
  formatInternationalPhone,
  getCountryByIso,
  parseInternationalPhone,
  validateInternationalPhone,
} from './countries.ts';

test('defaults to India (+91) and includes a complete country list', () => {
  assert.equal(DEFAULT_COUNTRY.iso, 'IN');
  assert.equal(DEFAULT_COUNTRY.dialCode, '+91');
  assert.ok(COUNTRIES.length >= 200, `Expected >= 200 countries, got ${COUNTRIES.length}`);
  assert.equal(getCountryByIso('AE').dialCode, '+971');
  assert.equal(getCountryByIso('US').dialCode, '+1');
  assert.equal(getCountryByIso('GB').dialCode, '+44');
});

test('searches countries by name, ISO code, alias, and dialing code', () => {
  assert.equal(filterCountries('UAE')[0].iso, 'AE');
  assert.equal(filterCountries('+971')[0].iso, 'AE');
  assert.equal(filterCountries('971')[0].iso, 'AE');
  assert.equal(filterCountries('Emirates')[0].iso, 'AE');
  assert.ok(filterCountries('USA').some((c) => c.iso === 'US'));
  assert.ok(filterCountries('+1').some((c) => c.iso === 'US'));
  assert.equal(filterCountries('India')[0].iso, 'IN');
  assert.equal(filterCountries('91')[0].iso, 'IN');
  assert.equal(filterCountries('zzzz-no-such-country').length, 0);
});

test('parses and formats international and legacy Indian phone numbers without duplicating codes', () => {
  const india = getCountryByIso('IN');
  const uae = getCountryByIso('AE');
  const usa = getCountryByIso('US');

  assert.equal(formatInternationalPhone(india, '9876543210'), '+91 9876543210');
  assert.equal(formatInternationalPhone(uae, '501234567'), '+971 501234567');
  assert.equal(formatInternationalPhone(usa, '4155551234'), '+1 4155551234');
  assert.equal(formatInternationalPhone(india, ''), '');

  // Legacy Indian formats map cleanly to +91
  assert.equal(formatDisplayPhone('9876543210'), '+91 9876543210');
  assert.equal(formatDisplayPhone('09876543210'), '+91 9876543210');
  assert.equal(formatDisplayPhone('+919876543210'), '+91 9876543210');
  assert.equal(formatDisplayPhone('(+91) 96457 84580'), '+91 9645784580');

  // International numbers NEVER get +91 prepended
  assert.deepEqual(parseInternationalPhone('+971 501234567').country.iso, 'AE');
  assert.equal(parseInternationalPhone('+971501234567').national, '501234567');
  assert.equal(formatDisplayPhone('00971501234567'), '+971 501234567');
  assert.deepEqual(parseInternationalPhone('+1 4155551234').country.iso, 'US');
  assert.equal(parseInternationalPhone('+14155551234').national, '4155551234');

  // Duplicate country codes are stripped cleanly
  assert.equal(formatDisplayPhone('+91 +91 9876543210'), '+91 9876543210');
  assert.equal(formatDisplayPhone('+91 919876543210'), '+91 9876543210');
  assert.equal(formatInternationalPhone(india, '919876543210'), '+91 9876543210');
});

test('validates Indian and international mobile numbers', () => {
  assert.equal(validateInternationalPhone(''), undefined);
  assert.equal(validateInternationalPhone('+91 9876543210'), undefined);
  assert.equal(validateInternationalPhone('9876543210'), undefined);
  assert.equal(validateInternationalPhone('+971 501234567'), undefined);
  assert.equal(validateInternationalPhone('+1 4155551234'), undefined);
  assert.equal(validateInternationalPhone('+44 7700900123'), undefined);

  assert.ok(validateInternationalPhone('+91 12345'));
  assert.ok(validateInternationalPhone('+91 5876543210'));
  assert.ok(validateInternationalPhone('+91 +91 9876543210'));
  assert.ok(validateInternationalPhone('+971 12'));
  assert.ok(validateInternationalPhone('+1234567890123456'));

  assert.equal(compactInternationalPhone('+91 7994336233'), '+917994336233');
  assert.equal(compactInternationalPhone('+91-7994336233'), '+917994336233');
  assert.equal(compactInternationalPhone('7994336233'), '+917994336233');
  assert.equal(compactInternationalPhone('+971 7994336233'), '+9717994336233');
});

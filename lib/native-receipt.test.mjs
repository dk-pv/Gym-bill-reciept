import assert from 'node:assert/strict';
import test from 'node:test';
import {
  blobToBase64,
  isNativeReceiptAvailable,
  printReceiptPdfNative,
  sanitizePdfFilename,
  saveReceiptPdfNative,
  shareReceiptPdfNative,
} from './native-receipt.ts';
import { STRONG_PASSWORD_PATTERN } from './password.ts';

test('sanitizePdfFilename removes path traversal and unsafe characters', () => {
  assert.equal(sanitizePdfFilename('BNB/26-27/00001.pdf'), 'BNB-26-27-00001.pdf');
  assert.equal(sanitizePdfFilename('../../etc/passwd'), '-..-etc-passwd.pdf');
  assert.equal(sanitizePdfFilename('...'), 'receipt.pdf');
  assert.equal(sanitizePdfFilename('   '), 'receipt.pdf');
  assert.equal(sanitizePdfFilename('receipt:01?foo'), 'receipt-01-foo.pdf');
  const longName = sanitizePdfFilename(`${'A'.repeat(120)}.pdf`);
  assert.equal(longName.length, 80);
  assert.ok(longName.endsWith('.pdf'));
});

test('blobToBase64 encodes valid PDF bytes and rejects oversized payloads', async () => {
  const bytes = new TextEncoder().encode('%PDF-1.4\nhello\n');
  const b64 = await blobToBase64(new Blob([bytes], { type: 'application/pdf' }));
  assert.equal(Buffer.from(b64, 'base64').toString('utf8'), '%PDF-1.4\nhello\n');

  await assert.rejects(() => blobToBase64(new Blob([])), /size limit/);
  await assert.rejects(
    () => blobToBase64(new Blob([new Uint8Array(10 * 1024 * 1024 + 1)])),
    /size limit/,
  );
});

test('native Android receipt plugin helpers safely fall back on web / older APKs', async () => {
  assert.equal(isNativeReceiptAvailable(), false);
  const sample = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
  assert.equal(await saveReceiptPdfNative(sample, 'BNB-26-27-00001.pdf'), null);
  assert.equal(await shareReceiptPdfNative(sample, 'BNB-26-27-00001.pdf', 'Receipt'), null);
  assert.equal(await printReceiptPdfNative(sample, 'BNB-26-27-00001.pdf'), false);
});

test('frontend shared STRONG_PASSWORD_PATTERN matches backend requirements', () => {
  assert.equal(STRONG_PASSWORD_PATTERN.test('StrongPass1'), true);
  assert.equal(STRONG_PASSWORD_PATTERN.test('12345678'), false);
  assert.equal(STRONG_PASSWORD_PATTERN.test('alllower1'), false);
  assert.equal(STRONG_PASSWORD_PATTERN.test('ALLUPPER1'), false);
  assert.equal(STRONG_PASSWORD_PATTERN.test('NoDigitsHere'), false);
  assert.equal(STRONG_PASSWORD_PATTERN.test('Short1'), false);
});

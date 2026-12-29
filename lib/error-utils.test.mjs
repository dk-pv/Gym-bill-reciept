import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ApiError,
  createSubmitLock,
  errorMessage,
  isAbortError,
  parseApiResponse,
  RequestAbortedError,
  resolveHttpErrorMessage,
} from './api/error-utils.ts';

test('resolveHttpErrorMessage maps status codes cleanly and hides internal details', () => {
  assert.equal(
    resolveHttpErrorMessage(400, { message: ['Member name is required.', 'Add at least one item.'] }),
    'Member name is required. Add at least one item.',
  );
  assert.equal(resolveHttpErrorMessage(401, {}), 'Session expired. Please sign in again.');
  assert.equal(resolveHttpErrorMessage(403, {}), 'You do not have permission to perform this action.');
  assert.equal(resolveHttpErrorMessage(404, {}), 'Requested record was not found.');
  assert.equal(
    resolveHttpErrorMessage(409, { message: 'This WhatsApp number is already registered with another member.' }),
    'This WhatsApp number is already registered with another member.',
  );
  assert.equal(
    resolveHttpErrorMessage(409, {}),
    'This change conflicts with existing data. Refresh and try again.',
  );
  assert.equal(
    resolveHttpErrorMessage(429, {}),
    'Too many requests. Please wait a moment and try again.',
  );
  assert.equal(
    resolveHttpErrorMessage(500, { message: 'SELECT * FROM gym_billing.admins' }),
    'Server error. Please try again.',
  );
  assert.equal(
    resolveHttpErrorMessage(503, { message: 'Cannot connect to the receipt database.' }),
    'Cannot connect to the receipt database.',
  );
  assert.equal(
    resolveHttpErrorMessage(503, { message: 'postgresql://user:secret@host/db' }),
    'Service temporarily unavailable. Please try again.',
  );
  assert.equal(
    resolveHttpErrorMessage(400, { message: 'prisma.receipt.create failed at foo.ts (line 10)' }),
    'Request failed (400). Please try again.',
  );
});

test('errorMessage preserves safe ApiError text and redacts raw runtime/internal errors', () => {
  assert.equal(errorMessage(new ApiError(400, 'Member name is required.')), 'Member name is required.');
  assert.equal(errorMessage(new Error('Failed to fetch')), 'Something went wrong. Try again.');
  assert.equal(errorMessage(new SyntaxError("Unexpected token '<' in JSON")), 'Something went wrong. Try again.');
  assert.equal(errorMessage(new Error('SELECT id FROM gym_billing.receipts')), 'Something went wrong. Try again.');
  assert.equal(errorMessage(new Error('Error at save (receipt-maker.tsx:850)')), 'Something went wrong. Try again.');
  assert.equal(errorMessage(null), 'Something went wrong. Try again.');
});

test('parseApiResponse handles 204, valid JSON, malformed JSON, HTML proxy fallbacks, and PDF blobs safely', async () => {
  assert.equal(await parseApiResponse(new Response(null, { status: 204 })), undefined);

  const okJson = new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
  assert.deepEqual(await parseApiResponse(okJson), { ok: true });

  const malformed = new Response('{not-json', {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  await assert.rejects(
    () => parseApiResponse(malformed),
    (err) => err instanceof ApiError && err.status === 502 && err.message.includes('Unexpected server response'),
  );

  const htmlProxy = new Response('<html>502 Bad Gateway</html>', {
    status: 200,
    headers: { 'content-type': 'text/html' },
  });
  await assert.rejects(
    () => parseApiResponse(htmlProxy),
    (err) => err instanceof ApiError && err.status === 502,
  );

  const pdfRes = new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
    status: 200,
    headers: { 'content-type': 'application/pdf' },
  });
  const blob = await parseApiResponse(pdfRes, true);
  assert.ok(blob instanceof Blob);
  assert.equal(blob.size, 4);

  const unexpectedJsonForPdf = new Response(JSON.stringify({ error: 'bad' }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  await assert.rejects(
    () => parseApiResponse(unexpectedJsonForPdf, true),
    (err) => err instanceof ApiError && err.status === 502,
  );
});

test('createSubmitLock blocks concurrent duplicate submission attempts and releases cleanly', () => {
  const lock = createSubmitLock();
  assert.equal(lock.tryAcquire(), true);
  assert.equal(lock.tryAcquire(), false);
  lock.release();
  assert.equal(lock.tryAcquire(), true);
  lock.release();
});

test('isAbortError and RequestAbortedError identify cancelled requests without surfacing error text', () => {
  const aborted = new RequestAbortedError();
  assert.equal(isAbortError(aborted), true);
  assert.equal(errorMessage(aborted), '');
  const domAbort = new DOMException('aborted', 'AbortError');
  assert.equal(isAbortError(domAbort), true);
  assert.equal(errorMessage(domAbort), '');
  assert.equal(isAbortError(new ApiError(0, 'Request timed out. Please try again.')), false);
  assert.equal(isAbortError(new Error('network down')), false);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  InFlightGetPool,
  isSameSiteApiUrl,
  ReceiptPdfCache,
  receiptPdfCacheKey,
  shouldAttemptRefresh,
  shouldDedupeRequest,
} from './api/request-cache.ts';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function awaitWithSignal(promise, signal, onCancel) {
  if (!signal) return promise;
  if (signal.aborted) {
    onCancel?.();
    return Promise.reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      onCancel?.();
      reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (v) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        resolve(v);
      },
      (e) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        reject(e);
      },
    );
  });
}

test('receiptPdfCacheKey distinguishes every mutable receipt version field', () => {
  const base = {
    id: 'r1',
    status: 'ISSUED',
    voidedAt: null,
    voidReason: null,
    reissuedFrom: null,
    reissuedAs: null,
  };
  const keys = new Set([
    receiptPdfCacheKey(base),
    receiptPdfCacheKey({ ...base, status: 'VOID' }),
    receiptPdfCacheKey({ ...base, status: 'VOID', voidedAt: '2026-12-29T10:00:00Z' }),
    receiptPdfCacheKey({ ...base, status: 'VOID', voidedAt: '2026-12-29T10:00:00Z', voidReason: 'Typo' }),
    receiptPdfCacheKey({ ...base, reissuedFrom: { id: 'orig-1' } }),
    receiptPdfCacheKey({ ...base, reissuedAs: { id: 'new-1' } }),
  ]);
  assert.equal(keys.size, 6);
});

test('ReceiptPdfCache reuses PDF across download/print/share, invalidates on edit/reissue/void/delete, and blocks stale in-flight writes', async () => {
  const cache = new ReceiptPdfCache(3);
  const issuedV1 = { id: 'r1', status: 'ISSUED', voidedAt: null, voidReason: null, reissuedFrom: null, reissuedAs: null };
  let fetches = 0;

  const pdfV1 = new Blob(['v1']);
  const first = await cache.get(issuedV1, async () => { fetches++; return pdfV1; });
  const second = await cache.get(issuedV1, async () => { fetches++; return new Blob(['should-not-run']); });
  const third = await cache.get(issuedV1, async () => { fetches++; return new Blob(['should-not-run']); });
  assert.equal(fetches, 1);
  assert.equal(first, pdfV1);
  assert.equal(second, pdfV1);
  assert.equal(third, pdfV1);

  // Void / reissue changes version and invalidates r1.
  cache.invalidateReceipt('r1');
  const voidedV1 = { ...issuedV1, status: 'VOID', voidedAt: '2026-12-29T10:00:00Z', voidReason: 'Reissued: fix', reissuedAs: { id: 'r2' } };
  const replacementR2 = { id: 'r2', status: 'ISSUED', voidedAt: null, voidReason: null, reissuedFrom: { id: 'r1' }, reissuedAs: null };
  const pdfVoided = new Blob(['voided']);
  const pdfR2 = new Blob(['r2-edited']);
  assert.equal(await cache.get(voidedV1, async () => { fetches++; return pdfVoided; }), pdfVoided);
  assert.equal(await cache.get(replacementR2, async () => { fetches++; return pdfR2; }), pdfR2);
  assert.equal(fetches, 3);

  // In-flight fetch started before invalidation must NEVER poison the cache after completion.
  const staleGate = deferred();
  const pendingBeforeDelete = cache.get(
    { id: 'r3', status: 'ISSUED' },
    () => { fetches++; return staleGate.promise; },
  );
  cache.clearAll(); // e.g., hard delete of r1 or logout/user switch
  staleGate.resolve(new Blob(['stale-user-A']));
  await pendingBeforeDelete;
  assert.equal(cache.size, 0);

  // Hard delete of original clears replacement PDF too (since replacement drops "Replaces ...").
  const freshR2 = new Blob(['r2-no-replaces']);
  const got = await cache.get({ ...replacementR2, reissuedFrom: null }, async () => { fetches++; return freshR2; });
  assert.equal(got, freshR2);
  assert.equal(fetches, 5);
});

test('ReceiptPdfCache enforces LRU eviction at max entries', async () => {
  const cache = new ReceiptPdfCache(3);
  let fetches = 0;
  const load = (tag) => async () => { fetches++; return new Blob([tag]); };

  await cache.get({ id: 'a', status: 'ISSUED' }, load('a'));
  await cache.get({ id: 'b', status: 'ISSUED' }, load('b'));
  await cache.get({ id: 'c', status: 'ISSUED' }, load('c'));
  // Promote 'a' so 'b' becomes least-recently used.
  await cache.get({ id: 'a', status: 'ISSUED' }, load('a-miss'));
  await cache.get({ id: 'd', status: 'ISSUED' }, load('d'));
  assert.equal(cache.size, 3);
  assert.equal(fetches, 4);

  // 'a' is still cached; 'b' was evicted and refetches.
  await cache.get({ id: 'a', status: 'ISSUED' }, load('a-miss'));
  assert.equal(fetches, 4);
  await cache.get({ id: 'b', status: 'ISSUED' }, load('b-refetch'));
  assert.equal(fetches, 5);
});

test('shouldDedupeRequest never deduplicates mutations or auth endpoints', () => {
  assert.equal(shouldDedupeRequest('GET', '/settings'), true);
  assert.equal(shouldDedupeRequest('GET', '/fonts'), true);
  assert.equal(shouldDedupeRequest('GET', '/auth/me'), false);
  assert.equal(shouldDedupeRequest('GET', '/receipts/1/pdf', { expectBlob: true }), false);
  assert.equal(shouldDedupeRequest('GET', '/settings', { headers: { 'x-test': '1' } }), false);
  assert.equal(shouldDedupeRequest('POST', '/receipts/quote'), false);
  assert.equal(shouldDedupeRequest('POST', '/receipts', { dedupe: true }), false);
  assert.equal(shouldDedupeRequest('PUT', '/settings', { dedupe: true }), false);
  assert.equal(shouldDedupeRequest('PATCH', '/members/1', { dedupe: true }), false);
  assert.equal(shouldDedupeRequest('DELETE', '/receipts/1', { dedupe: true }), false);
});

test('InFlightGetPool keeps shared request alive when one consumer unmounts, cancels when last aborts, and aborts all on logout', async () => {
  const pool = new InFlightGetPool();
  const abortFactory = () => Object.assign(new Error('aborted'), { name: 'AbortError' });

  // 1. Two consumers share one GET; aborting c1 rejects c1 only while c2 completes.
  const gate = deferred();
  let underlyingCalls = 0;
  let sharedSignal;
  const exec = (sig) => {
    underlyingCalls++;
    sharedSignal = sig;
    return gate.promise;
  };
  const c1 = new AbortController();
  const c2 = new AbortController();
  const p1 = pool.run('/settings', c1.signal, abortFactory, awaitWithSignal, exec);
  const p2 = pool.run('/settings', c2.signal, abortFactory, awaitWithSignal, exec);
  assert.equal(underlyingCalls, 1);

  c1.abort();
  await assert.rejects(() => p1, (e) => e.name === 'AbortError');
  assert.equal(sharedSignal.aborted, false);

  gate.resolve({ ok: true });
  assert.deepEqual(await p2, { ok: true });
  assert.equal(pool.activeCount, 0);

  // 2. Aborting the last consumer cancels the underlying shared request.
  const gate2 = deferred();
  let sig2;
  const c3 = new AbortController();
  const p3 = pool.run('/members', c3.signal, abortFactory, awaitWithSignal, (sig) => {
    sig2 = sig;
    return gate2.promise;
  });
  c3.abort();
  await assert.rejects(() => p3, (e) => e.name === 'AbortError');
  assert.equal(sig2.aborted, true);
  assert.equal(pool.activeCount, 0);

  // 3. abortAll() on logout cancels active requests immediately.
  const gate3 = deferred();
  let sig3;
  const p4 = pool.run('/plans', undefined, abortFactory, awaitWithSignal, (sig) => {
    sig3 = sig;
    return gate3.promise;
  });
  pool.abortAll();
  assert.equal(sig3.aborted, true);
  assert.equal(pool.activeCount, 0);
  gate3.reject(abortFactory());
  await assert.rejects(() => p4, (e) => e.name === 'AbortError');
});

test('shouldAttemptRefresh skips doomed refresh only when backend explicitly reports hasRefresh: false', () => {
  assert.equal(shouldAttemptRefresh({ hasRefresh: false }), false);
  assert.equal(shouldAttemptRefresh({ hasRefresh: true }), true);
  assert.equal(shouldAttemptRefresh({}), true);
  assert.equal(shouldAttemptRefresh(undefined), true);
});

test('isSameSiteApiUrl matches relative URLs and exact hostnames conservatively', () => {
  assert.equal(isSameSiteApiUrl('/api/v1', 'https://app.barnbox.com'), true);
  assert.equal(isSameSiteApiUrl('http://localhost:4000/api/v1', 'http://localhost:3000'), true);
  assert.equal(isSameSiteApiUrl('http://127.0.0.1:4000/api/v1', 'http://localhost:3000'), false);
  assert.equal(
    isSameSiteApiUrl('https://api.onrender.com/api/v1', 'https://app.vercel.app'),
    false,
  );
  assert.equal(isSameSiteApiUrl('//evil.example/api/v1', 'https://app.barnbox.com'), false);
  assert.equal(isSameSiteApiUrl('not-a-url', 'http://localhost:3000'), false);
});

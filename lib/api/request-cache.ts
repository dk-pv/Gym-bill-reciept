/**
 * Pure request-deduplication and receipt-PDF cache helpers.
 * Zero runtime imports so they are directly testable under `node --test`.
 */

export interface PdfCacheDescriptor {
  id: string;
  status: string;
  voidedAt?: string | null;
  voidReason?: string | null;
  reissuedFrom?: { id: string } | null;
  reissuedAs?: { id: string } | null;
}

export function receiptPdfCacheKey(r: PdfCacheDescriptor): string {
  return [
    r.id,
    r.status,
    r.voidedAt ?? '',
    r.voidReason ?? '',
    r.reissuedFrom?.id ?? '',
    r.reissuedAs?.id ?? '',
  ].join('|');
}

export function shouldDedupeRequest(
  method: string,
  path: string,
  opts?: { expectBlob?: boolean; headers?: Record<string, string>; dedupe?: boolean },
): boolean {
  const upper = method.toUpperCase();
  if (opts?.dedupe !== undefined) {
    // Never allow callers to accidentally deduplicate mutating requests.
    return upper === 'GET' ? opts.dedupe : false;
  }
  return (
    upper === 'GET' &&
    !opts?.expectBlob &&
    !opts?.headers &&
    !path.startsWith('/auth/')
  );
}

/**
 * Returns false only when `/auth/me` explicitly reports no refresh cookie was sent.
 * Defaults to true when absent for backward compatibility with older backends/proxies.
 */
export function shouldAttemptRefresh(body: Record<string, unknown> | undefined): boolean {
  return body?.hasRefresh !== false;
}

/**
 * Conservative same-site check (relative URL or exact hostname match).
 * Treats `localhost` vs `127.0.0.1` and different domains as cross-site so
 * cross-site cookie blocking is still checked before navigating after login.
 */
export function isSameSiteApiUrl(apiUrl: string, pageOrigin: string): boolean {
  if (apiUrl.startsWith('/') && !apiUrl.startsWith('//')) return true;
  if (!/^https?:\/\//i.test(apiUrl)) return false;
  try {
    return new URL(apiUrl).hostname === new URL(pageOrigin).hostname;
  } catch {
    return false;
  }
}

/**
 * Bounded LRU cache for receipt PDF blobs with epoch-based invalidation so an
 * in-flight fetch started before a void/reissue/delete/logout/user-switch can
 * NEVER repopulate the cache with stale or cross-user data.
 */
export class ReceiptPdfCache {
  private readonly blobs = new Map<string, Blob>();
  private readonly inFlight = new Map<string, { epoch: number; promise: Promise<Blob> }>();
  private readonly maxEntries: number;
  private epoch = 0;

  constructor(maxEntries = 3) {
    this.maxEntries = maxEntries;
  }

  get size(): number {
    return this.blobs.size;
  }

  get currentEpoch(): number {
    return this.epoch;
  }

  get(r: PdfCacheDescriptor, fetcher: () => Promise<Blob>): Promise<Blob> {
    const key = receiptPdfCacheKey(r);
    const hit = this.blobs.get(key);
    if (hit) {
      this.blobs.delete(key);
      this.blobs.set(key, hit);
      return Promise.resolve(hit);
    }
    const pending = this.inFlight.get(key);
    if (pending && pending.epoch === this.epoch) {
      return pending.promise;
    }

    const requestEpoch = this.epoch;
    const promise = fetcher()
      .then((blob) => {
        // Guard against stale writes if void/reissue/delete/logout happened mid-flight.
        if (this.epoch === requestEpoch) {
          this.blobs.delete(key);
          this.blobs.set(key, blob);
          while (this.blobs.size > this.maxEntries) {
            const oldest = this.blobs.keys().next().value;
            if (oldest === undefined) break;
            this.blobs.delete(oldest);
          }
        }
        return blob;
      })
      .finally(() => {
        const current = this.inFlight.get(key);
        if (current?.promise === promise) {
          this.inFlight.delete(key);
        }
      });

    this.inFlight.set(key, { epoch: requestEpoch, promise });
    return promise;
  }

  /** Invalidates cached PDFs for one receipt and prevents its in-flight fetches from caching. */
  invalidateReceipt(receiptId: string): void {
    const prefix = `${receiptId}|`;
    for (const key of [...this.blobs.keys()]) {
      if (key.startsWith(prefix)) this.blobs.delete(key);
    }
    for (const key of [...this.inFlight.keys()]) {
      if (key.startsWith(prefix)) this.inFlight.delete(key);
    }
    // Bump epoch so any in-flight PDF fetch for this or a related receipt cannot land after mutation.
    this.epoch++;
  }

  /** Clears all cached PDFs and invalidates in-flight writes (hard delete, logout, login, 401). */
  clearAll(): void {
    this.epoch++;
    this.blobs.clear();
    this.inFlight.clear();
  }
}

export interface InFlightGetEntry {
  controller: AbortController;
  promise: Promise<unknown>;
  consumers: number;
  epoch: number;
}

/**
 * Tracks shared in-flight GET calls with consumer reference counting:
 * unmounting one consumer never cancels another consumer's active request,
 * while aborting the last consumer cancels the underlying fetch cleanly.
 */
export class InFlightGetPool {
  private readonly entries = new Map<string, InFlightGetEntry>();
  private epoch = 0;

  get activeCount(): number {
    return this.entries.size;
  }

  async run<T>(
    key: string,
    signal: AbortSignal | undefined,
    abortErrorFactory: () => Error,
    awaitWithSignal: <V>(p: Promise<V>, s: AbortSignal | undefined, onCancel?: () => void) => Promise<V>,
    executor: (sharedSignal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    if (signal?.aborted) {
      throw abortErrorFactory();
    }

    let entry = this.entries.get(key);
    if (!entry || entry.epoch !== this.epoch) {
      const controller = new AbortController();
      const entryEpoch = this.epoch;
      const promise = executor(controller.signal).finally(() => {
        if (this.entries.get(key)?.controller === controller) {
          this.entries.delete(key);
        }
      });
      entry = { controller, promise, consumers: 0, epoch: entryEpoch };
      this.entries.set(key, entry);
    }

    const current = entry;
    current.consumers++;
    let released = false;
    const release = (aborted: boolean) => {
      if (released) return;
      released = true;
      current.consumers--;
      if (aborted && current.consumers <= 0 && this.entries.get(key) === current) {
        this.entries.delete(key);
        current.controller.abort();
      }
    };

    try {
      return await awaitWithSignal(current.promise as Promise<T>, signal, () =>
        release(true),
      );
    } finally {
      release(false);
    }
  }

  /** Aborts and discards all active shared GET requests (on logout, login, or session expiry). */
  abortAll(): void {
    this.epoch++;
    for (const entry of this.entries.values()) {
      entry.controller.abort();
    }
    this.entries.clear();
  }
}

export class ApiError extends Error {
  readonly status: number;
  /** Parsed error payload when JSON, e.g. the updated quote on a 409 conflict. */
  readonly body: Record<string, unknown>;

  constructor(
    status: number,
    message: string,
    body: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

/** Raised when a caller explicitly cancels an in-flight request via AbortSignal. */
export class RequestAbortedError extends Error {
  constructor() {
    super('Request cancelled.');
    this.name = 'AbortError';
  }
}

/** True for caller-initiated cancellations (distinct from network timeouts). */
export function isAbortError(e: unknown): boolean {
  if (e instanceof RequestAbortedError) return true;
  return (
    typeof e === 'object' &&
    e !== null &&
    'name' in e &&
    (e as { name?: unknown }).name === 'AbortError'
  );
}

const INTERNAL_ERROR_PATTERN =
  /(Unexpected token|JSON\.parse|SyntaxError|TypeError:|ReferenceError:|Failed to fetch|Load failed|NetworkError|SELECT\s+|INSERT\s+|UPDATE\s+|DELETE\s+|prisma|postgres|postgresql:\/\/|\sat\s+\S+\s*\()/i;

/**
 * Normalizes HTTP error responses into safe, user-facing text without exposing
 * stack traces, SQL snippets, connection strings, or unexpected internal payloads.
 */
export function resolveHttpErrorMessage(
  status: number,
  body: { message?: unknown } | null | undefined,
): string {
  const raw =
    typeof body?.message === 'string'
      ? body.message.trim()
      : Array.isArray(body?.message)
        ? body.message
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .map((item) => item.trim().replace(/\.+$/, ''))
            .join('. ')
            .replace(/([^.])$/, '$1.')
        : '';

  if (status === 429) {
    return raw && !INTERNAL_ERROR_PATTERN.test(raw)
      ? raw
      : 'Too many requests. Please wait a moment and try again.';
  }
  if (status === 503) {
    return raw && !INTERNAL_ERROR_PATTERN.test(raw)
      ? raw
      : 'Service temporarily unavailable. Please try again.';
  }
  if (status >= 500) {
    return 'Server error. Please try again.';
  }
  if (raw && !INTERNAL_ERROR_PATTERN.test(raw)) {
    return raw;
  }
  if (status === 401) return 'Session expired. Please sign in again.';
  if (status === 403) return 'You do not have permission to perform this action.';
  if (status === 404) return 'Requested record was not found.';
  if (status === 409) return 'This change conflicts with existing data. Refresh and try again.';
  return `Request failed (${status}). Please try again.`;
}

/** Converts any thrown value into a safe user-facing error message. */
export function errorMessage(e: unknown): string {
  if (isAbortError(e)) return '';
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) {
    const msg = e.message?.trim() ?? '';
    if (!msg || INTERNAL_ERROR_PATTERN.test(msg)) {
      return 'Something went wrong. Try again.';
    }
    return msg;
  }
  return 'Something went wrong. Try again.';
}

/**
 * Parses a successful API response safely without letting malformed JSON or
 * unexpected HTML proxy pages leak raw SyntaxErrors or return Blobs where JSON is expected.
 */
export async function parseApiResponse<T>(
  res: Response,
  expectBlob = false,
): Promise<T> {
  if (res.status === 204) return undefined as T;
  const contentType = res.headers.get('content-type')?.toLowerCase() ?? '';
  if (expectBlob) {
    if (contentType.includes('json')) {
      throw new ApiError(502, 'Unexpected server response. Please try again.');
    }
    return (await res.blob()) as T;
  }
  if (!contentType.includes('json')) {
    throw new ApiError(502, 'Unexpected server response. Please try again.');
  }
  try {
    return (await res.json()) as T;
  } catch {
    throw new ApiError(502, 'Unexpected server response. Please try again.');
  }
}

/**
 * Simple synchronous lock factory preventing rapid double-clicks / double-Enters
 * before React flushes `setBusy(true)`.
 */
export function createSubmitLock() {
  let locked = false;
  return {
    tryAcquire(): boolean {
      if (locked) return false;
      locked = true;
      return true;
    },
    release(): void {
      locked = false;
    },
  };
}

import type {
  CatalogueItem,
  DraftPdfInput,
  GymSettings,
  Quote,
  Receipt,
  ReceiptInput,
  ReceiptSummary,
  SheetsStatus,
} from './types';

/** The NestJS API. The browser talks only to it — never to the database. */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:4000/api/v1').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** The error response, e.g. the new quote of a 409 on save. */
    readonly body: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : 'Something went wrong. Try again.';

type Options = { method?: string; json?: unknown; file?: Blob; headers?: Record<string, string> };

/** Phase 1 has no login: requests carry no cookies or tokens. */
async function request<T>(path: string, { method = 'GET', json, file, headers }: Options = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        // Required by the API on every change, so other websites cannot post to it.
        ...(method !== 'GET' && { 'x-csrf-protection': '1' }),
        ...(json !== undefined && { 'content-type': 'application/json' }),
        ...(file && { 'content-type': file.type }),
        ...headers,
      },
      body: file ?? (json === undefined ? undefined : JSON.stringify(json)),
    });
  } catch {
    throw new ApiError(0, await unreachable());
  }

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string | string[] };
    const message = Array.isArray(body.message) ? body.message.join('. ') : body.message;
    throw new ApiError(res.status, message || `Request failed (${res.status})`, body);
  }
  if (res.status === 204) return undefined as T;
  return (res.headers.get('content-type')?.includes('json') ? res.json() : res.blob()) as Promise<T>;
}

/** Why a request got no answer: the server is not running, or it refuses this page's address (CORS). */
async function unreachable() {
  // A no-cors request needs no CORS permission, so it succeeds whenever the server answers.
  const running = await fetch(`${API_URL}/health`, { mode: 'no-cors', cache: 'no-store' }).then(
    () => true,
    () => false,
  );
  return running
    ? `Request blocked for this address (${location.origin}).`
    : 'Server unavailable. Please try again.';
}

const q = (params: object) => {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== '');
  return entries.length ? `?${new URLSearchParams(entries.map(([k, v]) => [k, String(v)]))}` : '';
};

/** Where the browser loads a logo from; the hash comes from settings or a receipt's issuer. */
export const logoUrl = (sha256: string) => `${API_URL}/logos/${sha256}`;

export const api = {
  /** 200 when the database is reachable and set up; a 503's body says which (`database`, `schema`). */
  health: () => request<{ status: 'ok' }>('/health'),
  /** The locked BAR N BOX header and footer, for the live preview. */
  getSettings: () => request<GymSettings>('/settings'),
  fonts: () => request<{ mixcaseInstalled: boolean }>('/fonts'),
  sheetsStatus: () => request<SheetsStatus>('/sheets/status'),
  retrySheets: () => request<{ requeued: number }>('/sheets/retry', { method: 'POST' }),

  listCatalogue: () => request<CatalogueItem[]>('/catalogue'),

  quote: (input: Pick<ReceiptInput, 'items' | 'discount' | 'amountReceived'>) =>
    request<Quote>('/receipts/quote', { method: 'POST', json: input }),
  /**
   * `quoteHash` is the confirmed quote's; a 409 means the totals changed (new quote in `body.quote`).
   * `idempotencyKey` must stay the same when retrying the same receipt.
   */
  createReceipt: (input: ReceiptInput, idempotencyKey: string) =>
    request<Receipt>('/receipts', { method: 'POST', json: input, headers: { 'Idempotency-Key': idempotencyKey } }),
  reissueReceipt: (id: string, input: ReceiptInput & { reason: string }, idempotencyKey: string) =>
    request<Receipt>(`/receipts/${id}/reissue`, {
      method: 'POST',
      json: input,
      headers: { 'Idempotency-Key': idempotencyKey },
    }),
  /** The latest receipts, newest first. */
  listReceipts: (pageSize: number) =>
    request<{ data: ReceiptSummary[]; total: number }>(`/receipts${q({ pageSize })}`),
  getReceipt: (id: string) => request<Receipt>(`/receipts/${id}`),
  /** The 80 mm receipt PDF, the only receipt format. */
  receiptPdf: (id: string) => request<Blob>(`/receipts/${id}/pdf${q({ format: 'thermal' })}`),
  /** Generates the 80 mm thermal PDF for an unsaved receipt without allocating an official number. */
  draftPdf: (input: DraftPdfInput) =>
    request<Blob>(`/receipts/preview-pdf${q({ format: 'thermal' })}`, { method: 'POST', json: input }),
};

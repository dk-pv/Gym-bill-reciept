import type {
  AdminReceiptsPage,
  AdminUser,
  AssetKind,
  CatalogueItem,
  CatalogueItemInput,
  DraftPdfInput,
  GymSettings,
  GymSettingsInput,
  Quote,
  Receipt,
  ReceiptInput,
  ReceiptStatus,
  ReceiptSummary,
  SheetSyncStatus,
  SheetsStatus,
  UploadedAsset,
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

type Options = {
  method?: string;
  json?: unknown;
  file?: Blob;
  headers?: Record<string, string>;
  retryAuth?: boolean;
};

let refreshPromise: Promise<boolean> | null = null;

async function tryRefreshSession(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'x-csrf-protection': '1' },
    })
      .then((r) => r.ok)
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

/** Sends HttpOnly session cookies alongside CSRF protection on state-changing routes. */
async function request<T>(
  path: string,
  { method = 'GET', json, file, headers, retryAuth = true }: Options = {},
): Promise<T> {
  const send = () =>
    fetch(`${API_URL}${path}`, {
      method,
      credentials: 'include',
      headers: {
        // Required by the API on every change, so other websites cannot post to it.
        ...(method !== 'GET' && { 'x-csrf-protection': '1' }),
        ...(json !== undefined && { 'content-type': 'application/json' }),
        ...(file && { 'content-type': file.type || 'application/octet-stream' }),
        ...headers,
      },
      body: file ?? (json === undefined ? undefined : JSON.stringify(json)),
    });

  let res: Response;
  try {
    res = await send();
    if (res.status === 401 && retryAuth && !path.startsWith('/auth/')) {
      const refreshed = await tryRefreshSession();
      if (refreshed) res = await send();
    }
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

/** Resolves an asset path (/assets/..., /logos/...) or external CDN URL. */
export const assetUrl = (pathOrUrl: string) =>
  /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : `${API_URL}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;

/** Where the browser loads a logo from; the hash comes from settings or a receipt's issuer. */
export const logoUrl = (sha256: string) => `${API_URL}/logos/${sha256}`;

export const api = {
  /** 200 when the database is reachable and set up; a 503's body says which (`database`, `schema`). */
  health: () => request<{ status: 'ok' }>('/health'),
  login: (identifier: string, password: string) =>
    request<AdminUser>('/auth/login', { method: 'POST', json: { identifier, password }, retryAuth: false }),
  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST', retryAuth: false }),
  me: async (): Promise<AdminUser | null> => {
    try {
      return await request<AdminUser>('/auth/me', { retryAuth: false });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        if (await tryRefreshSession()) {
          return request<AdminUser>('/auth/me', { retryAuth: false }).catch(() => null);
        }
        return null;
      }
      throw e;
    }
  },
  /** The BAR N BOX header, business details, and receipt design settings. */
  getSettings: () => request<GymSettings>('/settings'),
  updateSettings: (input: GymSettingsInput) => request<GymSettings>('/settings', { method: 'PUT', json: input }),
  uploadAsset: (kind: AssetKind, file: Blob) =>
    request<UploadedAsset>(`/admin/assets${q({ kind })}`, { method: 'POST', file }),
  removeAsset: (kind: AssetKind) => request<{ ok: boolean }>(`/admin/assets/${kind}`, { method: 'DELETE' }),
  fonts: () => request<{ mixcaseInstalled: boolean }>('/fonts'),
  sheetsStatus: () => request<SheetsStatus>('/sheets/status'),
  retrySheets: () => request<{ requeued: number }>('/sheets/retry', { method: 'POST' }),

  listCatalogue: () => request<CatalogueItem[]>('/catalogue'),
  listAdminCatalogue: (query?: string) =>
    request<CatalogueItem[]>(`/catalogue${q({ includeInactive: true, q: query })}`),
  createCatalogueItem: (input: CatalogueItemInput) =>
    request<CatalogueItem>('/catalogue', { method: 'POST', json: input }),
  updateCatalogueItem: (id: string, input: Partial<CatalogueItemInput>) =>
    request<CatalogueItem>(`/catalogue/${id}`, { method: 'PATCH', json: input }),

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
  listAdminReceipts: (params: {
    page?: number;
    pageSize?: number;
    q?: string;
    from?: string;
    to?: string;
    status?: ReceiptStatus;
    sheetStatus?: SheetSyncStatus;
  }) => request<AdminReceiptsPage>(`/admin/receipts${q(params)}`),
  voidReceipt: (id: string, reason: string) =>
    request<Receipt>(`/receipts/${id}/void`, { method: 'POST', json: { reason } }),
  getReceipt: (id: string) => request<Receipt>(`/receipts/${id}`),
  /** The 80 mm receipt PDF, the only receipt format. */
  receiptPdf: (id: string) => request<Blob>(`/receipts/${id}/pdf${q({ format: 'thermal' })}`),
  /** Generates the 80 mm thermal PDF for an unsaved receipt without allocating an official number. */
  draftPdf: (input: DraftPdfInput) =>
    request<Blob>(`/receipts/preview-pdf${q({ format: 'thermal' })}`, { method: 'POST', json: input }),
};

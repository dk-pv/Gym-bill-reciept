import type {
  AdminAccount,
  AdminDashboard,
  AdminReceiptsPage,
  AdminsListResponse,
  AdminUser,
  AssetKind,
  AuditLogPage,
  BillingMember,
  BillingMemberInput,
  CatalogueItem,
  CatalogueItemInput,
  CreateAdminInput,
  CreateStaffInput,
  GymSettings,
  GymSettingsInput,
  Member,
  MemberDetail,
  MemberIdConfigInput,
  MemberIdPreview,
  MemberInput,
  MembershipPlan,
  MembershipPlanInput,
  MembersPage,
  MemberStatus,
  PaperWidthMm,
  PaymentMethod,
  PtStaffOption,
  Quote,
  Receipt,
  ReceiptInput,
  ReceiptSummary,
  StaffDetail,
  StaffMember,
  StaffPage,
  UpdateAdminInput,
  UpdateStaffInput,
  UploadedAsset,
} from './types';

import {
  ApiError,
  errorMessage,
  isAbortError,
  parseApiResponse,
  RequestAbortedError,
  resolveHttpErrorMessage,
} from './error-utils';
import {
  InFlightGetPool,
  isSameSiteApiUrl,
  ReceiptPdfCache,
  shouldAttemptRefresh,
  shouldDedupeRequest,
} from './request-cache';

export { ApiError, errorMessage, isAbortError, RequestAbortedError };

/** The NestJS API. The browser talks only to it — never to the database. */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:4000/api/v1').replace(/\/$/, '');

const REQUEST_TIMEOUT_MS = 30_000;
const REFRESH_TIMEOUT_MS = 15_000;
const LOGOUT_TIMEOUT_MS = 10_000;
const HEALTH_PROBE_TIMEOUT_MS = 5_000;
const JUST_LOGGED_IN_WINDOW_MS = 15_000;

export type RequestOptions = {
  signal?: AbortSignal;
};

type Options = {
  method?: string;
  json?: unknown;
  file?: Blob;
  headers?: Record<string, string>;
  retryAuth?: boolean;
  expectBlob?: boolean;
  signal?: AbortSignal;
  dedupe?: boolean;
  timeoutMs?: number;
};

type RefreshResult =
  | { outcome: 'ok'; user: AdminUser | null }
  | { outcome: 'unauthorized' }
  | { outcome: 'unavailable' };
let refreshPromise: Promise<RefreshResult> | null = null;
let refreshFailedUntil = 0;
let meInFlightPromise: Promise<AdminUser | null> | null = null;
let pendingLogoutPromise: Promise<void> | null = null;
let justLoggedInUntil = 0;
let unauthorizedHandler: (() => void) | null = null;
let unreachablePromise: Promise<string> | null = null;
let fontsCache: { mixcaseInstalled: boolean; mixcaseWebfontEnabled: boolean } | null = null;
const inFlightGets = new InFlightGetPool();
const receiptPdfCache = new ReceiptPdfCache(3);

/** True when the API shares the page hostname (or is relative), avoiding cross-site cookie blocks. */
export function isSameSiteApi(): boolean {
  if (typeof window === 'undefined') return false;
  return isSameSiteApiUrl(API_URL, window.location.origin);
}

/** Marks a fresh same-site login so an immediate 401 surfaces a cookie-blocked hint. */
export function markJustLoggedIn() {
  justLoggedInUntil = Date.now() + JUST_LOGGED_IN_WINDOW_MS;
}

/** Consumes the just-logged-in flag, returning true if within the immediate post-login window. */
export function consumeJustLoggedIn(): boolean {
  const active = Date.now() < justLoggedInUntil;
  justLoggedInUntil = 0;
  return active;
}

/** Registers a callback fired when a protected request stays 401 after refresh fails. */
export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

/** Clears refresh failure cooldown after a fresh login or verified session. */
export function resetAuthRefreshState() {
  refreshFailedUntil = 0;
}

/** Clears immutable font metadata cache (useful when backend fonts change or in tests). */
export function resetFontsCache() {
  fontsCache = null;
}

/** Removes any cached PDF blob for a deleted/voided/reissued receipt. */
export function invalidateCachedReceiptPdf(receiptId: string) {
  receiptPdfCache.invalidateReceipt(receiptId);
}

/** Clears cached data and aborts active shared GET requests on login, sign-out, or session expiry. */
export function clearClientApiState() {
  // Never clear immutable fontsCache here; fonts are public static assets.
  meInFlightPromise = null;
  inFlightGets.abortAll();
  receiptPdfCache.clearAll();
  unreachablePromise = null;
}

function awaitWithSignal<T>(
  promise: Promise<T>,
  signal: AbortSignal | undefined,
  onCancel?: () => void,
): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    onCancel?.();
    return Promise.reject(new RequestAbortedError());
  }
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      onCancel?.();
      reject(new RequestAbortedError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<Response> {
  if (externalSignal?.aborted) {
    throw new RequestAbortedError();
  }
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onExternalAbort = () => {
    controller.abort();
  };
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (e) {
    if (externalSignal?.aborted && !timedOut) {
      throw new RequestAbortedError();
    }
    if (timedOut) {
      throw new ApiError(0, 'Request timed out. Please try again.');
    }
    throw e;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

async function tryRefreshSession(): Promise<RefreshResult> {
  if (refreshPromise) return refreshPromise;
  if (Date.now() < refreshFailedUntil) return { outcome: 'unauthorized' };
  refreshPromise = fetchWithTimeout(
    `${API_URL}/auth/refresh`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'x-csrf-protection': '1' },
    },
    REFRESH_TIMEOUT_MS,
  )
    .then(async (r): Promise<RefreshResult> => {
      if (r.ok) {
        refreshFailedUntil = 0;
        const body = (await r.json().catch(() => null)) as Partial<AdminUser> | null;
        const user =
          body && typeof body.id === 'string' && typeof body.role === 'string'
            ? (body as AdminUser)
            : null;
        return { outcome: 'ok', user };
      }
      if (r.status === 401 || r.status === 403) {
        // Avoid spamming /auth/refresh across a burst of concurrent 401 responses.
        refreshFailedUntil = Date.now() + 2_000;
        return { outcome: 'unauthorized' };
      }
      return { outcome: 'unavailable' };
    })
    .catch((): RefreshResult => ({ outcome: 'unavailable' }))
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

async function executeRequest<T>(
  path: string,
  {
    method = 'GET',
    json,
    file,
    headers,
    retryAuth = true,
    expectBlob = false,
    signal,
    timeoutMs = REQUEST_TIMEOUT_MS,
  }: Options,
): Promise<T> {
  const send = () =>
    fetchWithTimeout(
      `${API_URL}${path}`,
      {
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
      },
      timeoutMs,
      signal,
    );

  let res: Response;
  try {
    res = await send();
    if (res.status === 401 && retryAuth && !path.startsWith('/auth/')) {
      const refreshed = await awaitWithSignal(tryRefreshSession(), signal);
      if (refreshed.outcome === 'ok') {
        res = await send();
        if (res.status === 401) {
          unauthorizedHandler?.();
        }
      } else if (refreshed.outcome === 'unauthorized') {
        unauthorizedHandler?.();
      } else {
        throw new ApiError(503, 'Service temporarily unavailable. Please try again.');
      }
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (isAbortError(e) || signal?.aborted) {
      throw new RequestAbortedError();
    }
    throw new ApiError(0, await awaitWithSignal(unreachable(), signal));
  }

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    throw new ApiError(res.status, resolveHttpErrorMessage(res.status, body), body);
  }
  return parseApiResponse<T>(res, expectBlob);
}

/** Sends HttpOnly session cookies alongside CSRF protection on state-changing routes.
 *  Identical concurrent GET requests (excluding /auth/*) share one in-flight network call;
 *  mutations (POST/PUT/PATCH/DELETE) are never deduplicated here.
 */
async function request<T>(path: string, opts: Options = {}): Promise<T> {
  const method = (opts.method ?? 'GET').toUpperCase();
  if (!shouldDedupeRequest(method, path, opts)) {
    return executeRequest<T>(path, { ...opts, method });
  }
  return inFlightGets.run(
    path,
    opts.signal,
    () => new RequestAbortedError(),
    awaitWithSignal,
    (sharedSignal) =>
      executeRequest<T>(path, {
        ...opts,
        method,
        signal: sharedSignal,
      }),
  );
}

/** Why a request got no answer: offline, transient drop, server unreachable, or genuine CORS block. */
function unreachable(): Promise<string> {
  if (unreachablePromise) return unreachablePromise;
  unreachablePromise = (async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return 'No internet connection. Check your network and try again.';
    }
    const sameOrigin =
      API_URL.startsWith('/') ||
      (typeof window !== 'undefined' &&
        new URL(API_URL, window.location.origin).origin === window.location.origin);

    // If a CORS-mode /health request gets any HTTP response (even 401/503), CORS is working
    // and the original request failed due to a transient network drop or gateway timeout.
    const corsReachable = await fetchWithTimeout(
      `${API_URL}/health`,
      { mode: 'cors', cache: 'no-store' },
      HEALTH_PROBE_TIMEOUT_MS,
    ).then(
      () => true,
      () => false,
    );
    if (corsReachable) {
      return 'Connection interrupted. Please try again.';
    }
    if (sameOrigin) {
      return 'Billing server unreachable. Please try again.';
    }

    // Only blame CORS on cross-origin setups when no-cors succeeds while cors mode fails.
    const running = await fetchWithTimeout(
      `${API_URL}/health`,
      { mode: 'no-cors', cache: 'no-store' },
      HEALTH_PROBE_TIMEOUT_MS,
    ).then(
      () => true,
      () => false,
    );
    return running && typeof window !== 'undefined'
      ? `Request blocked by CORS for ${window.location.origin}. Check CORS_ORIGINS.`
      : 'Billing server unreachable. Make sure the backend is running.';
  })().finally(() => {
    unreachablePromise = null;
  });
  return unreachablePromise;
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
  health: (opts?: RequestOptions) => request<{ status: 'ok' }>('/health', opts),
  login: async (email: string, password: string) => {
    clearClientApiState();
    // Wait for any in-flight background logout (bounded by LOGOUT_TIMEOUT_MS) so its
    // clearCookie response headers cannot arrive after and wipe the new session cookies.
    if (pendingLogoutPromise) {
      await pendingLogoutPromise;
    }
    const user = await request<AdminUser>('/auth/login', {
      method: 'POST',
      json: { email, password },
      retryAuth: false,
    });
    resetAuthRefreshState();
    return user;
  },
  logout: () => {
    justLoggedInUntil = 0;
    // Synchronously clear client state before dispatching; never clear in .finally() so a
    // slow background logout cannot wipe a subsequent login's fresh session state.
    clearClientApiState();
    const task = request<{ ok: boolean }>('/auth/logout', {
      method: 'POST',
      retryAuth: false,
      timeoutMs: LOGOUT_TIMEOUT_MS,
    });
    const tracked = task
      .then(
        () => undefined,
        () => undefined,
      )
      .finally(() => {
        if (pendingLogoutPromise === tracked) {
          pendingLogoutPromise = null;
        }
      });
    pendingLogoutPromise = tracked;
    return task;
  },
  /** Checks whether the browser sends the current HttpOnly access cookie without refreshing. */
  verifySession: async (): Promise<AdminUser | null> => {
    try {
      return await request<AdminUser>('/auth/me', { retryAuth: false });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return null;
      throw e;
    }
  },
  me: async (): Promise<AdminUser | null> => {
    // Coalesce strictly concurrent in-flight /auth/me calls (e.g. React StrictMode double mount)
    // without ever caching resolved authentication state.
    if (meInFlightPromise) return meInFlightPromise;
    const task = (async (): Promise<AdminUser | null> => {
      try {
        const user = await request<AdminUser>('/auth/me', { retryAuth: false });
        resetAuthRefreshState();
        return user;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          if (!shouldAttemptRefresh(e.body)) {
            return null;
          }
          const refreshed = await tryRefreshSession();
          if (refreshed.outcome === 'ok') {
            // /auth/refresh already returns the DB-authoritative user object after rotating
            // the session; fall back to /auth/me only if a proxy or older backend omitted it.
            if (refreshed.user) return refreshed.user;
            return request<AdminUser>('/auth/me', { retryAuth: false }).catch((inner) => {
              if (inner instanceof ApiError && inner.status === 401) return null;
              throw inner;
            });
          }
          if (refreshed.outcome === 'unavailable') {
            throw new ApiError(503, 'Service temporarily unavailable. Please try again.');
          }
          return null;
        }
        throw e;
      }
    })().finally(() => {
      if (meInFlightPromise === task) {
        meInFlightPromise = null;
      }
    });
    meInFlightPromise = task;
    return task;
  },
  /** The BAR N BOX header, business details, and receipt design settings. */
  getSettings: (opts?: RequestOptions) => request<GymSettings>('/settings', opts),
  updateSettings: (input: GymSettingsInput) => request<GymSettings>('/settings', { method: 'PUT', json: input }),
  updatePaperWidth: (paperWidthMm: PaperWidthMm) =>
    request<GymSettings>('/settings/paper', { method: 'PUT', json: { paperWidthMm } }),
  updatePersonalTrainingSettings: (input: { ptEnabled: boolean; ptRatePerSession?: string }) =>
    request<{ ptEnabled: boolean; ptRatePerSession: string }>('/settings/personal-training', {
      method: 'PUT',
      json: input,
    }),
  updateMemberIdConfig: (input: MemberIdConfigInput) =>
    request<GymSettings>('/settings/member-id', { method: 'PUT', json: input }),
  previewMemberId: (
    params?: {
      prefix?: string;
      separator?: string;
      digits?: number;
      startNumber?: number;
      yearMode?: string;
    },
    opts?: RequestOptions,
  ) => request<MemberIdPreview>(`/settings/member-id/preview${q(params ?? {})}`, opts),
  uploadAsset: (kind: AssetKind, file: Blob) =>
    request<UploadedAsset>(`/admin/assets${q({ kind })}`, { method: 'POST', file }),
  removeAsset: (kind: AssetKind) => request<{ ok: boolean }>(`/admin/assets/${kind}`, { method: 'DELETE' }),
  /** Immutable font metadata; cached for the browser session (never caches failures). */
  fonts: async (
    opts?: RequestOptions,
  ): Promise<{ mixcaseInstalled: boolean; mixcaseWebfontEnabled: boolean }> => {
    if (fontsCache) return fontsCache;
    const data = await request<{
      mixcaseInstalled: boolean;
      mixcaseWebfontEnabled?: boolean;
    }>('/fonts', opts);
    fontsCache = {
      mixcaseInstalled: Boolean(data.mixcaseInstalled),
      // Default false when omitted so older backends never accidentally expose an unlicensed webfont.
      mixcaseWebfontEnabled: Boolean(data.mixcaseWebfontEnabled ?? false),
    };
    return fontsCache;
  },
  getAdminDashboard: (opts?: RequestOptions) => request<AdminDashboard>('/admin/dashboard', opts),

  listStaff: (params?: { q?: string; page?: number; pageSize?: number }, opts?: RequestOptions) =>
    request<StaffPage>(`/admin/staff${q(params ?? {})}`, opts),
  listBillingPtStaff: (opts?: RequestOptions) => request<PtStaffOption[]>('/billing/pt-staff', opts),
  getStaff: (id: string, opts?: RequestOptions) => request<StaffDetail>(`/admin/staff/${id}`, opts),
  createStaff: (input: CreateStaffInput) =>
    request<StaffMember>('/admin/staff', { method: 'POST', json: input }),
  updateStaff: (id: string, input: UpdateStaffInput) =>
    request<StaffMember>(`/admin/staff/${id}`, { method: 'PATCH', json: input }),
  activateStaff: (id: string) =>
    request<StaffMember>(`/admin/staff/${id}/activate`, { method: 'POST' }),
  deactivateStaff: (id: string) =>
    request<StaffMember>(`/admin/staff/${id}/deactivate`, { method: 'POST' }),
  resetStaffPassword: (id: string, password: string, confirmPassword: string) =>
    request<{ ok: boolean }>(`/admin/staff/${id}/reset-password`, {
      method: 'POST',
      json: { password, confirmPassword },
    }),

  listAdmins: (params?: { q?: string }, opts?: RequestOptions) =>
    request<AdminsListResponse>(`/admin/admins${q(params ?? {})}`, opts),
  createAdmin: (input: CreateAdminInput) =>
    request<AdminAccount>('/admin/admins', { method: 'POST', json: input }),
  updateAdmin: (id: string, input: UpdateAdminInput) =>
    request<AdminAccount>(`/admin/admins/${id}`, { method: 'PATCH', json: input }),
  activateAdmin: (id: string) =>
    request<AdminAccount>(`/admin/admins/${id}/activate`, { method: 'POST' }),
  deactivateAdmin: (id: string) =>
    request<AdminAccount>(`/admin/admins/${id}/deactivate`, { method: 'POST' }),
  resetAdminPassword: (id: string, password: string, confirmPassword: string) =>
    request<{ ok: boolean }>(`/admin/admins/${id}/reset-password`, {
      method: 'POST',
      json: { password, confirmPassword },
    }),

  listAuditLogs: (
    params?: { actorId?: string; action?: string; page?: number; pageSize?: number },
    opts?: RequestOptions,
  ) => request<AuditLogPage>(`/admin/audit${q(params ?? {})}`, opts),
  logReceiptAction: (receiptId: string, action: 'RECEIPT_DOWNLOADED' | 'RECEIPT_PRINTED') =>
    request<{ ok: boolean }>('/audit/receipt-action', {
      method: 'POST',
      json: { receiptId, action },
    }),

  listPlans: (opts?: RequestOptions) => request<MembershipPlan[]>('/plans', opts),
  listAdminPlans: (includeInactive = true, includeArchived = true, opts?: RequestOptions) =>
    request<MembershipPlan[]>(`/plans${q({ includeInactive, includeArchived })}`, opts),
  createPlan: (input: MembershipPlanInput) =>
    request<MembershipPlan>('/plans', { method: 'POST', json: input }),
  updatePlan: (id: string, input: Partial<MembershipPlanInput>) =>
    request<MembershipPlan>(`/plans/${id}`, { method: 'PATCH', json: input }),
  archivePlan: (id: string) =>
    request<MembershipPlan>(`/plans/${id}/archive`, { method: 'POST' }),
  restorePlan: (id: string) =>
    request<MembershipPlan>(`/plans/${id}/restore`, { method: 'POST' }),

  listMembers: (
    params: {
      page?: number;
      pageSize?: number;
      q?: string;
      status?: MemberStatus;
      membershipPlanId?: string;
      registeredFrom?: string;
      registeredTo?: string;
      expiryFrom?: string;
      expiryTo?: string;
      expiringSoon?: boolean;
    },
    opts?: RequestOptions,
  ) => request<MembersPage>(`/members${q(params)}`, opts),
  searchMembers: (query: string, opts?: RequestOptions) =>
    request<Member[]>(`/members/search${q({ q: query })}`, opts),
  searchBillingMembers: (query: string, opts?: RequestOptions) =>
    request<BillingMember[]>(`/billing/members${q({ q: query })}`, opts),
  createBillingMember: (input: BillingMemberInput) =>
    request<BillingMember>('/billing/members', { method: 'POST', json: input }),
  getMember: (id: string, opts?: RequestOptions) => request<MemberDetail>(`/members/${id}`, opts),
  createMember: (input: MemberInput) =>
    request<Member>('/members', { method: 'POST', json: input }),
  updateMember: (id: string, input: Partial<MemberInput>) =>
    request<Member>(`/members/${id}`, { method: 'PATCH', json: input }),
  renewMember: (
    id: string,
    input: { membershipPlanId?: string; membershipStartDate?: string; membershipExpiryDate?: string; notes?: string },
  ) => request<Member>(`/members/${id}/renew`, { method: 'POST', json: input }),
  archiveMember: (id: string) =>
    request<Member>(`/members/${id}/archive`, { method: 'POST' }),
  restoreMember: (id: string) =>
    request<Member>(`/members/${id}/restore`, { method: 'POST' }),

  listCatalogue: (productsOnly = false, opts?: RequestOptions) =>
    request<CatalogueItem[]>(`/catalogue${q({ productsOnly: productsOnly || undefined })}`, opts),
  listAdminCatalogue: (query?: string, productsOnly = false, opts?: RequestOptions) =>
    request<CatalogueItem[]>(
      `/catalogue${q({ includeInactive: true, productsOnly: productsOnly || undefined, q: query })}`,
      opts,
    ),
  createCatalogueItem: (input: CatalogueItemInput) =>
    request<CatalogueItem>('/catalogue', { method: 'POST', json: input }),
  updateCatalogueItem: (id: string, input: Partial<CatalogueItemInput>) =>
    request<CatalogueItem>(`/catalogue/${id}`, { method: 'PATCH', json: input }),

  quote: (
    input: Pick<ReceiptInput, 'items' | 'discount' | 'amountReceived'>,
    opts?: RequestOptions,
  ) => request<Quote>('/receipts/quote', { method: 'POST', json: input, signal: opts?.signal }),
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
    }).then((res) => {
      invalidateCachedReceiptPdf(id);
      invalidateCachedReceiptPdf(res.id);
      return res;
    }),
  /** The latest receipts, newest first. */
  listReceipts: (pageSize: number, opts?: RequestOptions) =>
    request<{ data: ReceiptSummary[]; total: number }>(`/receipts${q({ pageSize })}`, opts),
  listAdminReceipts: (
    params: {
      page?: number;
      pageSize?: number;
      q?: string;
      from?: string;
      to?: string;
      paymentMethod?: PaymentMethod;
      membershipPlanId?: string;
    },
    opts?: RequestOptions,
  ) => request<AdminReceiptsPage>(`/admin/receipts${q(params)}`, opts),
  voidReceipt: (id: string, reason: string) =>
    request<Receipt>(`/receipts/${id}/void`, { method: 'POST', json: { reason } }).then((res) => {
      invalidateCachedReceiptPdf(id);
      return res;
    }),
  deleteReceipt: (id: string, reason: string) =>
    request<{ deleted: true; id: string; receiptNumber: string }>(`/receipts/${id}`, {
      method: 'DELETE',
      json: { reason },
    }).then((res) => {
      // Clear all cached PDFs because deleting an original receipt clears reissuedFromId on its replacement.
      receiptPdfCache.clearAll();
      return res;
    }),
  getReceipt: (id: string, opts?: RequestOptions) => request<Receipt>(`/receipts/${id}`, opts),
  /** The thermal receipt PDF for an existing saved receipt. */
  receiptPdf: (id: string, opts?: RequestOptions) =>
    request<Blob>(`/receipts/${id}/pdf${q({ format: 'thermal' })}`, {
      expectBlob: true,
      signal: opts?.signal,
    }),
  /** Bounded epoch-guarded LRU cache keyed by receipt ID, status, voidedAt, voidReason, and reissue links. */
  receiptPdfCached: (
    r: Pick<Receipt, 'id' | 'status' | 'voidedAt' | 'voidReason' | 'reissuedFrom' | 'reissuedAs'>,
  ): Promise<Blob> =>
    receiptPdfCache.get(r, () =>
      request<Blob>(`/receipts/${r.id}/pdf${q({ format: 'thermal' })}`, {
        expectBlob: true,
      }),
    ),
};

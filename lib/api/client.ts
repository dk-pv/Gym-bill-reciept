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
  parseApiResponse,
  resolveHttpErrorMessage,
} from './error-utils';

export { ApiError, errorMessage };

/** The NestJS API. The browser talks only to it — never to the database. */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:4000/api/v1').replace(/\/$/, '');

const REQUEST_TIMEOUT_MS = 30_000;
const REFRESH_TIMEOUT_MS = 15_000;
const HEALTH_PROBE_TIMEOUT_MS = 5_000;

type Options = {
  method?: string;
  json?: unknown;
  file?: Blob;
  headers?: Record<string, string>;
  retryAuth?: boolean;
  expectBlob?: boolean;
};

type RefreshOutcome = 'ok' | 'unauthorized' | 'unavailable';
let refreshPromise: Promise<RefreshOutcome> | null = null;
let refreshFailedUntil = 0;
let unauthorizedHandler: (() => void) | null = null;

/** Registers a callback fired when a protected request stays 401 after refresh fails. */
export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

/** Clears refresh failure cooldown after a fresh login or verified session. */
export function resetAuthRefreshState() {
  refreshFailedUntil = 0;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function tryRefreshSession(): Promise<RefreshOutcome> {
  if (refreshPromise) return refreshPromise;
  if (Date.now() < refreshFailedUntil) return 'unauthorized';
  refreshPromise = fetchWithTimeout(
    `${API_URL}/auth/refresh`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'x-csrf-protection': '1' },
    },
    REFRESH_TIMEOUT_MS,
  )
    .then((r): RefreshOutcome => {
      if (r.ok) {
        refreshFailedUntil = 0;
        return 'ok';
      }
      if (r.status === 401 || r.status === 403) {
        // Avoid spamming /auth/refresh across a burst of concurrent 401 responses.
        refreshFailedUntil = Date.now() + 2_000;
        return 'unauthorized';
      }
      return 'unavailable';
    })
    .catch((): RefreshOutcome => 'unavailable')
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

/** Sends HttpOnly session cookies alongside CSRF protection on state-changing routes. */
async function request<T>(
  path: string,
  { method = 'GET', json, file, headers, retryAuth = true, expectBlob = false }: Options = {},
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
      REQUEST_TIMEOUT_MS,
    );

  let res: Response;
  try {
    res = await send();
    if (res.status === 401 && retryAuth && !path.startsWith('/auth/')) {
      const outcome = await tryRefreshSession();
      if (outcome === 'ok') {
        res = await send();
        if (res.status === 401) {
          unauthorizedHandler?.();
        }
      } else if (outcome === 'unauthorized') {
        unauthorizedHandler?.();
      } else {
        throw new ApiError(503, 'Service temporarily unavailable. Please try again.');
      }
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (e instanceof DOMException && e.name === 'AbortError') {
      throw new ApiError(0, 'Request timed out. Please try again.');
    }
    throw new ApiError(0, await unreachable());
  }

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    throw new ApiError(res.status, resolveHttpErrorMessage(res.status, body), body);
  }
  return parseApiResponse<T>(res, expectBlob);
}

/** Why a request got no answer: offline, transient drop, server unreachable, or genuine CORS block. */
async function unreachable() {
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
  login: async (email: string, password: string) => {
    const user = await request<AdminUser>('/auth/login', {
      method: 'POST',
      json: { email, password },
      retryAuth: false,
    });
    resetAuthRefreshState();
    return user;
  },
  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST', retryAuth: false }),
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
    try {
      const user = await request<AdminUser>('/auth/me', { retryAuth: false });
      resetAuthRefreshState();
      return user;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        const outcome = await tryRefreshSession();
        if (outcome === 'ok') {
          return request<AdminUser>('/auth/me', { retryAuth: false }).catch((inner) => {
            if (inner instanceof ApiError && inner.status === 401) return null;
            throw inner;
          });
        }
        if (outcome === 'unavailable') {
          throw new ApiError(503, 'Service temporarily unavailable. Please try again.');
        }
        return null;
      }
      throw e;
    }
  },
  /** The BAR N BOX header, business details, and receipt design settings. */
  getSettings: () => request<GymSettings>('/settings'),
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
  previewMemberId: (params?: {
    prefix?: string;
    separator?: string;
    digits?: number;
    startNumber?: number;
    yearMode?: string;
  }) => request<MemberIdPreview>(`/settings/member-id/preview${q(params ?? {})}`),
  uploadAsset: (kind: AssetKind, file: Blob) =>
    request<UploadedAsset>(`/admin/assets${q({ kind })}`, { method: 'POST', file }),
  removeAsset: (kind: AssetKind) => request<{ ok: boolean }>(`/admin/assets/${kind}`, { method: 'DELETE' }),
  fonts: () => request<{ mixcaseInstalled: boolean }>('/fonts'),
  getAdminDashboard: () => request<AdminDashboard>('/admin/dashboard'),

  listStaff: (params?: { q?: string; page?: number; pageSize?: number }) =>
    request<StaffPage>(`/admin/staff${q(params ?? {})}`),
  listBillingPtStaff: () => request<PtStaffOption[]>('/billing/pt-staff'),
  getStaff: (id: string) => request<StaffDetail>(`/admin/staff/${id}`),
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

  listAdmins: (params?: { q?: string }) =>
    request<AdminsListResponse>(`/admin/admins${q(params ?? {})}`),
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

  listAuditLogs: (params?: { actorId?: string; action?: string; page?: number; pageSize?: number }) =>
    request<AuditLogPage>(`/admin/audit${q(params ?? {})}`),
  logReceiptAction: (receiptId: string, action: 'RECEIPT_DOWNLOADED' | 'RECEIPT_PRINTED') =>
    request<{ ok: boolean }>('/audit/receipt-action', {
      method: 'POST',
      json: { receiptId, action },
    }),

  listPlans: () => request<MembershipPlan[]>('/plans'),
  listAdminPlans: (includeInactive = true, includeArchived = true) =>
    request<MembershipPlan[]>(`/plans${q({ includeInactive, includeArchived })}`),
  createPlan: (input: MembershipPlanInput) =>
    request<MembershipPlan>('/plans', { method: 'POST', json: input }),
  updatePlan: (id: string, input: Partial<MembershipPlanInput>) =>
    request<MembershipPlan>(`/plans/${id}`, { method: 'PATCH', json: input }),
  archivePlan: (id: string) =>
    request<MembershipPlan>(`/plans/${id}/archive`, { method: 'POST' }),
  restorePlan: (id: string) =>
    request<MembershipPlan>(`/plans/${id}/restore`, { method: 'POST' }),

  listMembers: (params: {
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
  }) => request<MembersPage>(`/members${q(params)}`),
  searchMembers: (query: string) =>
    request<Member[]>(`/members/search${q({ q: query })}`),
  searchBillingMembers: (query: string) =>
    request<BillingMember[]>(`/billing/members${q({ q: query })}`),
  createBillingMember: (input: BillingMemberInput) =>
    request<BillingMember>('/billing/members', { method: 'POST', json: input }),
  getMember: (id: string) => request<MemberDetail>(`/members/${id}`),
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

  listCatalogue: (productsOnly = false) =>
    request<CatalogueItem[]>(`/catalogue${q({ productsOnly: productsOnly || undefined })}`),
  listAdminCatalogue: (query?: string, productsOnly = false) =>
    request<CatalogueItem[]>(
      `/catalogue${q({ includeInactive: true, productsOnly: productsOnly || undefined, q: query })}`,
    ),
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
    paymentMethod?: PaymentMethod;
    membershipPlanId?: string;
  }) => request<AdminReceiptsPage>(`/admin/receipts${q(params)}`),
  voidReceipt: (id: string, reason: string) =>
    request<Receipt>(`/receipts/${id}/void`, { method: 'POST', json: { reason } }),
  deleteReceipt: (id: string, reason: string) =>
    request<{ deleted: true; id: string; receiptNumber: string }>(`/receipts/${id}`, {
      method: 'DELETE',
      json: { reason },
    }),
  getReceipt: (id: string) => request<Receipt>(`/receipts/${id}`),
  /** The thermal receipt PDF for an existing saved receipt. */
  receiptPdf: (id: string) =>
    request<Blob>(`/receipts/${id}/pdf${q({ format: 'thermal' })}`, { expectBlob: true }),
};

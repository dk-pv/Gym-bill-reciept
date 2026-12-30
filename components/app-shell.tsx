'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, Suspense, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, api } from '@/lib/api/client';
import { useAuth } from './auth-provider';
import { CapacitorBridge } from './capacitor-bridge';
import { Icon, type IconName } from './icon';
import {
  CatalogueSkeleton,
  DashboardSkeleton,
  DetailSkeleton,
  MembersTableSkeleton,
  PlanTableSkeleton,
  ReceiptMakerSkeleton,
  SettingsSkeleton,
  StaffListSkeleton,
} from './skeletons';

type Problem = 'server' | 'database' | 'migrations' | 'error';
type Health = { state: 'checking' | 'ok' } | { state: Problem; detail?: string; retryIn: number };

const DELAYS = [5, 10, 20, 40, 60];

const TEXT: Record<Problem, { chip: string; tone: string; title: string; body: string }> = {
  server: {
    chip: 'Server offline',
    tone: 'bg-red-100 text-red-800',
    title: 'Server unavailable',
    body: 'Server unavailable. Please try again.',
  },
  database: {
    chip: 'Database offline',
    tone: 'bg-red-100 text-red-800',
    title: 'Database unavailable',
    body: 'Database unavailable. Please try again.',
  },
  migrations: {
    chip: 'Setup required',
    tone: 'bg-amber-100 text-amber-900',
    title: 'Database setup required',
    body: 'Database tables are missing. Run migrations first.',
  },
  error: {
    chip: 'Server error',
    tone: 'bg-red-100 text-red-800',
    title: 'Server error',
    body: 'Server error. Please try again.',
  },
};

function classify(e: unknown): { state: Problem; detail?: string } {
  if (!(e instanceof ApiError)) return { state: 'error' };
  if (e.status === 0) return { state: 'server', detail: e.message };
  if (e.status === 503) {
    if (e.body.database === 'up') return { state: 'migrations' };
    const category = typeof e.body.category === 'string' ? e.body.category : undefined;
    const msg = typeof e.body.message === 'string' ? e.body.message : undefined;
    return { state: 'database', detail: msg ?? category };
  }
  return { state: 'error' };
}

function useHealth(enabled = true) {
  const [health, setHealth] = useState<Health>({ state: 'checking' });
  const [check, setCheck] = useState({ n: 0, step: 0 });
  const [everFailed, setEverFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    api.health({ signal: controller.signal }).then(
      () => {
        if (!live) return;
        setEverFailed(false);
        setHealth({ state: 'ok' });
      },
      (e: unknown) => {
        if (!live || controller.signal.aborted) return;
        const retryIn = DELAYS[Math.min(check.step, DELAYS.length - 1)];
        setEverFailed(true);
        setHealth({ ...classify(e), retryIn });
        timer = setTimeout(() => setCheck((c) => ({ n: c.n + 1, step: c.step + 1 })), retryIn * 1000);
      },
    );
    return () => {
      live = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [check, enabled]);

  const retry = useCallback(() => {
    setHealth({ state: 'checking' });
    setCheck((c) => ({ n: c.n + 1, step: 0 }));
  }, []);
  return useMemo(() => ({ health, everFailed, retry }), [health, everFailed, retry]);
}

const HealthContext = createContext<ReturnType<typeof useHealth> | null>(null);

interface NavItem {
  href: string;
  label: string;
  icon: IconName;
}

const ADMIN_NAV_ITEMS: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { href: '/members', label: 'Members', icon: 'member' },
  { href: '/plans', label: 'Membership Plans', icon: 'plans' },
  { href: '/products', label: 'Products', icon: 'products' },
  { href: '/admin/staff', label: 'Staff', icon: 'staff' },
  { href: '/admin/audit', label: 'Activity', icon: 'activity' },
  { href: '/admin/settings', label: 'Settings', icon: 'settings' },
];

const ADMIN_ONLY_PREFIXES = ['/dashboard', '/admin', '/members', '/plans', '/products'];

function isAdminOnlyRoute(pathname: string): boolean {
  return ADMIN_ONLY_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Shared authenticated layout shell.
 * IMPORTANT for Next.js 16.5 Instant Navigation validation:
 * - Always renders `{children}` in the layout tree (never returns early omitting `{children}`).
 * - Pushes `usePathname()` down into `<Suspense>` leaves so the branded header stays in the static shell.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    user,
    isAdmin,
    loading: authLoading,
    signingOut,
    authError,
    refreshAuth,
    signOut,
  } = useAuth();
  // Wait until auth resolves before probing /health so initial load never opens a
  // second concurrent Neon TLS socket against /auth/me or /auth/refresh, skips /health
  // during unauthenticated redirects, and stops retry timers cleanly on logout.
  const value = useHealth(!authError && !authLoading && !!user);
  const { health } = value;
  const text = 'retryIn' in health ? TEXT[health.state] : undefined;
  const router = useRouter();
  const redirectedToLoginRef = useRef(false);

  // Mandatory login gate: redirect unauthenticated visitors to /login once (never on temporary 503/offline outages).
  useEffect(() => {
    if (user) {
      redirectedToLoginRef.current = false;
      return;
    }
    if (authLoading || authError || signingOut || redirectedToLoginRef.current) return;
    if (typeof window !== 'undefined' && window.location.pathname === '/login') return;
    redirectedToLoginRef.current = true;
    router.replace('/login');
  }, [authLoading, authError, signingOut, user, router]);

  const homeHref = isAdmin ? '/dashboard' : '/';
  const displayName = user ? user.fullName?.trim() || user.email || 'User' : '';

  return (
    <HealthContext value={value}>
      <Suspense fallback={null}>
        <CapacitorBridge />
      </Suspense>
      <div className="flex min-h-dvh w-full flex-col bg-[#F1F0E9]">
        <header className="sticky top-0 z-30 border-b border-[#DDD6C5] bg-[#E2DCC7] pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] print:hidden">
          <div className="mx-auto flex min-h-14 w-full max-w-[1440px] items-center justify-between gap-2 px-3 py-2 sm:gap-3 sm:px-6 lg:px-8">
            <Link
              href={homeHref}
              className="flex min-w-0 items-center gap-2 text-[#302B27] transition-opacity hover:opacity-90 sm:gap-2.5"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#51463F] text-xs font-bold tracking-wider text-[#F1F0E9]">
                BNB
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-sm font-bold tracking-wider text-[#302B27] sm:text-base">
                  BAR N BOX
                </span>
                <span className="block truncate text-[10px] font-medium text-[#51463F] max-[359px]:hidden sm:text-[11px]">
                  Gym Billing
                </span>
              </span>
            </Link>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {health.state !== 'ok' &&
                !authLoading &&
                (text ? (
                  <span className={`chip max-w-[5.75rem] truncate px-2 py-0.5 text-[10px] sm:max-w-none sm:px-2.5 sm:text-xs ${text.tone}`}>
                    {text.chip}
                  </span>
                ) : (
                  <span className="chip hidden bg-white/80 text-[#51463F] sm:inline-flex">
                    Connecting…
                  </span>
                ))}

              {!authLoading && user && (
                isAdmin ? (
                  <Suspense fallback={null}>
                    <AdminAccountMenu
                      displayName={displayName}
                      email={user.email ?? ''}
                      role={user.role}
                      onSignOut={() => void signOut()}
                    />
                  </Suspense>
                ) : (
                  <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                    <span className="max-w-[4.5rem] truncate text-xs font-semibold text-[#302B27] sm:max-w-44 sm:text-sm">
                      {displayName}
                    </span>
                    <button
                      type="button"
                      className="btn min-h-9 border-[#C9BD96] bg-white px-2 py-1.5 text-xs font-medium text-[#302B27] hover:bg-[#F7F5EE] sm:px-3 sm:text-sm"
                      aria-label="Logout"
                      onClick={() => void signOut()}
                    >
                      <Icon name="logout" className="size-3.5 text-[#51463F]" />
                      <span className="max-[380px]:hidden">Logout</span>
                    </button>
                  </div>
                )
              )}
            </div>
          </div>

          {!authLoading && isAdmin && (
            <Suspense fallback={null}>
              <AdminNavBar />
            </Suspense>
          )}
        </header>

        <main className="w-full flex-1 pt-3 pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] sm:pt-6 sm:pr-[max(1.5rem,env(safe-area-inset-right))] sm:pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] lg:pr-[max(2rem,env(safe-area-inset-right))] lg:pl-[max(2rem,env(safe-area-inset-left))]">
          <div className="mx-auto w-full max-w-[1440px]">
          <Suspense fallback={null}>
            <StaffRouteGuard isAdmin={!authLoading && isAdmin} />
          </Suspense>

          {(authLoading || !user) && (
            authLoading ? (
              <Suspense
                fallback={
                  <div className="flex min-h-[50dvh] flex-1 items-center justify-center px-4">
                    <div className="flex items-center gap-2.5 text-sm font-medium text-[#51463F]">
                      <Icon name="spinner" className="size-4 animate-spin text-[#B6A369]" />
                      <span>Checking session…</span>
                    </div>
                  </div>
                }
              >
                <AuthCheckingFallback />
              </Suspense>
            ) : authError ? (
              <div className="card mx-auto my-8 max-w-md space-y-3 p-5 text-center" role="alert">
                <h1 className="text-lg font-semibold text-[#302B27]">
                  {authError.status === 503 ? 'Service temporarily unavailable' : 'Unable to connect'}
                </h1>
                <p className="text-sm text-[#51463F]">{authError.message}</p>
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    className="btn-primary min-h-10"
                    onClick={() => void refreshAuth()}
                  >
                    Retry
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex min-h-[50dvh] flex-1 items-center justify-center px-4">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#51463F]">
                  <Icon name="spinner" className="size-4 animate-spin text-[#B6A369]" />
                  <span>{signingOut ? 'Signing out…' : 'Redirecting to login…'}</span>
                </div>
              </div>
            )
          )}

          {/* Always keep {children} mounted in the layout render tree so Next.js 16.5 can validate every segment. */}
          <Suspense fallback={null}>
            <RouteChildrenVisibility authReady={!authLoading && !!user} isAdmin={isAdmin}>
              {children}
            </RouteChildrenVisibility>
          </Suspense>
          </div>
        </main>
      </div>
    </HealthContext>
  );
}

function AuthCheckingFallback() {
  const pathname = usePathname();
  if (pathname === '/') return <ReceiptMakerSkeleton />;
  if (pathname === '/dashboard') return <DashboardSkeleton />;
  if (pathname === '/members') return <MembersTableSkeleton />;
  if (pathname.startsWith('/members/')) return <DetailSkeleton />;
  if (pathname === '/plans') return <PlanTableSkeleton />;
  if (pathname === '/products') return <CatalogueSkeleton />;
  if (pathname === '/admin/settings') return <SettingsSkeleton />;
  if (pathname === '/admin/staff') return <StaffListSkeleton />;
  if (pathname.startsWith('/admin/staff/')) return <DetailSkeleton />;
  return (
    <div className="flex min-h-[50dvh] flex-1 items-center justify-center px-4">
      <div className="flex items-center gap-2.5 text-sm font-medium text-[#51463F]">
        <Icon name="spinner" className="size-4 animate-spin text-[#B6A369]" />
        <span>Checking session…</span>
      </div>
    </div>
  );
}

function StaffRouteGuard({ isAdmin }: { isAdmin: boolean }) {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  if (loading || !user || isAdmin || !isAdminOnlyRoute(pathname)) return null;
  return (
    <div className="card mx-auto max-w-md space-y-3 py-8 text-center">
      <h1 className="text-lg font-semibold text-[#302B27]">Access denied</h1>
      <p className="text-sm text-[#6E654E]">
        Admin permission is required for this section.
      </p>
      <div className="flex justify-center">
        <Link href="/" className="btn-primary">
          Go to Receipt Maker
        </Link>
      </div>
    </div>
  );
}

function RouteChildrenVisibility({
  authReady,
  isAdmin,
  children,
}: {
  authReady: boolean;
  isAdmin: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const blocked = authReady && !isAdmin && isAdminOnlyRoute(pathname);
  const hidden = !authReady || blocked;
  return (
    <div className={hidden ? 'hidden' : 'contents'} aria-hidden={hidden || undefined}>
      {children}
    </div>
  );
}

function AdminAccountMenu({
  displayName,
  email,
  role,
  onSignOut,
}: {
  displayName: string;
  email: string;
  role: string;
  onSignOut: () => void;
}) {
  const pathname = usePathname();
  const [menuOpenForPath, setMenuOpenForPath] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuOpen = menuOpenForPath === pathname;
  const closeMenu = () => setMenuOpenForPath(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpenForPath(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpenForPath(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div ref={menuRef} className="relative flex items-center gap-2">
      <button
        type="button"
        className="btn min-h-9 border-[#C9BD96] bg-white px-2 py-1.5 text-xs font-semibold text-[#302B27] sm:px-3 sm:text-sm"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-controls="account-menu"
        onClick={() => setMenuOpenForPath((p) => (p === pathname ? null : pathname))}
      >
        <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#51463F] text-[10px] font-bold uppercase text-[#F1F0E9]">
          {displayName.slice(0, 1)}
        </span>
        <span className="max-w-24 truncate sm:max-w-36">{displayName}</span>
        <Icon
          name="chevron"
          className={`size-3.5 text-[#6E654E] transition-transform ${menuOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {menuOpen && (
        <div
          id="account-menu"
          role="menu"
          aria-label="Admin menu"
          className="absolute top-full right-0 z-40 mt-1.5 flex max-h-[calc(100dvh-4.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-60 max-w-[calc(100vw-1.5rem-env(safe-area-inset-left)-env(safe-area-inset-right))] flex-col overflow-hidden rounded-xl border border-[#DDD6C5] bg-white shadow-lg"
        >
          <div className="shrink-0 border-b border-[#EEE9DC] bg-[#F1F0E9]/70 px-3.5 py-2.5 text-xs">
            <p className="truncate font-semibold text-[#302B27]">{displayName}</p>
            <p className="truncate text-[11px] text-[#6E654E]">
              {email ? `${email} · ` : ''}
              <span className="uppercase">{role}</span>
            </p>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1">
            <Link
              href="/"
              role="menuitem"
              onClick={closeMenu}
              className={`flex items-center gap-2.5 px-3.5 py-2 text-sm transition-colors ${
                isActive('/')
                  ? 'bg-[#E2DCC7]/70 font-semibold text-[#302B27]'
                  : 'text-[#51463F] hover:bg-[#F7F5EE]'
              }`}
            >
              <Icon name="receipt" className="size-4 text-[#887E63]" />
              Create Receipt
            </Link>
            {ADMIN_NAV_ITEMS.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  role="menuitem"
                  onClick={closeMenu}
                  className={`flex items-center gap-2.5 px-3.5 py-2 text-sm transition-colors ${
                    active
                      ? 'bg-[#E2DCC7]/70 font-semibold text-[#302B27]'
                      : 'text-[#51463F] hover:bg-[#F7F5EE]'
                  }`}
                >
                  <Icon name={item.icon} className="size-4 text-[#887E63]" />
                  {item.label}
                </Link>
              );
            })}
          </div>

          <div className="shrink-0 border-t border-[#EEE9DC] p-1.5">
            <button
              type="button"
              role="menuitem"
              className="flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50"
              onClick={() => {
                closeMenu();
                onSignOut();
              }}
            >
              <Icon name="logout" className="size-4" />
              Logout
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function AdminNavBar() {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav
      aria-label="Admin navigation"
      className="hidden border-t border-[#C9BD96]/70 bg-[#F7F5EE] px-3 py-1.5 md:block sm:px-6 lg:px-8"
    >
      <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {ADMIN_NAV_ITEMS.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors lg:text-sm ${
                  active
                    ? 'bg-[#51463F] font-semibold text-white shadow-xs'
                    : 'text-[#51463F] hover:bg-[#E2DCC7]/70 hover:text-[#302B27]'
                }`}
              >
                <Icon name={item.icon} className="size-3.5 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>

        <Link
          href="/"
          className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors lg:text-sm ${
            isActive('/')
              ? 'bg-[#B6A369] font-semibold text-[#302B27] shadow-xs'
              : 'border border-[#DDD6C5] bg-white text-[#51463F] hover:bg-[#E2DCC7]/60'
          }`}
        >
          <Icon name="receipt" className="size-3.5 shrink-0" />
          <span>Create Receipt</span>
        </Link>
      </div>
    </nav>
  );
}

/**
 * Allows authenticated page content (and its skeleton) to render and begin fetching in parallel
 * during the initial health check rather than waiting serially behind a blank screen.
 * Immediately blocks billing UI whenever the backend reports offline or missing migrations,
 * and stays blocked during Retry until health succeeds.
 */
export function WhenReady({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const { health, everFailed, retry } = use(HealthContext)!;
  if (authLoading || !user) return null;
  if (health.state === 'ok' || (health.state === 'checking' && !everFailed)) {
    return children;
  }
  const problem = 'retryIn' in health ? health : undefined;
  const text = problem && TEXT[problem.state];
  return (
    <div className="card mx-auto max-w-xl space-y-3 p-4" role="status" aria-live="polite">
      <h1 className="font-semibold text-[#302B27]">{text?.title ?? 'Connecting…'}</h1>
      {text && <p className="text-sm text-[#51463F]">{problem.detail ?? text.body}</p>}
      {problem && <p className="text-xs text-[#6E654E]">Retrying in {problem.retryIn} s.</p>}
      <button type="button" className="btn" disabled={health.state === 'checking'} onClick={retry}>
        {health.state === 'checking' ? 'Checking…' : 'Retry'}
      </button>
    </div>
  );
}

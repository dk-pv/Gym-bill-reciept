'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, Suspense, use, useEffect, useRef, useState } from 'react';
import { ApiError, api } from '@/lib/api/client';
import { AuthProvider, useAuth } from './auth-provider';
import { CapacitorBridge } from './capacitor-bridge';
import { ConfirmProvider } from './confirm-provider';
import { Icon, type IconName } from './icon';
import { ToastProvider } from './toast-provider';

type Problem = 'server' | 'database' | 'migrations' | 'error';
type Health = { state: 'checking' | 'ok' } | { state: Problem; detail?: string; retryIn: number };

/** Seconds between automatic checks while the server is not ready: backs off, then once a minute. */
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

function useHealth() {
  const [health, setHealth] = useState<Health>({ state: 'checking' });
  const [check, setCheck] = useState({ n: 0, step: 0 });

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    api.health().then(
      () => live && setHealth({ state: 'ok' }),
      (e: unknown) => {
        if (!live) return;
        const retryIn = DELAYS[Math.min(check.step, DELAYS.length - 1)];
        setHealth({ ...classify(e), retryIn });
        timer = setTimeout(() => setCheck((c) => ({ n: c.n + 1, step: c.step + 1 })), retryIn * 1000);
      },
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [check]);

  const retry = () => {
    setHealth({ state: 'checking' });
    setCheck((c) => ({ n: c.n + 1, step: 0 }));
  };
  return { health, retry };
}

const HealthContext = createContext<ReturnType<typeof useHealth> | null>(null);

interface AdminNavItem {
  href: string;
  label: string;
  icon: IconName;
}

const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { href: '/admin/receipts', label: 'Receipts', icon: 'history' },
  { href: '/members', label: 'Members', icon: 'member' },
  { href: '/plans', label: 'Membership Plans', icon: 'plans' },
  { href: '/products', label: 'Products', icon: 'products' },
  { href: '/admin/settings', label: 'Settings', icon: 'settings' },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <AuthProvider>
          <Suspense fallback={<div className="flex min-h-dvh flex-1 flex-col bg-[#F1F0E9]" />}>
            <ShellInner>{children}</ShellInner>
          </Suspense>
        </AuthProvider>
      </ConfirmProvider>
    </ToastProvider>
  );
}

function ShellInner({ children }: { children: React.ReactNode }) {
  const value = useHealth();
  const { health } = value;
  const text = 'retryIn' in health ? TEXT[health.state] : undefined;
  const { admin, loading: authLoading, openLogin, signOut } = useAuth();
  const pathname = usePathname();
  const [menuOpenForPath, setMenuOpenForPath] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const menuOpen = !!admin && menuOpenForPath === pathname;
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
    <HealthContext value={value}>
      <CapacitorBridge />
      <div className="flex min-h-dvh w-full flex-col bg-[#F1F0E9]">
        <header className="sticky top-0 z-30 border-b border-[#DDD6C5] bg-[#E2DCC7] print:hidden">
          <div className="flex min-h-14 w-full items-center justify-between gap-3 px-3 py-2 sm:px-6 lg:px-8">
            <Link
              href="/"
              className="flex min-w-0 items-center gap-2.5 text-[#302B27] transition-opacity hover:opacity-90"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#51463F] text-xs font-bold tracking-wider text-[#F1F0E9]">
                BNB
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-sm font-bold tracking-wider text-[#302B27] sm:text-base">
                  BAR N BOX
                </span>
                <span className="block truncate text-[11px] font-medium text-[#51463F]">
                  Gym Billing
                </span>
              </span>
            </Link>

            <div className="flex shrink-0 items-center gap-2">
              {health.state !== 'ok' &&
                (text ? (
                  <span className={`chip ${text.tone}`}>{text.chip}</span>
                ) : (
                  <span className="chip bg-white/80 text-[#51463F]">Connecting…</span>
                ))}

              {!authLoading &&
                (admin ? (
                  <div ref={menuRef} className="relative flex items-center gap-2">
                    <button
                      type="button"
                      className="btn min-h-9 border-[#C9BD96] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#302B27] sm:px-3 sm:text-sm"
                      aria-haspopup="menu"
                      aria-expanded={menuOpen}
                      aria-controls="admin-account-menu"
                      onClick={() =>
                        setMenuOpenForPath((p) => (p === pathname ? null : pathname))
                      }
                    >
                      <span className="grid size-5 place-items-center rounded-full bg-[#51463F] text-[10px] font-bold uppercase text-[#F1F0E9]">
                        {admin.username.slice(0, 1)}
                      </span>
                      <span className="max-w-28 truncate">{admin.username}</span>
                      <Icon
                        name="chevron"
                        className={`size-3.5 text-[#6E654E] transition-transform ${
                          menuOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {menuOpen && (
                      <div
                        id="admin-account-menu"
                        role="menu"
                        aria-label="Admin menu"
                        className="absolute top-full right-0 z-40 mt-1.5 w-60 overflow-hidden rounded-xl border border-[#DDD6C5] bg-white shadow-lg"
                      >
                        <div className="border-b border-[#EEE9DC] bg-[#F1F0E9]/70 px-3.5 py-2.5 text-xs">
                          <p className="truncate font-semibold text-[#302B27]">{admin.username}</p>
                          <p className="text-[11px] uppercase tracking-wide text-[#6E654E]">
                            {admin.role}
                          </p>
                        </div>

                        <div className="py-1">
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

                        <div className="border-t border-[#EEE9DC] p-1.5">
                          <button
                            type="button"
                            role="menuitem"
                            className="flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50"
                            onClick={() => {
                              closeMenu();
                              void signOut();
                            }}
                          >
                            <Icon name="logout" className="size-4" />
                            Logout
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn-primary min-h-9 px-2.5 py-1.5 text-xs sm:px-3.5 sm:text-sm"
                    onClick={openLogin}
                  >
                    <Icon name="login" />
                    <span>Admin Login</span>
                  </button>
                ))}
            </div>
          </div>

          {!authLoading && admin && (
            <nav
              aria-label="Admin navigation"
              className="hidden border-t border-[#C9BD96]/70 bg-[#F7F5EE] px-3 py-1.5 md:block sm:px-6 lg:px-8"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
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
          )}
        </header>

        <main className="w-full flex-1 px-3 py-4 sm:px-6 sm:py-6 lg:px-8">{children}</main>
      </div>
    </HealthContext>
  );
}

/** Shows `children` only once the server and its database are ready; until then, the status and Retry. */
export function WhenReady({ children }: { children: React.ReactNode }) {
  const { health, retry } = use(HealthContext)!;
  if (health.state === 'ok') return children;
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

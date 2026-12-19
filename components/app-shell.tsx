'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, use, useEffect, useState } from 'react';
import { SheetsChip } from '@/components/sheets-status';
import { ApiError, api } from '@/lib/api/client';
import { AuthProvider, useAuth } from './auth-provider';
import { Icon } from './icon';

type Problem = 'server' | 'database' | 'migrations' | 'error';
type Health = { state: 'checking' | 'ok' } | { state: Problem; detail?: string; retryIn: number };

/** Seconds between automatic checks while the server is not ready: backs off, then once a minute. */
const DELAYS = [5, 10, 20, 40, 60];

// Fixed texts only: never the server's error details (they are for the operator's log).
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
  // Status 0: no answer. The message says whether the server is down or refuses this page's address.
  if (e.status === 0) return { state: 'server', detail: e.message };
  if (e.status === 503) return { state: e.body.database === 'up' ? 'migrations' : 'database' };
  return { state: 'error' };
}

/**
 * Checks /health before showing the receipt maker, so a stopped server or a database that is down
 * or not set up shows one clear status instead of failing requests (and nothing can be saved).
 * While not ready, only /health is called, with back-off; once ready the page loads by itself.
 */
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

/**
 * Phase 1: one page, no login. The header stays visible whatever the server's state. `children`
 * (the page) is always rendered, as Next.js needs; the page waits for the server with <WhenReady>.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <ShellInner>{children}</ShellInner>
    </AuthProvider>
  );
}

function ShellInner({ children }: { children: React.ReactNode }) {
  const value = useHealth();
  const { health } = value;
  const text = 'retryIn' in health ? TEXT[health.state] : undefined;
  const { admin, loading: authLoading, openLogin, signOut } = useAuth();
  const pathname = usePathname();
  const navLink = (href: string, label: string) => {
    const active = pathname === href;
    return (
      <Link
        href={href}
        className={`rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors ${
          active ? 'bg-ink text-white' : 'text-slate-700 hover:bg-slate-100'
        }`}
      >
        {label}
      </Link>
    );
  };

  return (
    <HealthContext value={value}>
      <div className="flex flex-1 flex-col">
        <header className="border-b border-slate-200 bg-white print:hidden">
          <div className="mx-auto flex max-w-[88rem] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
            <Link href="/" className="font-semibold tracking-wide text-slate-900">
              BAR N BOX
            </Link>
            {admin ? (
              <nav aria-label="Admin navigation" className="flex flex-wrap items-center gap-1">
                {navLink('/', 'Receipt Maker')}
                {navLink('/admin/receipts', 'Saved Receipts')}
                {navLink('/admin/settings', 'Admin Settings')}
              </nav>
            ) : (
              <span className="chip bg-slate-100 text-slate-600">Receipt Maker</span>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {health.state === 'ok' ? (
                <SheetsChip />
              ) : text ? (
                <span className={`chip ${text.tone}`}>{text.chip}</span>
              ) : (
                <span className="chip bg-slate-100 text-slate-600">Connecting…</span>
              )}
              {!authLoading &&
                (admin ? (
                  <button type="button" className="btn py-1.5 text-xs" onClick={signOut}>
                    <Icon name="logout" />
                    Logout
                  </button>
                ) : (
                  <button type="button" className="btn py-1.5 text-xs" onClick={openLogin}>
                    <Icon name="login" />
                    Admin Login
                  </button>
                ))}
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[88rem] flex-1 p-4">{children}</main>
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
    <div className="card max-w-xl space-y-3 p-4" role="status" aria-live="polite">
      <h1 className="font-semibold">{text?.title ?? 'Connecting…'}</h1>
      {text && <p className="text-sm">{problem.detail ?? text.body}</p>}
      {problem && <p className="text-xs text-slate-500">Retrying in {problem.retryIn} s.</p>}
      <button type="button" className="btn" disabled={health.state === 'checking'} onClick={retry}>
        {health.state === 'checking' ? 'Checking…' : 'Retry'}
      </button>
    </div>
  );
}

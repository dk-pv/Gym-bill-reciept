'use client';

import { createContext, use, useEffect, useState } from 'react';
import { SheetsChip } from '@/components/sheets-status';
import { ApiError, api } from '@/lib/api/client';

type Problem = 'server' | 'database' | 'migrations' | 'error';
type Health = { state: 'checking' | 'ok' } | { state: Problem; detail?: string; retryIn: number };

/** Seconds between automatic checks while the server is not ready: backs off, then once a minute. */
const DELAYS = [5, 10, 20, 40, 60];

// Fixed texts only: never the server's error details (they are for the operator's log).
const TEXT: Record<Problem, { chip: string; tone: string; title: string; body: string }> = {
  server: {
    chip: 'Server not reachable',
    tone: 'bg-red-100 text-red-800',
    title: 'Billing server not reachable',
    body: 'Cannot reach the billing server. Check that it is running.',
  },
  database: {
    chip: 'Database offline',
    tone: 'bg-red-100 text-red-800',
    title: 'Receipt database unavailable',
    body:
      'The billing server is running but cannot connect to the receipt database. Receipts cannot be made or saved ' +
      'until the connection is back. If this continues, ask the administrator to check the server’s database settings.',
  },
  migrations: {
    chip: 'Database not set up',
    tone: 'bg-amber-100 text-amber-900',
    title: 'Receipt database not set up',
    body:
      'The billing server is connected to the database, but the receipt tables have not been created yet ' +
      '(database migrations are not applied). Receipts cannot be saved until the administrator sets up the database.',
  },
  error: {
    chip: 'Server error',
    tone: 'bg-red-100 text-red-800',
    title: 'Billing server error',
    body: 'The billing server reported an unexpected problem.',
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
  const value = useHealth();
  const { health } = value;
  const text = 'retryIn' in health ? TEXT[health.state] : undefined;

  return (
    <HealthContext value={value}>
      <div className="flex flex-1 flex-col">
        <header className="border-b border-slate-200 bg-white print:hidden">
          <div className="mx-auto flex max-w-[88rem] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
            <p className="font-semibold tracking-wide">BAR N BOX</p>
            <span className="chip bg-slate-100 text-slate-600">Receipt Maker</span>
            <span className="ml-auto">
              {health.state === 'ok' ? (
                <SheetsChip />
              ) : text ? (
                <span className={`chip ${text.tone}`}>{text.chip}</span>
              ) : (
                <span className="chip bg-slate-100 text-slate-600">Connecting…</span>
              )}
            </span>
          </div>
          {/* TEMPORARY: remove once the "TEST - " catalogue items are retired (backend README, "Items and prices"). */}
          <p role="note" className="bg-amber-300 px-4 py-2 text-center text-sm font-medium text-amber-950">
            <span aria-hidden="true">⚠ </span>
            <strong>TEST MODE</strong> — Temporary catalogue prices. Do not use for actual customer billing.
          </p>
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
      <h1 className="font-semibold">{text?.title ?? 'Connecting to the billing server…'}</h1>
      {text && <p className="text-sm">{problem.detail ?? text.body}</p>}
      {problem && (
        <p className="text-xs text-slate-500">
          Nothing can be saved meanwhile. Checking again automatically in {problem.retryIn} s; the receipt maker opens
          by itself when the server is ready.
        </p>
      )}
      <button type="button" className="btn" disabled={health.state === 'checking'} onClick={retry}>
        {health.state === 'checking' ? 'Checking…' : 'Retry now'}
      </button>
    </div>
  );
}

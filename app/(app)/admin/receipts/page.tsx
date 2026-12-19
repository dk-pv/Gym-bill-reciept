'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import { BnbReceipt } from '@/components/bnb-receipt';
import { Icon } from '@/components/icon';
import { ReceiptActions } from '@/components/receipt-actions';
import { SheetBadge, SheetSyncLine } from '@/components/sheets-status';
import { api, errorMessage } from '@/lib/api/client';
import type { ReceiptStatus, ReceiptSummary, SheetSyncStatus } from '@/lib/api/types';
import { inr, receiptDate, receiptTime } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { useDebounced } from '@/lib/use-debounced';

export default function SavedReceiptsPage() {
  const { admin, loading: authLoading, openLogin } = useAuth();
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState<ReceiptStatus | ''>('');
  const [sheetStatus, setSheetStatus] = useState<SheetSyncStatus | ''>('');
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);

  const debouncedQ = useDebounced(q.trim(), 250);
  const queryKey = admin
    ? JSON.stringify({ q: debouncedQ, from, to, status, sheetStatus, page, refreshKey })
    : '';
  const list = useApi(
    () =>
      admin
        ? api.listAdminReceipts({
            page,
            pageSize: 20,
            q: debouncedQ || undefined,
            from: from || undefined,
            to: to || undefined,
            status: status || undefined,
            sheetStatus: sheetStatus || undefined,
          })
        : Promise.resolve(null),
    queryKey,
  );

  if (authLoading) return <p className="text-sm text-slate-500">Loading…</p>;

  if (!admin) {
    return (
      <div className="card mx-auto max-w-md space-y-3 py-8 text-center">
        <h1 className="text-lg font-semibold">Saved Receipts</h1>
        <p className="text-sm text-slate-600">Admin login required.</p>
        <button type="button" className="btn-primary" onClick={openLogin}>
          <Icon name="login" />
          Admin Login
        </button>
      </div>
    );
  }

  const hasFilters = !!(q || from || to || status || sheetStatus);
  const clearFilters = () => {
    setQ('');
    setFrom('');
    setTo('');
    setStatus('');
    setSheetStatus('');
    setPage(1);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Saved Receipts</h1>
        <Link href="/" className="btn">
          New receipt
        </Link>
      </div>

      <div className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="sr-search">Search</label>
          <div className="relative">
            <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <input
              id="sr-search"
              className="input pl-9"
              placeholder="Receipt no, member name, ID…"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="sr-from">From</label>
          <input
            id="sr-from"
            type="date"
            className="input"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div>
          <label className="label" htmlFor="sr-to">To</label>
          <input
            id="sr-to"
            type="date"
            className="input"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div>
          <label className="label" htmlFor="sr-status">Status</label>
          <select
            id="sr-status"
            className="input"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as ReceiptStatus | '');
              setPage(1);
            }}
          >
            <option value="">All</option>
            <option value="ISSUED">Issued</option>
            <option value="VOID">Void</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="sr-sheet">Google Sheets</label>
          <select
            id="sr-sheet"
            className="input"
            value={sheetStatus}
            onChange={(e) => {
              setSheetStatus(e.target.value as SheetSyncStatus | '');
              setPage(1);
            }}
          >
            <option value="">All</option>
            <option value="SYNCED">Synced</option>
            <option value="PENDING">Pending</option>
            <option value="FAILED">Failed</option>
          </select>
        </div>
        {hasFilters && (
          <div className="flex justify-end sm:col-span-2 lg:col-span-6">
            <button type="button" className="btn px-2.5 py-1.5 text-xs" onClick={clearFilters}>
              Clear filters
            </button>
          </div>
        )}
      </div>

      {list.error ? (
        <div className="alert space-y-2" role="alert">
          <p>{list.error}</p>
          <button type="button" className="btn" onClick={list.reload}>
            Retry
          </button>
        </div>
      ) : !list.data ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : list.data.data.length === 0 ? (
        <div className="card space-y-2 py-8 text-center text-sm text-slate-500">
          <p>{hasFilters ? 'No matching receipts found.' : 'No receipts yet.'}</p>
          {hasFilters && (
            <button type="button" className="btn px-3 py-1.5 text-xs" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="card overflow-hidden p-0">
            <ul className="divide-y divide-slate-100">
              {list.data.data.map((r) => (
                <SavedReceiptRow
                  key={r.id}
                  r={r}
                  onChanged={() => setRefreshKey((n) => n + 1)}
                />
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
            <span>
              Page {list.data.page} of {list.data.totalPages} · {list.data.total} receipt(s)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <button
                type="button"
                className="btn"
                disabled={page >= list.data.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SavedReceiptRow({ r, onChanged }: { r: ReceiptSummary; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <details className="group" onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-4 py-3 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
              <span>{r.receiptNumber}</span>
              {r.status === 'VOID' ? (
                <span className="chip bg-red-100 text-red-800">Void</span>
              ) : (
                <span className="chip bg-emerald-100 text-emerald-800">Issued</span>
              )}
              <SheetBadge status={r.sheetStatus} />
            </div>
            <p className="truncate text-xs text-slate-500">
              {r.memberName}
              {r.memberCode ? ` · ${r.memberCode}` : ''}
              {' · '}
              {receiptDate(r.issuedAt)}, {receiptTime(r.issuedAt)}
            </p>
          </div>
          <span className="text-sm font-semibold tabular-nums">{inr(r.total)}</span>
          <Icon name="chevron" className="size-4 text-slate-400 transition-transform group-open:rotate-180" />
        </summary>
        {open && <SavedReceiptDetail id={r.id} onChanged={onChanged} />}
      </details>
    </li>
  );
}

function SavedReceiptDetail({ id, onChanged }: { id: string; onChanged: () => void }) {
  const [reloadKey, setReloadKey] = useState(0);
  const detail = useApi(() => api.getReceipt(id), `admin-receipt:${id}:${reloadKey}`);
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  if (detail.error) return <p className="alert mx-4 mb-4" role="alert">{detail.error}</p>;
  const r = detail.data;
  if (!r) return <p className="px-4 pb-4 text-sm text-slate-500">Loading…</p>;

  async function submitVoid(e: React.FormEvent) {
    e.preventDefault();
    if (reason.trim().length < 3) return setError('Enter a reason (at least 3 characters).');
    if (!window.confirm(`Void receipt ${r!.receiptNumber}? This cannot be undone.`)) return;
    setBusy(true);
    setError(undefined);
    try {
      await api.voidReceipt(r!.id, reason.trim());
      setVoiding(false);
      setReason('');
      setReloadKey((n) => n + 1);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 border-t border-slate-100 bg-slate-50/50 p-4 lg:grid-cols-[minmax(0,1fr)_auto]">
      <div className="space-y-3">
        <SheetSyncLine id={r.id} />
        <ReceiptActions r={r}>
          {!r.reissuedAs && (
            <Link className="btn" href={`/?reissue=${r.id}`}>
              Correct &amp; reissue
            </Link>
          )}
          {r.status === 'ISSUED' && (
            <button
              type="button"
              className="btn text-red-700"
              onClick={() => setVoiding((v) => !v)}
            >
              Void receipt
            </button>
          )}
        </ReceiptActions>

        {r.reissuedAs && (
          <p className="text-sm text-slate-600">
            Replaced by <strong>{r.reissuedAs.receiptNumber}</strong>.
          </p>
        )}
        {r.voidReason && (
          <p className="text-sm text-red-800">Void reason: {r.voidReason}</p>
        )}

        {voiding && r.status === 'ISSUED' && (
          <form className="space-y-2 rounded-lg border border-red-200 bg-white p-3" onSubmit={submitVoid}>
            <label className="label" htmlFor={`void-reason-${r.id}`}>Reason for voiding *</label>
            <input
              id={`void-reason-${r.id}`}
              className="input"
              required
              minLength={3}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            {error && <p className="alert" role="alert">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn" disabled={busy} onClick={() => setVoiding(false)}>
                Cancel
              </button>
              <button type="submit" className="btn-primary bg-red-700 border-red-700 hover:bg-red-800" disabled={busy}>
                {busy ? 'Voiding…' : 'Confirm void'}
              </button>
            </div>
          </form>
        )}
      </div>

      <div className="preview-stage overflow-x-auto rounded-xl border border-stone-200 bg-stage p-3">
        <div className="receipt-sheet mx-auto w-fit">
          <BnbReceipt r={r} />
        </div>
      </div>
    </div>
  );
}

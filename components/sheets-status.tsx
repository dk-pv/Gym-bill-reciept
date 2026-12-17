'use client';

import { useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api/client';
import type { SheetStatus } from '@/lib/api/types';
import { useApi } from '@/lib/use-api';

/** Header chip: is the Google Sheet (the receipt history) up to date? Polls every 30 s. */
export function SheetsChip() {
  const status = useApi(() => api.sheetsStatus(), 'sheets-status');
  const [busy, setBusy] = useState(false);
  const { reload } = status;
  useEffect(() => {
    const t = setInterval(reload, 30_000);
    return () => clearInterval(t);
  }, [reload]);

  // A failed status request (database unreachable or not set up) is shown here, as a Sheets
  // warning only: the receipt maker reports its own problems.
  if (status.error) {
    return <span className="chip bg-amber-100 text-amber-900" title={status.error}>Sheets unavailable</span>;
  }
  const s = status.data;
  if (!s || s.state === 'not_configured') return null;

  const retry = async () => {
    setBusy(true);
    try {
      await api.retrySheets();
    } catch (e) {
      window.alert(errorMessage(e));
    } finally {
      setBusy(false);
      reload();
    }
  };
  const last = s.lastSyncedAt ? ` Last synced ${new Date(s.lastSyncedAt).toLocaleString('en-IN')}.` : '';
  const [tone, text, detail] = {
    not_verified: [
      'bg-slate-100 text-slate-600',
      'Google Sheets ready',
      'Waiting for first receipt.',
    ],
    connected: ['bg-emerald-100 text-emerald-800', 'Google Sheets connected', `${s.synced} synced.${last}`],
    pending: ['bg-amber-100 text-amber-900', `Sheets: ${s.pending} pending`, `Syncing to Google Sheets.${last}`],
    google_unavailable: [
      'bg-amber-100 text-amber-900',
      `Sheets: retrying (${s.pending})`,
      s.lastError ?? 'Google Sheets unavailable.',
    ],
    failed: [
      'bg-red-100 text-red-800',
      `Sheets: ${s.failed} failed`,
      s.lastError ?? 'Sync failed.',
    ],
  }[s.state];

  return (
    <span className="flex items-center gap-1">
      <span className={`chip ${tone}`} title={detail}>{text}</span>
      {s.configured && (s.failed > 0 || s.pending > 0) && (
        <button className="text-xs underline disabled:opacity-50" disabled={busy} onClick={retry}>
          Retry
        </button>
      )}
    </span>
  );
}

/** A receipt's Google Sheet status, exactly as the server reports it. */
export function SheetBadge({ status }: { status: SheetStatus | null }) {
  const [tone, text, detail] = status
    ? {
        SYNCED: ['bg-emerald-100 text-emerald-800', 'Synced', 'Saved to Google Sheets.'],
        PENDING: ['bg-amber-100 text-amber-900', 'Pending', 'Syncing to Google Sheets.'],
        FAILED: ['bg-red-100 text-red-800', 'Failed', 'Google Sheets sync failed.'],
        NOT_CONFIGURED: ['bg-slate-100 text-slate-600', 'Not connected', 'Google Sheets not connected.'],
      }[status]
    : ['bg-slate-100 text-slate-600', 'Not queued', 'Not queued for Google Sheets.'];
  return (
    <span className={`chip ${tone}`} title={detail}>
      <span className="sr-only">Google </span>Sheets: {text}
    </span>
  );
}

/** One receipt's copy in the Google Sheet. While it is queued, checks again every 2 s for 30 s. */
export function SheetSyncLine({
  id,
  onStatus,
}: {
  id: string;
  onStatus?: (status: SheetStatus | null | undefined) => void;
}) {
  const [check, setCheck] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const receipt = useApi(() => api.getReceipt(id), `${id}#${check}`);
  const sync = receipt.data?.sheetSync;
  const status = receipt.data?.sheetStatus;

  useEffect(() => {
    if (receipt.data) onStatus?.(status);
  }, [receipt.data, status, onStatus]);

  useEffect(() => {
    if (status !== 'PENDING' || check >= 15) return;
    const t = setTimeout(() => setCheck((c) => c + 1), 2_000);
    return () => clearTimeout(t);
  }, [status, check]);

  const retryNow = async () => {
    setRetrying(true);
    try {
      await api.retrySheets();
      setCheck((c) => c + 1);
    } catch (e) {
      window.alert(errorMessage(e));
    } finally {
      setRetrying(false);
    }
  };

  if (!receipt.data) return <p className="text-sm text-slate-600">Checking Google Sheets…</p>;
  if (!sync) return <p className="text-sm text-slate-600">Not queued for Google Sheets.</p>;
  if (status === 'NOT_CONFIGURED') {
    return <p className="text-sm text-slate-700">Google Sheets not connected.</p>;
  }
  if (status === 'SYNCED') return <p className="text-sm text-emerald-800">Saved to Google Sheets.</p>;
  if (status === 'FAILED') {
    return (
      <div className="space-y-1.5">
        <p className="text-sm text-red-800">Google Sheets failed: {sync.lastError}</p>
        <button type="button" className="btn text-xs" disabled={retrying} onClick={retryNow}>
          {retrying ? 'Retrying…' : 'Retry sync'}
        </button>
      </div>
    );
  }
  return (
    <p className="text-sm text-amber-900">
      Syncing to Google Sheets…{sync.lastError ? ` (${sync.lastError})` : ''}
    </p>
  );
}

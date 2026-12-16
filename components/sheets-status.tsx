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
    return <span className="chip bg-amber-100 text-amber-900" title={status.error}>Sheets: status unavailable</span>;
  }
  const s = status.data;
  if (!s) return null;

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
  const last = s.lastSyncedAt ? ` Last copied ${new Date(s.lastSyncedAt).toLocaleString('en-IN')}.` : '';
  const [tone, text, detail] = {
    not_configured: [
      'bg-slate-100 text-slate-600',
      'Sheets: not set up',
      s.problem ?? 'Google Sheets is not configured on the server. Receipts are saved and will be copied once it is.',
    ],
    not_verified: [
      'bg-slate-100 text-slate-600',
      'Sheets: not yet tested',
      'Set up on the server, but no receipt has been copied yet, so the connection to Google is not confirmed.',
    ],
    connected: ['bg-emerald-100 text-emerald-800', 'Sheets: up to date', `${s.synced} receipt(s) in the sheet.${last}`],
    pending: ['bg-amber-100 text-amber-900', `Sheets: ${s.pending} waiting`, `Waiting to be copied, normally within a minute.${last}`],
    google_unavailable: [
      'bg-amber-100 text-amber-900',
      `Sheets: Google unavailable, ${s.pending} waiting`,
      `Copying failed and is retried automatically. Last error: ${s.lastError}`,
    ],
    failed: [
      'bg-red-100 text-red-800',
      `Sheets: ${s.failed} failed`,
      `${s.lastError ?? 'Copying failed.'} Fix the cause, then press Retry.`,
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
        SYNCED: ['bg-emerald-100 text-emerald-800', 'Synced', 'Copied to the Google Sheet.'],
        PENDING: ['bg-amber-100 text-amber-900', 'Pending', 'Waiting to be copied to the Google Sheet.'],
        FAILED: ['bg-red-100 text-red-800', 'Failed', 'Not copied to the Google Sheet. Open the receipt for the reason.'],
        NOT_CONFIGURED: ['bg-slate-100 text-slate-600', 'Not configured', 'Google Sheets is not set up on the server, so this receipt has not been copied.'],
      }[status]
    : ['bg-slate-100 text-slate-600', 'Not queued', 'Saved before Google Sheets sync existed.'];
  return (
    <span className={`chip ${tone}`} title={detail}>
      <span className="sr-only">Google </span>Sheet: {text}
    </span>
  );
}

/** One receipt's copy in the Google Sheet. While it is queued, checks again every 3 s for 30 s. */
export function SheetSyncLine({ id }: { id: string }) {
  const [check, setCheck] = useState(0);
  const receipt = useApi(() => api.getReceipt(id), `${id}#${check}`);
  const sync = receipt.data?.sheetSync;
  const status = receipt.data?.sheetStatus;
  useEffect(() => {
    if (status !== 'PENDING' || check >= 10) return;
    const t = setTimeout(() => setCheck((c) => c + 1), 3_000);
    return () => clearTimeout(t);
  }, [status, check]);

  if (!receipt.data) return null;
  if (!sync) return <p className="text-sm text-slate-600">Not queued for Google Sheets (saved before sync existed).</p>;
  if (status === 'NOT_CONFIGURED') {
    return (
      <p className="text-sm text-slate-600">
        Not copied: Google Sheets is not set up on the server. The receipt itself is saved, and it is copied once Sheets is set up.
      </p>
    );
  }
  if (status === 'SYNCED') return <p className="text-sm text-emerald-800">Copied to the Google Sheet.</p>;
  if (status === 'FAILED') {
    return (
      <p className="text-sm text-red-800">
        Not copied to the Google Sheet: {sync.lastError}. The receipt itself is saved. Fix the cause, then use Retry in the header.
      </p>
    );
  }
  return (
    <p className="text-sm text-amber-900">
      Queued for the Google Sheet{sync.lastError ? ` (last attempt: ${sync.lastError})` : ''}. The receipt itself is saved.
    </p>
  );
}

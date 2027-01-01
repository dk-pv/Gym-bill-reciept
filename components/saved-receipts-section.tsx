'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import { BnbReceipt } from '@/components/bnb-receipt';
import { Icon } from '@/components/icon';
import { ReceiptActions } from '@/components/receipt-actions';
import {
  ReceiptDetailInlineSkeleton,
  SavedReceiptsSkeleton,
  UpdatingIndicator,
} from '@/components/skeletons';
import { useToast } from '@/components/toast-provider';
import { api, errorMessage } from '@/lib/api/client';
import type { PaymentMethod, ReceiptSummary } from '@/lib/api/types';
import { inr, ptMoney, receiptDate, receiptDay, receiptTime } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { useDebounced } from '@/lib/use-debounced';

const PAYMENT_LABEL: Record<string, string> = {
  CASH: 'Cash',
  CARD: 'Card',
  UPI: 'UPI',
  BANK_TRANSFER: 'Bank Transfer',
};

export function SavedReceiptsSection({
  onReceiptsChanged,
}: {
  onReceiptsChanged?: () => void;
}) {
  return (
    <Suspense fallback={<SavedReceiptsSkeleton />}>
      <SavedReceiptsInner onReceiptsChanged={onReceiptsChanged} />
    </Suspense>
  );
}

function SavedReceiptsInner({
  onReceiptsChanged,
}: {
  onReceiptsChanged?: () => void;
}) {
  const { admin } = useAuth();
  const searchParams = useSearchParams();
  const [q, setQ] = useState(() => searchParams.get('q') ?? '');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [membershipPlanId, setMembershipPlanId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('');
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const plans = useApi(
    (signal) => (admin ? api.listAdminPlans(true, true, { signal }) : Promise.resolve([])),
    admin ? 'dash-receipt-plans' : '',
  );

  const debouncedQ = useDebounced(q.trim(), 250);
  const queryKey = admin
    ? JSON.stringify({
        q: debouncedQ,
        from,
        to,
        membershipPlanId,
        paymentMethod,
        page,
        refreshKey,
      })
    : '';
  const list = useApi(
    (signal) =>
      admin
        ? api.listAdminReceipts(
            {
              page,
              pageSize: 20,
              q: debouncedQ || undefined,
              from: from || undefined,
              to: to || undefined,
              membershipPlanId: membershipPlanId || undefined,
              paymentMethod: paymentMethod || undefined,
            },
            { signal },
          )
        : Promise.resolve(null),
    queryKey,
  );

  if (!admin) return null;

  const hasFilters = !!(q || from || to || membershipPlanId || paymentMethod);
  const resetFilters = () => {
    setQ('');
    setFrom('');
    setTo('');
    setMembershipPlanId('');
    setPaymentMethod('');
    setPage(1);
  };

  const handleChanged = () => {
    setRefreshKey((n) => n + 1);
    onReceiptsChanged?.();
  };

  const handleDeleted = () => {
    setExpandedId(null);
    handleChanged();
  };

  return (
    <section aria-labelledby="saved-receipts-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="saved-receipts-heading" className="text-lg font-semibold text-[#302B27]">
            Saved Receipts
          </h2>
          <p className="text-xs text-[#6E654E]">
            Sorted newest first · All dates and times in Asia/Kolkata (IST).
          </p>
        </div>
        {hasFilters && (
          <button
            type="button"
            className="btn min-h-9 px-3 py-1.5 text-xs"
            onClick={resetFilters}
          >
            Reset Filters
          </button>
        )}
      </div>

      <div className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        <div className="sm:col-span-2 lg:col-span-4 xl:col-span-2">
          <label className="label" htmlFor="dash-sr-search">Search</label>
          <div className="relative">
            <Icon
              name="search"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#887E63]"
            />
            <input
              id="dash-sr-search"
              className="input pl-9"
              placeholder="Receipt no, client name, Member ID…"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>

        <div>
          <label className="label" htmlFor="dash-sr-from">From</label>
          <input
            id="dash-sr-from"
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
          <label className="label" htmlFor="dash-sr-to">To</label>
          <input
            id="dash-sr-to"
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
          <label className="label" htmlFor="dash-sr-plan">Membership Plan</label>
          <select
            id="dash-sr-plan"
            className="input"
            value={membershipPlanId}
            onChange={(e) => {
              setMembershipPlanId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All plans</option>
            {(plans.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="label" htmlFor="dash-sr-pay">Payment Method</label>
          <select
            id="dash-sr-pay"
            className="input"
            value={paymentMethod}
            onChange={(e) => {
              setPaymentMethod(e.target.value as PaymentMethod | '');
              setPage(1);
            }}
          >
            <option value="">All methods</option>
            <option value="CASH">Cash</option>
            <option value="CARD">Card</option>
            <option value="UPI">UPI</option>
          </select>
        </div>
      </div>

      {list.error ? (
        <div className="alert space-y-2" role="alert">
          <p>{list.error}</p>
          <button type="button" className="btn" onClick={list.reload}>
            Retry
          </button>
        </div>
      ) : !list.data ? (
        <SavedReceiptsSkeleton />
      ) : list.data.data.length === 0 ? (
        <div className="card space-y-2 py-8 text-center text-sm text-[#6E654E]">
          <p>{hasFilters ? 'No matching receipts found.' : 'No receipts saved yet.'}</p>
          {hasFilters ? (
            <button type="button" className="btn px-3 py-1.5 text-xs" onClick={resetFilters}>
              Reset Filters
            </button>
          ) : (
            <Link href="/" className="btn-primary px-3 py-1.5 text-xs">
              Create first receipt
            </Link>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Desktop table (lg+ prevents cramped horizontal scrolling on 768-820px tablets) */}
          <div className="card hidden overflow-hidden p-0 lg:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#DDD6C5] bg-[#E2DCC7]/40 text-xs font-semibold text-[#51463F]">
                    <th className="px-4 py-3 whitespace-nowrap">Receipt Number</th>
                    <th className="px-4 py-3 whitespace-nowrap">Client / Member</th>
                    <th className="px-4 py-3 whitespace-nowrap">Member ID</th>
                    <th className="px-4 py-3 whitespace-nowrap">Amount</th>
                    <th className="px-4 py-3 whitespace-nowrap">Payment Method</th>
                    <th className="px-4 py-3 whitespace-nowrap">Created By</th>
                    <th className="px-4 py-3 whitespace-nowrap">Date &amp; Time (IST)</th>
                    <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEE9DC]">
                  {list.data.data.map((r) => {
                    const isOpen = expandedId === r.id;
                    return (
                      <ReceiptTableRows
                        key={r.id}
                        r={r}
                        isOpen={isOpen}
                        onToggle={() => setExpandedId(isOpen ? null : r.id)}
                        onDeleted={handleDeleted}
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile & Tablet cards (controlled state prevents multi-card desync) */}
          <div className="space-y-3 lg:hidden">
            {list.data.data.map((r) => {
              const isOpen = expandedId === r.id;
              return (
                <div key={r.id} className="card overflow-hidden p-0">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setExpandedId(isOpen ? null : r.id)}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[#F7F5EE] active:bg-[#E2DCC7]/35 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#B6A369]"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="font-mono text-xs font-semibold text-[#302B27]">
                        {r.receiptNumber}
                      </p>
                      <p className="truncate text-sm font-medium text-[#302B27]">
                        {r.memberName && r.memberName !== 'Walk-in' ? r.memberName : '-'}
                        {r.memberCode ? ` · ${r.memberCode}` : ''}
                      </p>
                      <p className="text-xs text-[#6E654E]">
                        {PAYMENT_LABEL[r.paymentMethod] ?? r.paymentMethod} ·{' '}
                        {r.createdByName || '-'}
                        {r.createdByRole ? ` (${r.createdByRole})` : ''}
                      </p>
                      <p className="text-xs text-[#6E654E]">
                        {receiptDate(r.issuedAt)}, {receiptTime(r.issuedAt)} IST
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-sm font-semibold tabular-nums text-[#302B27]">
                        {inr(r.total)}
                      </span>
                      <Icon
                        name="chevron"
                        className={`size-4 text-[#887E63] transition-transform ${isOpen ? 'rotate-180' : ''}`}
                      />
                    </div>
                  </button>
                  {isOpen && (
                    <SavedReceiptDetail id={r.id} onDeleted={handleDeleted} />
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#6E654E]">
            <span className="flex flex-wrap items-center gap-2">
              <span>
                Page {list.data.page} of {list.data.totalPages} · {list.data.total} receipt(s)
              </span>
              {list.loading && <UpdatingIndicator />}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn min-h-9 px-3 py-1.5 text-xs"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <button
                type="button"
                className="btn min-h-9 px-3 py-1.5 text-xs"
                disabled={page >= list.data.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function ReceiptTableRows({
  r,
  isOpen,
  onToggle,
  onDeleted,
}: {
  r: ReceiptSummary;
  isOpen: boolean;
  onToggle: () => void;
  onDeleted: () => void;
}) {
  return (
    <>
      <tr className="hover:bg-[#F7F5EE]">
        <td className="px-4 py-3 font-mono text-xs font-semibold whitespace-nowrap text-[#302B27]">
          {r.receiptNumber}
        </td>
        <td className="px-4 py-3 font-medium text-[#302B27]">
          {r.memberName && r.memberName !== 'Walk-in' ? r.memberName : '-'}
        </td>
        <td className="px-4 py-3 font-mono text-xs whitespace-nowrap text-[#51463F]">
          {r.memberCode ?? '-'}
        </td>
        <td className="px-4 py-3 font-semibold whitespace-nowrap tabular-nums text-[#302B27]">
          {inr(r.total)}
        </td>
        <td className="px-4 py-3 text-xs whitespace-nowrap text-[#51463F]">
          {PAYMENT_LABEL[r.paymentMethod] ?? r.paymentMethod}
        </td>
        <td className="px-4 py-3 text-xs whitespace-nowrap text-[#51463F]">
          <span className="font-medium text-[#302B27]">
            {r.createdByName || '-'}
          </span>
          {r.createdByRole && (
            <span className="ml-1.5 chip bg-[#F1F0E9] px-1.5 py-0 text-[10px] text-[#6E654E]">
              {r.createdByRole}
            </span>
          )}
        </td>
        <td className="px-4 py-3 text-xs whitespace-nowrap text-[#6E654E]">
          {receiptDate(r.issuedAt)}, {receiptTime(r.issuedAt)}
        </td>
        <td className="px-4 py-3 text-right whitespace-nowrap">
          <button
            type="button"
            className="btn min-h-8 px-2.5 py-1 text-xs"
            aria-expanded={isOpen}
            onClick={onToggle}
          >
            {isOpen ? 'Hide' : 'View'}
          </button>
        </td>
      </tr>
      {isOpen && (
        <tr>
          <td colSpan={8} className="p-0">
            <SavedReceiptDetail id={r.id} onDeleted={onDeleted} />
          </td>
        </tr>
      )}
    </>
  );
}

function SavedReceiptDetail({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const detail = useApi((signal) => api.getReceipt(id, { signal }), `admin-receipt:${id}`);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [deleting, setDeleting] = useState(false);
  const deleteLockRef = useRef(false);
  const [error, setError] = useState<string>();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const reasonId = useId();

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (deleteOpen && !el.open) el.showModal();
    if (!deleteOpen && el.open) el.close();
  }, [deleteOpen]);

  if (detail.error) return <p className="alert m-4" role="alert">{detail.error}</p>;
  const r = detail.data;
  if (!r) return <ReceiptDetailInlineSkeleton />;

  function openDeleteDialog() {
    setReason('');
    setError(undefined);
    setDeleteOpen(true);
  }

  function closeDeleteDialog() {
    if (deleting) return;
    setDeleteOpen(false);
    setError(undefined);
  }

  async function submitDelete(e: React.FormEvent) {
    e.preventDefault();
    if (deleteLockRef.current || deleting) return;
    const trimmed = reason.trim();
    if (!trimmed) {
      setError('Reason for deletion is required.');
      return;
    }
    deleteLockRef.current = true;
    setDeleting(true);
    setError(undefined);
    try {
      await api.deleteReceipt(r!.id, trimmed);
      dialogRef.current?.close();
      setDeleteOpen(false);
      setReason('');
      toast.success('Receipt permanently deleted.');
      onDeleted();
    } catch (err) {
      const msg = errorMessage(err);
      setError(msg);
      toast.error(msg);
    } finally {
      deleteLockRef.current = false;
      setDeleting(false);
    }
  }

  return (
    <div className="grid gap-4 border-t border-[#DDD6C5] bg-[#F1F0E9]/60 p-4 lg:grid-cols-[minmax(0,1fr)_auto]">
      <div className="space-y-4">
        <div className="grid gap-2 rounded-lg border border-[#DDD6C5] bg-white p-3 text-xs sm:grid-cols-2">
          <div>
            <span className="text-[#6E654E]">Created by:</span>{' '}
            <strong className="text-[#302B27]">
              {r.createdByName || '-'}
              {r.createdByRole ? ` (${r.createdByRole})` : ''}
            </strong>
          </div>
          <div>
            <span className="text-[#6E654E]">Saved (IST):</span>{' '}
            <strong className="text-[#302B27]">
              {receiptDate(r.issuedAt)}, {receiptTime(r.issuedAt)}
            </strong>
          </div>
          <div>
            <span className="text-[#6E654E]">Payment:</span>{' '}
            <strong className="text-[#302B27]">
              {PAYMENT_LABEL[r.paymentMethod] ?? r.paymentMethod}
            </strong>
          </div>
          <div>
            <span className="text-[#6E654E]">Paper width:</span>{' '}
            <strong className="text-[#302B27]">{r.paperWidthMm ?? 100} mm</strong>
          </div>
        </div>

        {r.items
          .filter((item) => item.ptSections && item.ptDurationMonths && item.ptRatePerSection)
          .map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-[#C9BD96] bg-[#E2DCC7]/35 p-3 text-xs text-[#302B27]"
            >
              <p className="mb-1 font-semibold uppercase">{item.name}</p>
              <dl className="grid gap-x-4 gap-y-0.5 sm:grid-cols-2">
                {item.ptStaffName && (
                  <div className="flex justify-between gap-2 sm:col-span-2">
                    <dt className="text-[#6E654E]">PT Staff</dt>
                    <dd className="font-medium">{item.ptStaffName}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6E654E]">Sessions</dt>
                  <dd className="font-medium tabular-nums">{item.ptSections}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6E654E]">Duration</dt>
                  <dd className="font-medium">
                    {item.ptDurationMonths} {item.ptDurationMonths === 1 ? 'Month' : 'Months'}
                  </dd>
                </div>
                {item.ptStartDate && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#6E654E]">PT Start Date</dt>
                    <dd className="font-medium tabular-nums">{receiptDay(item.ptStartDate)}</dd>
                  </div>
                )}
                {item.ptEndDate && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#6E654E]">PT Valid Until</dt>
                    <dd className="font-medium tabular-nums">{receiptDay(item.ptEndDate)}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6E654E]">Rate per Session</dt>
                  <dd className="font-medium tabular-nums">{ptMoney(item.ptRatePerSection!)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6E654E]">Total</dt>
                  <dd className="font-semibold tabular-nums">{ptMoney(item.amount)}</dd>
                </div>
              </dl>
            </div>
          ))}

        <ReceiptActions r={r}>
          {!r.reissuedAs && (
            <Link className="btn" href={`/?reissue=${r.id}`}>
              Edit &amp; Reissue
            </Link>
          )}
          {isAdmin && (
            <button
              type="button"
              className="btn text-red-700"
              onClick={openDeleteDialog}
            >
              Delete Receipt
            </button>
          )}
        </ReceiptActions>

        {r.reissuedAs && (
          <p className="text-sm text-[#51463F]">
            Replaced by <strong>{r.reissuedAs.receiptNumber}</strong>.
          </p>
        )}

        {isAdmin && (
          <dialog
            ref={dialogRef}
            className="modal max-w-md"
            aria-labelledby={titleId}
            onCancel={(e) => {
              e.preventDefault();
              closeDeleteDialog();
            }}
            onClose={() => {
              if (deleteOpen && !deleting) closeDeleteDialog();
            }}
          >
            <form className="space-y-4" onSubmit={submitDelete} noValidate>
              <div className="space-y-1">
                <h2 id={titleId} className="text-lg font-semibold text-[#302B27]">
                  Delete Receipt Permanently?
                </h2>
                <p className="text-sm text-[#6E654E]">
                  This permanently removes the receipt and its line items. The receipt number will not be reused.
                </p>
              </div>

              <dl className="grid gap-2 rounded-lg border border-[#DDD6C5] bg-[#F1F0E9]/60 p-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-[#6E654E]">Receipt Number</dt>
                  <dd className="font-mono font-semibold text-[#302B27]">{r.receiptNumber}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[#6E654E]">Receipt Amount</dt>
                  <dd className="font-semibold tabular-nums text-[#302B27]">{inr(r.total)}</dd>
                </div>
              </dl>

              <div>
                <label className="label" htmlFor={reasonId}>
                  Reason for deletion *
                </label>
                <textarea
                  id={reasonId}
                  className="input min-h-20 resize-y"
                  required
                  maxLength={300}
                  disabled={deleting}
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    if (error) setError(undefined);
                  }}
                />
              </div>

              {error && (
                <p className="alert" role="alert">
                  {error}
                </p>
              )}

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  className="btn w-full sm:w-auto"
                  disabled={deleting}
                  onClick={closeDeleteDialog}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary w-full border-red-700 bg-red-700 text-white hover:bg-red-800 sm:w-auto"
                  disabled={deleting}
                >
                  {deleting && <Icon name="spinner" className="size-4 animate-spin" />}
                  {deleting ? 'Deleting…' : 'Permanently Delete'}
                </button>
              </div>
            </form>
          </dialog>
        )}
      </div>

      <div className="preview-stage overflow-x-auto rounded-xl border border-[#DDD6C5] bg-stage p-2 sm:p-3">
        <div className="receipt-sheet mx-auto w-fit" data-width={r.paperWidthMm ?? 100}>
          <BnbReceipt r={r} />
        </div>
      </div>
    </div>
  );
}

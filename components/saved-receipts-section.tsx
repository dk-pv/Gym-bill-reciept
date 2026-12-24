'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import { BnbReceipt } from '@/components/bnb-receipt';
import { useConfirm } from '@/components/confirm-provider';
import { Icon } from '@/components/icon';
import { ReceiptActions } from '@/components/receipt-actions';
import { ListSkeleton } from '@/components/skeletons';
import { api } from '@/lib/api/client';
import type { PaymentMethod, ReceiptSummary } from '@/lib/api/types';
import { inr, ptMoney, receiptDate, receiptTime } from '@/lib/format';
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
    <Suspense fallback={<ListSkeleton />}>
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
    () => (admin ? api.listAdminPlans(true, true) : Promise.resolve([])),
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
    () =>
      admin
        ? api.listAdminReceipts({
            page,
            pageSize: 20,
            q: debouncedQ || undefined,
            from: from || undefined,
            to: to || undefined,
            membershipPlanId: membershipPlanId || undefined,
            paymentMethod: paymentMethod || undefined,
          })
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

      <div className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="sm:col-span-2">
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
        <ListSkeleton />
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
          {/* Desktop & Tablet table */}
          <div className="card hidden overflow-hidden p-0 md:block">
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
                    <th className="px-4 py-3 whitespace-nowrap">Status</th>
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
                        onChanged={handleChanged}
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {list.data.data.map((r) => (
              <div key={r.id} className="card overflow-hidden p-0">
                <details
                  className="group"
                  onToggle={(e) => setExpandedId(e.currentTarget.open ? r.id : null)}
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 hover:bg-[#F7F5EE] [&::-webkit-details-marker]:hidden">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[#302B27]">
                          {r.receiptNumber}
                        </span>
                        <span
                          className={`chip ${
                            r.status === 'VOID'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-[#E2DCC7] text-[#51463F]'
                          }`}
                        >
                          {r.status === 'VOID' ? 'Void' : 'Issued'}
                        </span>
                      </div>
                      <p className="truncate text-sm font-medium text-[#302B27]">
                        {r.memberName && r.memberName !== 'Walk-in' ? r.memberName : '-'}
                        {r.memberCode ? ` · ${r.memberCode}` : ''}
                      </p>
                      <p className="text-xs text-[#6E654E]">
                        {PAYMENT_LABEL[r.paymentMethod] ?? r.paymentMethod} ·{' '}
                        {r.createdByName || r.createdByUsername || '-'}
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
                        className="size-4 text-[#887E63] transition-transform group-open:rotate-180"
                      />
                    </div>
                  </summary>
                  {expandedId === r.id && (
                    <SavedReceiptDetail id={r.id} onChanged={handleChanged} />
                  )}
                </details>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#6E654E]">
            <span>
              Page {list.data.page} of {list.data.totalPages} · {list.data.total} receipt(s)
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
  onChanged,
}: {
  r: ReceiptSummary;
  isOpen: boolean;
  onToggle: () => void;
  onChanged: () => void;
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
            {r.createdByName || r.createdByUsername || '-'}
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
        <td className="px-4 py-3 whitespace-nowrap">
          <span
            className={`chip ${
              r.status === 'VOID' ? 'bg-red-100 text-red-800' : 'bg-[#E2DCC7] text-[#51463F]'
            }`}
          >
            {r.status === 'VOID' ? 'Void' : 'Issued'}
          </span>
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
          <td colSpan={9} className="p-0">
            <SavedReceiptDetail id={r.id} onChanged={onChanged} />
          </td>
        </tr>
      )}
    </>
  );
}

function SavedReceiptDetail({ id, onChanged }: { id: string; onChanged: () => void }) {
  const { isAdmin } = useAuth();
  const confirm = useConfirm();
  const [reloadKey, setReloadKey] = useState(0);
  const detail = useApi(() => api.getReceipt(id), `admin-receipt:${id}:${reloadKey}`);
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();

  if (detail.error) return <p className="alert m-4" role="alert">{detail.error}</p>;
  const r = detail.data;
  if (!r) return <p className="px-4 py-4 text-sm text-[#6E654E]">Loading receipt details…</p>;

  async function submitVoid(e: React.FormEvent) {
    e.preventDefault();
    if (reason.trim().length < 3) return setError('Enter a reason (at least 3 characters).');
    setError(undefined);
    await confirm({
      title: `Void receipt ${r!.receiptNumber}?`,
      description:
        'This permanently marks the receipt as VOID for audit records. It cannot be undone.',
      confirmLabel: 'Void receipt',
      tone: 'danger',
      successMessage: `Receipt ${r!.receiptNumber} voided.`,
      onConfirm: async () => {
        await api.voidReceipt(r!.id, reason.trim());
        setVoiding(false);
        setReason('');
        setReloadKey((n) => n + 1);
        onChanged();
      },
    });
  }

  return (
    <div className="grid gap-4 border-t border-[#DDD6C5] bg-[#F1F0E9]/60 p-4 lg:grid-cols-[minmax(0,1fr)_auto]">
      <div className="space-y-4">
        <div className="grid gap-2 rounded-lg border border-[#DDD6C5] bg-white p-3 text-xs sm:grid-cols-2">
          <div>
            <span className="text-[#6E654E]">Created by:</span>{' '}
            <strong className="text-[#302B27]">
              {r.createdByName || r.createdByUsername || '-'}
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
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6E654E]">Sections</dt>
                  <dd className="font-medium tabular-nums">{item.ptSections}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6E654E]">Duration</dt>
                  <dd className="font-medium">
                    {item.ptDurationMonths} {item.ptDurationMonths === 1 ? 'Month' : 'Months'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6E654E]">Rate per Section</dt>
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
              Correct &amp; reissue
            </Link>
          )}
          {isAdmin && r.status === 'ISSUED' && (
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
          <p className="text-sm text-[#51463F]">
            Replaced by <strong>{r.reissuedAs.receiptNumber}</strong>.
          </p>
        )}
        {r.voidReason && (
          <p className="text-sm text-red-800">Void reason: {r.voidReason}</p>
        )}

        {isAdmin && voiding && r.status === 'ISSUED' && (
          <form
            className="space-y-2 rounded-lg border border-red-200 bg-white p-3"
            onSubmit={submitVoid}
          >
            <label className="label" htmlFor={`void-reason-${r.id}`}>
              Reason for voiding *
            </label>
            <input
              id={`void-reason-${r.id}`}
              className="input"
              required
              minLength={3}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            {error && (
              <p className="alert" role="alert">
                {error}
              </p>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                className="btn w-full sm:w-auto"
                onClick={() => setVoiding(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn w-full border-red-700 bg-red-700 text-white hover:bg-red-800 sm:w-auto"
              >
                Continue
              </button>
            </div>
          </form>
        )}
      </div>

      <div className="preview-stage overflow-x-auto rounded-xl border border-[#DDD6C5] bg-stage p-3">
        <div className="receipt-sheet mx-auto w-fit" data-width={r.paperWidthMm ?? 100}>
          <BnbReceipt r={r} />
        </div>
      </div>
    </div>
  );
}

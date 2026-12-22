'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import { DetailSkeleton } from '@/components/skeletons';
import { api } from '@/lib/api/client';
import { formatDisplayPhone } from '@/lib/countries';
import { inr, receiptDate, receiptTime } from '@/lib/format';
import { useApi } from '@/lib/use-api';

type Tab = 'receipts' | 'activity';

export default function StaffDetailPage() {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <StaffDetailInner />
    </Suspense>
  );
}

function StaffDetailInner() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const { isAdmin } = useAuth();
  const [tab, setTab] = useState<Tab>('receipts');

  const detail = useApi(
    () => (isAdmin && id ? api.getStaff(id) : Promise.resolve(null)),
    isAdmin && id ? `staff-detail:${id}` : '',
  );

  if (!isAdmin) return null;
  if (detail.error) {
    return (
      <div className="alert space-y-2" role="alert">
        <p>{detail.error}</p>
        <Link href="/admin/staff" className="btn">
          Back to Staff
        </Link>
      </div>
    );
  }
  const s = detail.data;
  if (!s) return <DetailSkeleton />;

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <Link href="/admin/staff" className="text-xs font-medium text-[#6E654E] hover:underline">
          &larr; Back to Staff Management
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold text-[#302B27]">{s.fullName}</h1>
          <span className="chip bg-[#E2DCC7] font-mono text-xs text-[#51463F]">@{s.username}</span>
          <span
            className={`chip ${
              s.active ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
            }`}
          >
            {s.active ? 'Active' : 'Inactive'}
          </span>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card space-y-1">
          <p className="text-xs text-[#6E654E]">Mobile Number</p>
          <p className="text-sm font-semibold text-[#302B27]">{formatDisplayPhone(s.mobile)}</p>
        </div>
        <div className="card space-y-1">
          <p className="text-xs text-[#6E654E]">Created Date</p>
          <p className="text-sm font-semibold text-[#302B27]">{receiptDate(s.createdAt)}</p>
        </div>
        <div className="card space-y-1">
          <p className="text-xs text-[#6E654E]">Last Login</p>
          <p className="text-sm font-semibold text-[#302B27]">
            {s.lastLoginAt
              ? `${receiptDate(s.lastLoginAt)}, ${receiptTime(s.lastLoginAt)}`
              : 'Never'}
          </p>
        </div>
        <div className="card space-y-1">
          <p className="text-xs text-[#6E654E]">Receipts Created</p>
          <p className="text-sm font-semibold text-[#302B27]">{s.receiptCount}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5" role="tablist">
        {(
          [
            ['receipts', `Receipts (${s.receipts.length})`],
            ['activity', `Activity (${s.activity.length})`],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`min-h-9 rounded-lg border px-3 py-1.5 text-sm font-medium ${
              tab === key
                ? 'border-[#51463F] bg-[#51463F] text-white'
                : 'border-[#DDD6C5] bg-white text-[#51463F] hover:bg-[#F7F5EE]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'receipts' && (
        <section className="card p-0">
          {s.receipts.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-[#6E654E]">
              No receipts created by this staff member yet.
            </p>
          ) : (
            <ul className="divide-y divide-[#EEE9DC]">
              {s.receipts.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                  <div>
                    <p className="flex flex-wrap items-center gap-2 font-medium text-[#302B27]">
                      <Link
                        href={`/admin/receipts?q=${encodeURIComponent(r.receiptNumber)}`}
                        className="font-mono text-xs underline"
                      >
                        {r.receiptNumber}
                      </Link>
                      <span
                        className={`chip ${
                          r.status === 'VOID'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-[#E2DCC7] text-[#51463F]'
                        }`}
                      >
                        {r.status === 'VOID' ? 'Void' : 'Issued'}
                      </span>
                    </p>
                    <p className="text-xs text-[#6E654E]">
                      {r.memberName && r.memberName !== 'Walk-in' ? r.memberName : '-'} ·{' '}
                      {receiptDate(r.issuedAt)}, {receiptTime(r.issuedAt)}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums text-[#302B27]">
                    {inr(r.total)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tab === 'activity' && (
        <section className="card p-0">
          {s.activity.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-[#6E654E]">
              No activity recorded yet.
            </p>
          ) : (
            <ul className="divide-y divide-[#EEE9DC]">
              {s.activity.map((log) => (
                <li key={log.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <span className="chip mr-2 bg-[#E2DCC7] text-[11px] text-[#51463F]">
                      {log.action.replaceAll('_', ' ')}
                    </span>
                    <span className="text-[#302B27]">{log.summary}</span>
                  </div>
                  <span className="shrink-0 text-xs text-[#6E654E]">
                    {receiptDate(log.createdAt)}, {receiptTime(log.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

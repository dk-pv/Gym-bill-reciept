'use client';

import Link from 'next/link';
import { useAuth } from '@/components/auth-provider';
import { Icon } from '@/components/icon';
import { DetailSkeleton } from '@/components/skeletons';
import { api } from '@/lib/api/client';
import { inr, receiptDate, receiptTime } from '@/lib/format';
import { useApi } from '@/lib/use-api';

const PAYMENT_LABEL: Record<string, string> = {
  CASH: 'Cash',
  CARD: 'Card',
  UPI: 'UPI',
  BANK_TRANSFER: 'Bank Transfer',
};

export default function DashboardPage() {
  const { admin, loading: authLoading, openLogin } = useAuth();
  const dashboard = useApi(
    () => (admin ? api.getAdminDashboard() : Promise.resolve(null)),
    admin ? `dashboard:${admin.id}` : '',
  );

  if (authLoading) return <DetailSkeleton />;

  if (!admin) {
    return (
      <div className="card mx-auto max-w-md space-y-3 py-8 text-center">
        <h1 className="text-lg font-semibold text-[#302B27]">Dashboard</h1>
        <p className="text-sm text-[#6E654E]">Admin login required.</p>
        <button type="button" className="btn-primary" onClick={openLogin}>
          <Icon name="login" />
          Admin Login
        </button>
      </div>
    );
  }

  if (dashboard.error) {
    return (
      <div className="alert space-y-2" role="alert">
        <p>{dashboard.error}</p>
        <button type="button" className="btn" onClick={dashboard.reload}>
          Retry
        </button>
      </div>
    );
  }

  const d = dashboard.data;
  if (!d) return <DetailSkeleton />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#302B27]">Overview</h1>
          <p className="text-xs text-[#6E654E]">All billing totals and dates follow Asia/Kolkata (IST).</p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Link href="/" className="btn-primary flex-1 sm:flex-none">
            <Icon name="plus" />
            Create Receipt
          </Link>
          <Link href="/members" className="btn flex-1 sm:flex-none">
            <Icon name="member" />
            Members
          </Link>
          <Link href="/admin/receipts" className="btn flex-1 sm:flex-none">
            <Icon name="history" />
            All Receipts
          </Link>
        </div>
      </div>

      <section aria-label="Key metrics" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card space-y-1.5 border-l-4 border-l-[#B6A369]">
          <p className="text-xs font-medium uppercase tracking-wide text-[#6E654E]">Today&apos;s Revenue</p>
          <p className="text-2xl font-semibold tabular-nums text-[#302B27]">{inr(d.today.totalAmount)}</p>
          <p className="text-xs text-[#6E654E]">{d.today.receiptCount} issued receipt(s) today</p>
        </div>

        <div className="card space-y-1.5">
          <p className="text-xs font-medium uppercase tracking-wide text-[#6E654E]">Month Revenue</p>
          <p className="text-2xl font-semibold tabular-nums text-[#302B27]">{inr(d.month.totalAmount)}</p>
          <p className="text-xs text-[#6E654E]">{d.month.receiptCount} issued receipt(s) this month</p>
        </div>

        <div className="card space-y-1.5">
          <p className="text-xs font-medium uppercase tracking-wide text-[#6E654E]">Active Members</p>
          <p className="text-2xl font-semibold tabular-nums text-[#302B27]">{d.members.active}</p>
          <p className="text-xs text-[#6E654E]">{d.members.total} total registered</p>
        </div>

        <div className="card space-y-1.5">
          <p className="text-xs font-medium uppercase tracking-wide text-[#6E654E]">Expiring Soon</p>
          <p className="text-2xl font-semibold tabular-nums text-[#302B27]">{d.members.expiringSoon}</p>
          <p className="text-xs text-[#6E654E]">
            <Link href="/members" className="underline underline-offset-2 hover:text-[#302B27]">
              Next 7 days · View members
            </Link>
          </p>
        </div>
      </section>

      <section className="card overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DDD6C5] bg-[#E2DCC7]/35 px-4 py-3 sm:px-5">
          <h2 className="text-base font-semibold text-[#302B27]">Recent Saved Receipts</h2>
          <Link href="/admin/receipts" className="text-xs font-medium text-[#51463F] underline underline-offset-2">
            View all
          </Link>
        </div>

        {d.recentReceipts.length === 0 ? (
          <div className="space-y-2 px-4 py-8 text-center text-sm text-[#6E654E]">
            <p>No receipts saved yet.</p>
            <Link href="/" className="btn-primary px-3 py-1.5 text-xs">
              Create first receipt
            </Link>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#DDD6C5] bg-[#F1F0E9]/60 text-xs font-semibold text-[#51463F]">
                    <th className="px-4 py-2.5">Receipt</th>
                    <th className="px-4 py-2.5">Customer</th>
                    <th className="px-4 py-2.5">Amount</th>
                    <th className="px-4 py-2.5">Payment</th>
                    <th className="px-4 py-2.5">Created by</th>
                    <th className="px-4 py-2.5">Date &amp; Time (IST)</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEE9DC]">
                  {d.recentReceipts.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F7F5EE]">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-[#302B27]">
                        <Link href={`/admin/receipts?q=${encodeURIComponent(r.receiptNumber)}`} className="hover:underline">
                          {r.receiptNumber}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-medium text-[#302B27]">
                        {r.memberName && r.memberName !== 'Walk-in' ? r.memberName : '-'}
                        {r.memberCode && <span className="ml-1.5 text-xs text-[#6E654E]">({r.memberCode})</span>}
                      </td>
                      <td className="px-4 py-3 font-semibold tabular-nums text-[#302B27]">{inr(r.total)}</td>
                      <td className="px-4 py-3 text-xs text-[#51463F]">
                        {PAYMENT_LABEL[r.paymentMethod] ?? r.paymentMethod}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#51463F]">
                        {r.createdByName || r.createdByUsername || '-'}
                        {r.createdByRole ? ` (${r.createdByRole})` : ''}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#6E654E]">
                        {receiptDate(r.issuedAt)} · {receiptTime(r.issuedAt)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`chip ${
                            r.status === 'VOID' ? 'bg-red-100 text-red-800' : 'bg-[#E2DCC7] text-[#51463F]'
                          }`}
                        >
                          {r.status === 'VOID' ? 'Void' : 'Issued'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-[#EEE9DC] md:hidden">
              {d.recentReceipts.map((r) => (
                <li key={r.id} className="space-y-1 px-4 py-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href={`/admin/receipts?q=${encodeURIComponent(r.receiptNumber)}`}
                      className="font-mono text-xs font-semibold text-[#302B27] underline"
                    >
                      {r.receiptNumber}
                    </Link>
                    <span className="font-semibold tabular-nums text-[#302B27]">{inr(r.total)}</span>
                  </div>
                  <p className="font-medium text-[#302B27]">
                    {r.memberName && r.memberName !== 'Walk-in' ? r.memberName : '-'}
                    {r.memberCode ? ` · ${r.memberCode}` : ''}
                  </p>
                  <p className="text-xs text-[#6E654E]">
                    {PAYMENT_LABEL[r.paymentMethod] ?? r.paymentMethod} · {r.createdByName || r.createdByUsername || '-'} ·{' '}
                    {receiptDate(r.issuedAt)}, {receiptTime(r.issuedAt)}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

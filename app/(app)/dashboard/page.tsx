'use client';

import Link from 'next/link';
import { useAuth } from '@/components/auth-provider';
import { Icon } from '@/components/icon';
import { SavedReceiptsSection } from '@/components/saved-receipts-section';
import { DetailSkeleton } from '@/components/skeletons';
import { api } from '@/lib/api/client';
import { useApi } from '@/lib/use-api';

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

  const d = dashboard.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#302B27]">Dashboard</h1>
          <p className="text-xs text-[#6E654E]">
            All receipt counts and dates follow Asia/Kolkata (IST).
          </p>
        </div>
        <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <Link href="/" className="btn-primary min-h-10 sm:flex-none">
            <Icon name="plus" />
            Create Receipt
          </Link>
          <Link href="/members" className="btn min-h-10 sm:flex-none">
            <Icon name="member" />
            Members
          </Link>
          <Link href="/admin/staff" className="btn min-h-10 sm:flex-none">
            <Icon name="staff" />
            Manage Staff
          </Link>
        </div>
      </div>

      {dashboard.error ? (
        <div className="alert space-y-2" role="alert">
          <p>{dashboard.error}</p>
          <button type="button" className="btn" onClick={dashboard.reload}>
            Retry
          </button>
        </div>
      ) : (
        <section aria-label="Summary statistics" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="card space-y-1.5 border-l-4 border-l-[#B6A369]">
            <p className="text-[11px] font-medium tracking-wide text-[#6E654E] uppercase sm:text-xs">
              Total Receipts
            </p>
            <p className="text-2xl font-semibold tabular-nums text-[#302B27] sm:text-3xl">
              {d ? d.totalReceipts : '…'}
            </p>
            <p className="text-xs text-[#6E654E]">Issued receipts saved</p>
          </div>

          <div className="card space-y-1.5">
            <p className="text-[11px] font-medium tracking-wide text-[#6E654E] uppercase sm:text-xs">
              Active Staff
            </p>
            <p className="text-2xl font-semibold tabular-nums text-[#302B27] sm:text-3xl">
              {d ? d.activeStaff : '…'}
            </p>
            <p className="text-xs text-[#6E654E]">
              <Link href="/admin/staff" className="underline underline-offset-2 hover:text-[#302B27]">
                View staff
              </Link>
            </p>
          </div>

          <div className="card space-y-1.5">
            <p className="text-[11px] font-medium tracking-wide text-[#6E654E] uppercase sm:text-xs">
              This Month&apos;s Receipts
            </p>
            <p className="text-2xl font-semibold tabular-nums text-[#302B27] sm:text-3xl">
              {d ? d.thisMonthReceipts : '…'}
            </p>
            <p className="text-xs text-[#6E654E]">Current calendar month</p>
          </div>

          <div className="card space-y-1.5">
            <p className="text-[11px] font-medium tracking-wide text-[#6E654E] uppercase sm:text-xs">
              Last Month&apos;s Receipts
            </p>
            <p className="text-2xl font-semibold tabular-nums text-[#302B27] sm:text-3xl">
              {d ? d.lastMonthReceipts : '…'}
            </p>
            <p className="text-xs text-[#6E654E]">Previous calendar month</p>
          </div>
        </section>
      )}

      <SavedReceiptsSection onReceiptsChanged={dashboard.reload} />
    </div>
  );
}

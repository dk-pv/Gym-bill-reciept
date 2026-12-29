'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { useAuth } from '@/components/auth-provider';
import { Icon } from '@/components/icon';
import { SavedReceiptsSection } from '@/components/saved-receipts-section';
import { DashboardSkeleton, UpdatingIndicator } from '@/components/skeletons';
import { api } from '@/lib/api/client';
import { perfMark, perfMeasure } from '@/lib/perf';
import { useApi } from '@/lib/use-api';

export default function DashboardPage() {
  const { admin, loading: authLoading, openLogin } = useAuth();
  const dashboard = useApi(
    (signal) => (admin ? api.getAdminDashboard({ signal }) : Promise.resolve(null)),
    admin ? `dashboard:${admin.id}` : '',
  );
  const measuredRef = useRef(false);

  useEffect(() => {
    if (dashboard.data && !measuredRef.current) {
      measuredRef.current = true;
      perfMark('app-first-usable');
      perfMeasure('login-to-dashboard-usable', 'login-submit', 'app-first-usable');
      perfMeasure('init-to-dashboard-usable', 'app-init', 'app-first-usable');
    }
  }, [dashboard.data]);

  if (authLoading) return <DashboardSkeleton />;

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
        <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          {dashboard.loading && d && <UpdatingIndicator label="Refreshing…" />}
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
        <section aria-label="Summary statistics" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="card space-y-1.5 border-l-4 border-l-[#B6A369]">
            <p className="text-xs font-medium tracking-wide text-[#6E654E] uppercase">
              Total Receipts
            </p>
            <div className="flex min-h-9 items-center">
              {d ? (
                <p className="text-3xl font-semibold tabular-nums text-[#302B27]">
                  {d.totalReceipts}
                </p>
              ) : (
                <div className="skeleton h-8 w-16" aria-label="Loading" />
              )}
            </div>
            <p className="text-xs text-[#6E654E]">Saved receipts</p>
          </div>

          <div className="card space-y-1.5">
            <p className="text-xs font-medium tracking-wide text-[#6E654E] uppercase">
              Active Staff
            </p>
            <div className="flex min-h-9 items-center">
              {d ? (
                <p className="text-3xl font-semibold tabular-nums text-[#302B27]">
                  {d.activeStaff}
                </p>
              ) : (
                <div className="skeleton h-8 w-12" aria-label="Loading" />
              )}
            </div>
            <p className="text-xs text-[#6E654E]">
              <Link href="/admin/staff" className="underline underline-offset-2 hover:text-[#302B27]">
                View staff
              </Link>
            </p>
          </div>

          <div className="card space-y-1.5">
            <p className="text-xs font-medium tracking-wide text-[#6E654E] uppercase">
              Active Members
            </p>
            <div className="flex min-h-9 items-center">
              {d ? (
                <p className="text-3xl font-semibold tabular-nums text-[#302B27]">
                  {d.activeMembers}
                </p>
              ) : (
                <div className="skeleton h-8 w-16" aria-label="Loading" />
              )}
            </div>
            <p className="text-xs text-[#6E654E]">Currently active memberships</p>
          </div>

          <Link
            href="/members?filter=expiring-soon"
            className="card group block space-y-1.5 transition-colors hover:border-[#B6A369] hover:bg-[#E2DCC7]/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B6A369]"
            aria-label={
              d
                ? `Expiring Soon: ${d.expiringSoon} member(s). View expiring members.`
                : 'Expiring Soon. View expiring members.'
            }
          >
            <p className="flex items-center justify-between gap-2 text-xs font-medium tracking-wide text-[#6E654E] uppercase">
              <span>Expiring Soon</span>
              <span
                className="text-[#887E63] transition-transform group-hover:translate-x-0.5 group-hover:text-[#51463F]"
                aria-hidden="true"
              >
                &rarr;
              </span>
            </p>
            <div className="flex min-h-9 items-center">
              {d ? (
                <p className="text-3xl font-semibold tabular-nums text-[#302B27]">
                  {d.expiringSoon}
                </p>
              ) : (
                <div className="skeleton h-8 w-12" aria-label="Loading" />
              )}
            </div>
            <p className="text-xs text-[#51463F] underline decoration-[#C9BD96] underline-offset-2 group-hover:decoration-[#51463F]">
              Next 7 days · View list
            </p>
          </Link>
        </section>
      )}

      <SavedReceiptsSection onReceiptsChanged={dashboard.reload} />
    </div>
  );
}

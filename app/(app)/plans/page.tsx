'use client';

import { MembershipPlansManager } from '@/components/admin-plan-member-forms';
import { useAuth } from '@/components/auth-provider';
import { Icon } from '@/components/icon';
import { PlanTableSkeleton } from '@/components/skeletons';

export default function MembershipPlansPage() {
  const { admin, loading: authLoading, openLogin } = useAuth();

  if (authLoading) return <div className="card"><PlanTableSkeleton /></div>;

  if (!admin) {
    return (
      <div className="card mx-auto max-w-md space-y-3 py-8 text-center">
        <h1 className="text-lg font-semibold text-[#302B27]">Membership Plans</h1>
        <p className="text-sm text-[#6E654E]">Admin login required.</p>
        <button type="button" className="btn-primary" onClick={openLogin}>
          <Icon name="login" />
          Admin Login
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-[#302B27]">Membership Plans</h1>
        <p className="text-xs text-[#6E654E]">
          Price or duration updates apply to future receipts only; historical receipts retain their billed totals.
        </p>
      </div>
      <div className="card">
        <MembershipPlansManager />
      </div>
    </div>
  );
}

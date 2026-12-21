'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import { useConfirm } from '@/components/confirm-provider';
import { Icon } from '@/components/icon';
import { ListSkeleton } from '@/components/skeletons';

const MemberFormModal = dynamic(
  () => import('@/components/member-form-modal').then((m) => m.MemberFormModal),
  { ssr: false },
);
const RenewMemberModal = dynamic(
  () => import('@/components/member-form-modal').then((m) => m.RenewMemberModal),
  { ssr: false },
);
import { useToast } from '@/components/toast-provider';
import { api } from '@/lib/api/client';
import type { Member, MemberStatus } from '@/lib/api/types';
import { formatDisplayPhone } from '@/lib/countries';
import { receiptDay } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { useDebounced } from '@/lib/use-debounced';

const STATUS_STYLE: Record<MemberStatus, string> = {
  ACTIVE: 'bg-emerald-100 text-emerald-800',
  INACTIVE: 'bg-slate-100 text-slate-700',
  EXPIRED: 'bg-amber-100 text-amber-900',
  ARCHIVED: 'bg-red-100 text-red-800',
};

const STATUS_LABEL: Record<MemberStatus, string> = {
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
  EXPIRED: 'Expired',
  ARCHIVED: 'Archived',
};

export default function MembersPage() {
  const { admin, loading: authLoading, openLogin } = useAuth();
  const confirm = useConfirm();
  const toast = useToast();

  const [q, setQ] = useState('');
  const [membershipPlanId, setMembershipPlanId] = useState('');
  const [status, setStatus] = useState<MemberStatus | ''>('');
  const [registeredFrom, setRegisteredFrom] = useState('');
  const [registeredTo, setRegisteredTo] = useState('');
  const [expiryFrom, setExpiryFrom] = useState('');
  const [expiryTo, setExpiryTo] = useState('');
  const [showDateFilters, setShowDateFilters] = useState(false);
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);

  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [renewing, setRenewing] = useState<Member | null>(null);

  const plans = useApi(() => (admin ? api.listAdminPlans(true, true) : Promise.resolve([])), `mem-plans:${!!admin}`);
  const debouncedQ = useDebounced(q.trim(), 250);
  const queryKey = admin
    ? JSON.stringify({
        q: debouncedQ,
        membershipPlanId,
        status,
        registeredFrom,
        registeredTo,
        expiryFrom,
        expiryTo,
        page,
        refreshKey,
      })
    : '';

  const list = useApi(
    () =>
      admin
        ? api.listMembers({
            page,
            pageSize: 20,
            q: debouncedQ || undefined,
            membershipPlanId: membershipPlanId || undefined,
            status: status || undefined,
            registeredFrom: registeredFrom || undefined,
            registeredTo: registeredTo || undefined,
            expiryFrom: expiryFrom || undefined,
            expiryTo: expiryTo || undefined,
          })
        : Promise.resolve(null),
    queryKey,
  );

  if (authLoading) return <p className="text-sm text-slate-500">Loading…</p>;

  if (!admin) {
    return (
      <div className="card mx-auto max-w-md space-y-3 py-8 text-center">
        <h1 className="text-lg font-semibold">Members</h1>
        <p className="text-sm text-slate-600">Admin login required.</p>
        <button type="button" className="btn-primary" onClick={openLogin}>
          <Icon name="login" />
          Admin Login
        </button>
      </div>
    );
  }

  const hasFilters = !!(
    q ||
    membershipPlanId ||
    status ||
    registeredFrom ||
    registeredTo ||
    expiryFrom ||
    expiryTo
  );

  const clearFilters = () => {
    setQ('');
    setMembershipPlanId('');
    setStatus('');
    setRegisteredFrom('');
    setRegisteredTo('');
    setExpiryFrom('');
    setExpiryTo('');
    setPage(1);
  };

  async function archiveMember(m: Member) {
    await confirm({
      title: `Archive ${m.name}?`,
      description: `Archived members (${m.memberCode}) stay in the database and preserve all historical receipts.`,
      confirmLabel: 'Archive member',
      tone: 'danger',
      successMessage: `${m.name} archived.`,
      onConfirm: async () => {
        await api.archiveMember(m.id);
        setRefreshKey((n) => n + 1);
      },
    });
  }

  async function restoreMember(m: Member) {
    try {
      await api.restoreMember(m.id);
      toast.success(`${m.name} restored.`);
      setRefreshKey((n) => n + 1);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Unable to restore member.');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Members</h1>
        <button type="button" className="btn-primary w-full sm:w-auto" onClick={() => setCreateOpen(true)}>
          <Icon name="plus" />
          Add New Member
        </button>
      </div>

      <div className="card space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="mem-search">Search</label>
            <div className="relative">
              <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
              <input
                id="mem-search"
                className="input pl-9"
                placeholder="Name, Member ID, mobile…"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="mem-filter-plan">Membership plan</label>
            <select
              id="mem-filter-plan"
              className="input"
              value={membershipPlanId}
              onChange={(e) => {
                setMembershipPlanId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All plans</option>
              {(plans.data ?? []).map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="mem-filter-status">Status</label>
            <select
              id="mem-filter-status"
              className="input"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as MemberStatus | '');
                setPage(1);
              }}
            >
              <option value="">Active / Inactive / Expired</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
              <option value="EXPIRED">Expired</option>
              <option value="ARCHIVED">Archived</option>
            </select>
          </div>
        </div>

        {showDateFilters && (
          <div className="grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="label" htmlFor="mem-reg-from">Registered from</label>
              <input id="mem-reg-from" type="date" className="input" value={registeredFrom} onChange={(e) => { setRegisteredFrom(e.target.value); setPage(1); }} />
            </div>
            <div>
              <label className="label" htmlFor="mem-reg-to">Registered to</label>
              <input id="mem-reg-to" type="date" className="input" value={registeredTo} onChange={(e) => { setRegisteredTo(e.target.value); setPage(1); }} />
            </div>
            <div>
              <label className="label" htmlFor="mem-exp-from">Expiry from</label>
              <input id="mem-exp-from" type="date" className="input" value={expiryFrom} onChange={(e) => { setExpiryFrom(e.target.value); setPage(1); }} />
            </div>
            <div>
              <label className="label" htmlFor="mem-exp-to">Expiry to</label>
              <input id="mem-exp-to" type="date" className="input" value={expiryTo} onChange={(e) => { setExpiryTo(e.target.value); setPage(1); }} />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            className="text-xs font-medium text-slate-600 underline hover:text-slate-900"
            onClick={() => setShowDateFilters((v) => !v)}
          >
            {showDateFilters ? 'Hide date filters' : 'Filter by registration / expiry dates'}
          </button>
          {hasFilters && (
            <button type="button" className="btn px-2.5 py-1.5 text-xs" onClick={clearFilters}>
              Clear filters
            </button>
          )}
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
        <div className="card space-y-2 py-8 text-center text-sm text-slate-500">
          <p>{hasFilters ? 'No matching members found.' : 'No members yet.'}</p>
          {hasFilters ? (
            <button type="button" className="btn px-3 py-1.5 text-xs" onClick={clearFilters}>
              Clear filters
            </button>
          ) : (
            <button type="button" className="btn-primary px-3 py-1.5 text-xs" onClick={() => setCreateOpen(true)}>
              Add first member
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Desktop / Tablet table */}
          <div className="card hidden overflow-x-auto p-0 md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Member ID</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Mobile</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Start</th>
                  <th className="px-4 py-3">Expiry</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.data.data.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                      <Link className="hover:underline" href={`/members/${m.id}`}>
                        {m.memberCode}
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{m.name}</td>
                    <td className="px-4 py-3 text-slate-600">{formatDisplayPhone(m.mobile)}</td>
                    <td className="px-4 py-3 text-slate-700">{m.membershipPlan?.name ?? m.membershipPlanName ?? '-'}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {m.membershipStartDate ? receiptDay(m.membershipStartDate) : '-'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {m.membershipExpiryDate ? receiptDay(m.membershipExpiryDate) : '-'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`chip ${STATUS_STYLE[m.status]}`}>{STATUS_LABEL[m.status]}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Link className="btn min-h-8 px-2.5 py-1 text-xs" href={`/members/${m.id}`}>View</Link>
                        <button type="button" className="btn min-h-8 px-2.5 py-1 text-xs" onClick={() => setEditing(m)}>
                          Edit
                        </button>
                        {m.status !== 'ARCHIVED' ? (
                          <>
                            <Link className="btn-primary min-h-8 px-2.5 py-1 text-xs" href={`/?memberId=${m.id}`}>
                              Receipt
                            </Link>
                            <button type="button" className="btn min-h-8 px-2.5 py-1 text-xs" onClick={() => setRenewing(m)}>
                              Renew
                            </button>
                            <button type="button" className="btn min-h-8 px-2.5 py-1 text-xs text-red-700" onClick={() => void archiveMember(m)}>
                              Archive
                            </button>
                          </>
                        ) : (
                          <button type="button" className="btn min-h-8 px-2.5 py-1 text-xs" onClick={() => void restoreMember(m)}>
                            Restore
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {list.data.data.map((m) => (
              <div key={m.id} className="card space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/members/${m.id}`} className="font-mono text-xs font-semibold text-slate-600 underline">
                      {m.memberCode}
                    </Link>
                    <h2 className="truncate text-base font-semibold text-slate-900">{m.name}</h2>
                    {m.mobile && <p className="text-xs text-slate-600">{formatDisplayPhone(m.mobile)}</p>}
                  </div>
                  <span className={`chip shrink-0 ${STATUS_STYLE[m.status]}`}>{STATUS_LABEL[m.status]}</span>
                </div>
                <dl className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-2 text-xs">
                  <div>
                    <dt className="text-slate-500">Plan</dt>
                    <dd className="font-medium text-slate-800">{m.membershipPlan?.name ?? m.membershipPlanName ?? '-'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Valid thru</dt>
                    <dd className="font-medium text-slate-800">
                      {m.membershipExpiryDate ? receiptDay(m.membershipExpiryDate) : '-'}
                    </dd>
                  </div>
                </dl>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Link className="btn text-xs" href={`/members/${m.id}`}>View</Link>
                  <button type="button" className="btn text-xs" onClick={() => setEditing(m)}>Edit</button>
                  {m.status !== 'ARCHIVED' ? (
                    <>
                      <Link className="btn-primary text-xs" href={`/?memberId=${m.id}`}>Create receipt</Link>
                      <button type="button" className="btn text-xs" onClick={() => setRenewing(m)}>Renew</button>
                      <button type="button" className="btn col-span-2 text-xs text-red-700" onClick={() => void archiveMember(m)}>
                        Archive member
                      </button>
                    </>
                  ) : (
                    <button type="button" className="btn col-span-2 text-xs" onClick={() => void restoreMember(m)}>
                      Restore member
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
            <span>
              Page {list.data.page} of {list.data.totalPages} · {list.data.total} member(s)
            </span>
            <div className="flex gap-2">
              <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Previous
              </button>
              <button type="button" className="btn" disabled={page >= list.data.totalPages} onClick={() => setPage((p) => p + 1)}>
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      <MemberFormModal
        open={createOpen || !!editing}
        member={editing}
        onSaved={() => {
          setCreateOpen(false);
          setEditing(null);
          setRefreshKey((n) => n + 1);
        }}
        onClose={() => {
          setCreateOpen(false);
          setEditing(null);
        }}
      />
      <RenewMemberModal
        member={renewing}
        onRenewed={() => {
          setRenewing(null);
          setRefreshKey((n) => n + 1);
        }}
        onClose={() => setRenewing(null)}
      />
    </div>
  );
}

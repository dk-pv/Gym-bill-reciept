'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import { useConfirm } from '@/components/confirm-provider';
import { Icon } from '@/components/icon';
import { DetailSkeleton } from '@/components/skeletons';

const MemberFormModal = dynamic(
  () => import('@/components/member-form-modal').then((m) => m.MemberFormModal),
  { ssr: false },
);
const RenewMemberModal = dynamic(
  () => import('@/components/member-form-modal').then((m) => m.RenewMemberModal),
  { ssr: false },
);
import { useToast } from '@/components/toast-provider';
import { api, errorMessage } from '@/lib/api/client';
import type { MemberStatus, MembershipPeriodStatus } from '@/lib/api/types';
import { formatDisplayPhone } from '@/lib/countries';
import { inr, receiptDate, receiptDay, receiptTime } from '@/lib/format';
import { useApi } from '@/lib/use-api';

const STATUS_STYLE: Record<MemberStatus, string> = {
  ACTIVE: 'bg-emerald-100 text-emerald-800',
  INACTIVE: 'bg-slate-100 text-slate-700',
  EXPIRED: 'bg-amber-100 text-amber-900',
  ARCHIVED: 'bg-red-100 text-red-800',
};

const PERIOD_STATUS_STYLE: Record<MembershipPeriodStatus, string> = {
  ACTIVE: 'bg-emerald-100 text-emerald-800',
  UPCOMING: 'bg-[#E2DCC7] text-[#51463F]',
  EXPIRED: 'bg-amber-100 text-amber-900',
  CANCELLED: 'bg-slate-100 text-slate-600',
};

type Tab = 'profile' | 'history' | 'receipts';

export default function MemberDetailPage() {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <MemberDetailInner />
    </Suspense>
  );
}

function MemberDetailInner() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const { admin, loading: authLoading, openLogin } = useAuth();
  const confirm = useConfirm();
  const toast = useToast();

  const [tab, setTab] = useState<Tab>('profile');
  const [refreshKey, setRefreshKey] = useState(0);
  const [editOpen, setEditOpen] = useState(false);
  const [renewOpen, setRenewOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const detail = useApi(
    () => (admin && id ? api.getMember(id) : Promise.resolve(null)),
    admin && id ? `member:${id}:${refreshKey}` : '',
  );

  if (authLoading) return <p className="text-sm text-slate-500">Loading…</p>;

  if (!admin) {
    return (
      <div className="card mx-auto max-w-md space-y-3 py-8 text-center">
        <h1 className="text-lg font-semibold">Member Details</h1>
        <p className="text-sm text-slate-600">Admin login required.</p>
        <button type="button" className="btn-primary" onClick={openLogin}>
          <Icon name="login" />
          Admin Login
        </button>
      </div>
    );
  }

  if (detail.error) {
    return (
      <div className="alert space-y-2" role="alert">
        <p>{detail.error}</p>
        <div className="flex gap-2">
          <button type="button" className="btn" onClick={detail.reload}>Retry</button>
          <Link className="btn" href="/members">Back to Members</Link>
        </div>
      </div>
    );
  }

  const m = detail.data;
  if (!m) return <DetailSkeleton />;

  async function archive() {
    await confirm({
      title: `Archive ${m!.name}?`,
      description: `Archived members (${m!.memberCode}) retain all historical receipts and membership records.`,
      confirmLabel: 'Archive member',
      tone: 'danger',
      successMessage: `${m!.name} archived.`,
      onConfirm: async () => {
        await api.archiveMember(m!.id);
        setRefreshKey((n) => n + 1);
      },
    });
  }

  async function restore() {
    if (restoring) return;
    setRestoring(true);
    try {
      await api.restoreMember(m!.id);
      toast.success(`${m!.name} restored.`);
      setRefreshKey((n) => n + 1);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setRestoring(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link href="/members" className="text-xs font-medium text-slate-500 hover:underline">
            &larr; Back to Members
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-900">{m.name}</h1>
            <span className="chip bg-slate-100 font-mono text-xs text-slate-700">{m.memberCode}</span>
            <span className={`chip ${STATUS_STYLE[m.status]}`}>{m.status}</span>
          </div>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <button type="button" className="btn w-full sm:w-auto" onClick={() => setEditOpen(true)}>
            Edit
          </button>
          {m.status !== 'ARCHIVED' ? (
            <>
              <button type="button" className="btn w-full sm:w-auto" onClick={() => setRenewOpen(true)}>
                Renew membership
              </button>
              <Link className="btn-primary w-full sm:w-auto" href={`/?memberId=${m.id}`}>
                Create receipt
              </Link>
              <button type="button" className="btn w-full text-red-700 sm:w-auto" onClick={() => void archive()}>
                Archive
              </button>
            </>
          ) : (
            <button type="button" className="btn w-full sm:w-auto" disabled={restoring} onClick={() => void restore()}>
              {restoring ? 'Restoring…' : 'Restore'}
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card space-y-1">
          <p className="text-xs text-slate-500">Current plan</p>
          <p className="text-base font-semibold text-slate-900">
            {m.membershipPlan?.name ?? m.membershipPlanName ?? 'None'}
          </p>
        </div>
        <div className="card space-y-1">
          <p className="text-xs text-slate-500">Start date</p>
          <p className="text-base font-semibold text-slate-900">
            {m.membershipStartDate ? receiptDay(m.membershipStartDate) : '-'}
          </p>
        </div>
        <div className="card space-y-1">
          <p className="text-xs text-slate-500">Valid thru</p>
          <p className="text-base font-semibold text-slate-900">
            {m.membershipExpiryDate ? receiptDay(m.membershipExpiryDate) : '-'}
          </p>
        </div>
        <div className="card space-y-1">
          <p className="text-xs text-slate-500">Saved receipts</p>
          <p className="text-base font-semibold text-slate-900">{m.receipts.length}</p>
        </div>
      </div>

      {m.upcomingMemberships && m.upcomingMemberships.length > 0 && (
        <section className="card space-y-2">
          <h2 className="text-sm font-semibold text-[#302B27]">
            Upcoming Memberships ({m.upcomingMemberships.length})
          </h2>
          <ul className="divide-y divide-[#EEE9DC] text-sm">
            {m.upcomingMemberships.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <p className="font-medium text-[#302B27]">{u.planName}</p>
                  <p className="text-xs text-[#6E654E]">
                    {receiptDay(u.startDate)} → {receiptDay(u.expiryDate)}
                  </p>
                </div>
                <span className={`chip text-[11px] ${PERIOD_STATUS_STYLE[u.status]}`}>
                  {u.status}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap gap-1.5" role="tablist">
        {(
          [
            ['profile', 'Profile'],
            ['history', `Membership history (${m.history.length})`],
            ['receipts', `Receipt history (${m.receipts.length})`],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`min-h-9 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
              tab === key
                ? 'border-ink bg-ink text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <section className="card">
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-slate-500">Member ID</dt>
              <dd className="mt-0.5 font-mono font-semibold text-slate-900">{m.memberCode}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Registered on</dt>
              <dd className="mt-0.5 text-slate-800">{receiptDate(m.createdAt)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">WhatsApp Number</dt>
              <dd className="mt-0.5 text-slate-800">{formatDisplayPhone(m.mobile)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Email address</dt>
              <dd className="mt-0.5 break-all text-slate-800">{m.email ?? '-'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Gender</dt>
              <dd className="mt-0.5 text-slate-800">{m.gender ? m.gender.replaceAll('_', ' ') : '-'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Date of birth</dt>
              <dd className="mt-0.5 text-slate-800">{m.dateOfBirth ? receiptDay(m.dateOfBirth) : '-'}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs font-medium text-slate-500">Address</dt>
              <dd className="mt-0.5 text-slate-800">{m.address ?? '-'}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs font-medium text-slate-500">Notes</dt>
              <dd className="mt-0.5 whitespace-pre-line text-slate-800">{m.notes ?? '-'}</dd>
            </div>
          </dl>
        </section>
      )}

      {tab === 'history' && (
        <section className="card p-0">
          {m.history.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-slate-500">No membership history yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {m.history.map((h) => (
                <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5 font-medium text-slate-900">
                      <span>{h.planName}</span>
                      {h.status && (
                        <span className={`chip text-[11px] ${PERIOD_STATUS_STYLE[h.status]}`}>
                          {h.status}
                        </span>
                      )}
                      <span className="chip bg-slate-100 text-[11px] text-slate-700">{h.eventType}</span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {h.startDate ? receiptDay(h.startDate) : '-'} &rarr; {h.expiryDate ? receiptDay(h.expiryDate) : '-'}
                      {' · Purchased '}
                      {receiptDate(h.createdAt)}
                      {h.notes ? ` · ${h.notes}` : ''}
                    </p>
                  </div>
                  <div className="text-right text-xs">
                    {h.priceCharged !== null && <p className="font-semibold text-slate-900">{inr(h.priceCharged)}</p>}
                    {h.receipt ? (
                      <Link
                        className="underline text-[#51463F]"
                        href={`/dashboard?q=${encodeURIComponent(h.receipt.receiptNumber)}`}
                      >
                        {h.receipt.receiptNumber}
                      </Link>
                    ) : (
                      <span className="text-slate-400">{receiptDate(h.createdAt)}</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tab === 'receipts' && (
        <section className="card p-0">
          {m.receipts.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-slate-500">No receipts yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {m.receipts.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                  <div>
                    <p className="font-medium text-slate-900">{r.receiptNumber}</p>
                    <p className="text-xs text-[#6E654E]">
                      {receiptDate(r.issuedAt)}, {receiptTime(r.issuedAt)} · {r.paymentMethod}
                      {r.createdByName ? ` · ${r.createdByName}` : ''}
                      {r.membershipType ? ` · ${r.membershipType}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold tabular-nums">{inr(r.total)}</span>
                    {!r.reissuedAs && (
                      <Link className="btn min-h-8 whitespace-nowrap px-2.5 py-1 text-xs" href={`/?reissue=${r.id}`}>
                        Edit &amp; Reissue
                      </Link>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <MemberFormModal
        open={editOpen}
        member={m}
        onSaved={() => {
          setEditOpen(false);
          setRefreshKey((n) => n + 1);
        }}
        onClose={() => setEditOpen(false)}
      />
      <RenewMemberModal
        member={renewOpen ? m : null}
        onRenewed={() => {
          setRenewOpen(false);
          setRefreshKey((n) => n + 1);
        }}
        onClose={() => setRenewOpen(false)}
      />
    </div>
  );
}

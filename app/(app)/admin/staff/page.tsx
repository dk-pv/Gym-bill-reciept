'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import { useConfirm } from '@/components/confirm-provider';
import { CountryCodePhoneInput } from '@/components/country-code-phone-input';
import { Icon } from '@/components/icon';
import { NumericInput } from '@/components/numeric-input';
import { StaffListSkeleton, UpdatingIndicator } from '@/components/skeletons';
import { useToast } from '@/components/toast-provider';
import { api, errorMessage } from '@/lib/api/client';
import type { StaffMember } from '@/lib/api/types';
import { formatDisplayPhone, validateInternationalPhone } from '@/lib/countries';
import { ptMoney, receiptDate, receiptTime } from '@/lib/format';
import { validateDecimalInput } from '@/lib/numeric';
import {
  PASSWORD_HINT,
  STRONG_PASSWORD_MESSAGE,
  STRONG_PASSWORD_PATTERN,
} from '@/lib/password';
import { useApi } from '@/lib/use-api';
import { useDebounced } from '@/lib/use-debounced';

export default function StaffManagementPage() {
  const { isAdmin, loading: authLoading } = useAuth();
  const confirm = useConfirm();
  const toast = useToast();

  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [resetTarget, setResetTarget] = useState<StaffMember | null>(null);

  const debouncedQ = useDebounced(q.trim(), 250);
  const list = useApi(
    (signal) =>
      isAdmin
        ? api.listStaff({ q: debouncedQ || undefined, page, pageSize: 20 }, { signal })
        : Promise.resolve(null),
    isAdmin ? `staff:${debouncedQ}:${page}:${refreshKey}` : '',
  );

  if (authLoading) return <StaffListSkeleton />;
  if (!isAdmin) return null;

  async function toggleStatus(staff: StaffMember) {
    if (staff.active) {
      await confirm({
        title: `Deactivate ${staff.fullName}?`,
        description:
          'Active sessions for this staff member will be revoked immediately and they will no longer be able to log in.',
        confirmLabel: 'Deactivate',
        tone: 'danger',
        successMessage: `${staff.fullName} deactivated.`,
        onConfirm: async () => {
          await api.deactivateStaff(staff.id);
          setRefreshKey((n) => n + 1);
        },
      });
      return;
    }
    try {
      await api.activateStaff(staff.id);
      toast.success(`${staff.fullName} activated.`);
      setRefreshKey((n) => n + 1);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#302B27]">Staff Management</h1>
          <p className="text-xs text-[#6E654E]">
            Create and manage billing staff accounts. Role is always STAFF.
          </p>
        </div>
        <button
          type="button"
          className="btn-primary w-full sm:w-auto"
          onClick={() => setCreateOpen(true)}
        >
          <Icon name="plus" />
          Add Staff
        </button>
      </div>

      <div className="card">
        <label className="label" htmlFor="staff-search">
          Search staff
        </label>
        <div className="relative max-w-md">
          <Icon
            name="search"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#887E63]"
          />
          <input
            id="staff-search"
            className="input pl-9"
            placeholder="Name, email, or mobile…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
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
        <StaffListSkeleton />
      ) : list.data.data.length === 0 ? (
        <div className="card space-y-2 py-8 text-center text-sm text-[#6E654E]">
          <p>{debouncedQ ? 'No matching staff found.' : 'No staff accounts yet.'}</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="card hidden overflow-hidden p-0 lg:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#DDD6C5] bg-[#E2DCC7]/40 text-xs font-semibold text-[#51463F]">
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Mobile Number</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">PT</th>
                    <th className="px-4 py-3">Created</th>
                    <th className="px-4 py-3">Last Login</th>
                    <th className="px-4 py-3 text-right">Receipts</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEE9DC]">
                  {list.data.data.map((s) => (
                    <tr key={s.id} className="hover:bg-[#F7F5EE]">
                      <td className="px-4 py-3 font-medium text-[#302B27]">
                        <Link href={`/admin/staff/${s.id}`} className="hover:underline">
                          {s.fullName}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#51463F]">
                        {s.email ?? '-'}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#51463F]">
                        {formatDisplayPhone(s.mobile)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`chip ${
                            s.active
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-red-100 text-red-800'
                          }`}
                        >
                          {s.active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        {s.ptEnabled ? (
                          <span className="chip bg-[#E2DCC7] text-[#302B27] tabular-nums">
                            {ptMoney(s.ptRatePerSession)}/session
                          </span>
                        ) : (
                          <span className="text-[#887E63]">Off</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#6E654E]">
                        {receiptDate(s.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#6E654E]">
                        {s.lastLoginAt
                          ? `${receiptDate(s.lastLoginAt)}, ${receiptTime(s.lastLoginAt)}`
                          : 'Never'}
                      </td>
                      <td className="px-4 py-3 text-right text-xs font-semibold tabular-nums text-[#302B27]">
                        {s.receiptCount}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Link
                            href={`/admin/staff/${s.id}`}
                            className="btn min-h-8 px-2.5 py-1 text-xs"
                          >
                            View
                          </Link>
                          <button
                            type="button"
                            className="btn min-h-8 px-2.5 py-1 text-xs"
                            onClick={() => setEditing(s)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn min-h-8 px-2.5 py-1 text-xs"
                            onClick={() => setResetTarget(s)}
                          >
                            Reset password
                          </button>
                          <button
                            type="button"
                            className={`btn min-h-8 px-2.5 py-1 text-xs ${
                              s.active ? 'text-red-700' : 'text-emerald-800'
                            }`}
                            onClick={() => void toggleStatus(s)}
                          >
                            {s.active ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-3 lg:hidden">
            {list.data.data.map((s) => (
              <div key={s.id} className="card space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`/admin/staff/${s.id}`}
                      className="block truncate text-base font-semibold text-[#302B27] hover:underline"
                    >
                      {s.fullName}
                    </Link>
                    <p className="truncate text-xs text-[#6E654E]">{s.email ?? '-'}</p>
                    {s.mobile && (
                      <p className="text-xs text-[#51463F]">
                        {formatDisplayPhone(s.mobile)}
                      </p>
                    )}
                  </div>
                  <span
                    className={`chip shrink-0 ${
                      s.active
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {s.active ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <dl className="grid grid-cols-2 gap-2 border-t border-[#EEE9DC] pt-2 text-xs">
                  <div>
                    <dt className="text-[#6E654E]">Receipts</dt>
                    <dd className="font-semibold text-[#302B27]">{s.receiptCount}</dd>
                  </div>
                  <div>
                    <dt className="text-[#6E654E]">Last Login</dt>
                    <dd className="font-medium text-[#302B27]">
                      {s.lastLoginAt ? receiptDate(s.lastLoginAt) : 'Never'}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-[#6E654E]">Personal Training</dt>
                    <dd className="font-medium text-[#302B27] tabular-nums">
                      {s.ptEnabled ? `${ptMoney(s.ptRatePerSession)}/session` : 'Off'}
                    </dd>
                  </div>
                </dl>
                <div className="grid grid-cols-2 gap-2 border-t border-[#EEE9DC] pt-2">
                  <Link href={`/admin/staff/${s.id}`} className="btn min-h-9 w-full text-xs">
                    View
                  </Link>
                  <button
                    type="button"
                    className="btn min-h-9 w-full text-xs"
                    onClick={() => setEditing(s)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn min-h-9 w-full text-xs"
                    onClick={() => setResetTarget(s)}
                  >
                    Reset Password
                  </button>
                  <button
                    type="button"
                    className={`btn min-h-9 w-full text-xs ${
                      s.active ? 'text-red-700' : 'text-emerald-800'
                    }`}
                    onClick={() => void toggleStatus(s)}
                  >
                    {s.active ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#6E654E]">
            <span className="flex flex-wrap items-center gap-2">
              <span>
                Page {list.data.page} of {list.data.totalPages} · {list.data.total} staff
              </span>
              {list.loading && <UpdatingIndicator />}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <button
                type="button"
                className="btn"
                disabled={page >= list.data.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {(createOpen || editing) && (
        <StaffFormModal
          staff={editing}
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
      )}

      {resetTarget && (
        <ResetPasswordModal
          staff={resetTarget}
          onDone={() => {
            setResetTarget(null);
            setRefreshKey((n) => n + 1);
          }}
          onClose={() => setResetTarget(null)}
        />
      )}
    </div>
  );
}

function StaffFormModal({
  staff,
  onSaved,
  onClose,
}: {
  staff: StaffMember | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const dialog = useRef<HTMLDialogElement>(null);
  const [fullName, setFullName] = useState(staff?.fullName ?? '');
  const [email, setEmail] = useState(staff?.email ?? '');
  const [mobile, setMobile] = useState(staff?.mobile ?? '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [active, setActive] = useState(staff?.active ?? true);
  const [ptEnabled, setPtEnabled] = useState(staff?.ptEnabled ?? false);
  const [ptRate, setPtRate] = useState(
    staff && Number(staff.ptRatePerSession) > 0 ? staff.ptRatePerSession : '',
  );
  const [busy, setBusy] = useState(false);
  const lockRef = useRef(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (lockRef.current || busy) return;
    setError(undefined);
    const trimmedName = fullName.trim();
    const normalizedEmail = email.trim().toLowerCase();
    if (!trimmedName) return setError('Name is required.');
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return setError('Please enter a valid email address.');
    }
    const mobileErr = validateInternationalPhone(mobile);
    if (mobileErr) return setError(mobileErr);

    if (!staff) {
      if (!STRONG_PASSWORD_PATTERN.test(password)) {
        return setError(STRONG_PASSWORD_MESSAGE);
      }
      if (password !== confirmPassword) return setError('Passwords do not match.');
    }

    let validPtRate: string | undefined;
    if (ptEnabled) {
      const rateCheck = validateDecimalInput(ptRate, {
        label: 'PT rate per session',
        allowZero: false,
      });
      if (rateCheck.error || !rateCheck.value) {
        return setError(rateCheck.error ?? 'Enter a PT rate per session.');
      }
      validPtRate = rateCheck.value;
    }

    lockRef.current = true;
    setBusy(true);
    try {
      if (staff) {
        await api.updateStaff(staff.id, {
          fullName: trimmedName,
          email: normalizedEmail,
          mobile: mobile.trim() || null,
          ptEnabled,
          ...(validPtRate ? { ptRatePerSession: validPtRate } : {}),
        });
        toast.success('Staff updated.');
      } else {
        await api.createStaff({
          fullName: trimmedName,
          email: normalizedEmail,
          ...(mobile.trim() ? { mobile: mobile.trim() } : {}),
          password,
          confirmPassword,
          active,
          ptEnabled,
          ...(validPtRate ? { ptRatePerSession: validPtRate } : {}),
        });
        toast.success('Staff account created.');
      }
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="modal max-w-md"
      onClose={onClose}
      onCancel={(e) => busy && e.preventDefault()}
    >
      <form className="space-y-3.5" onSubmit={submit}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-[#302B27]">
            {staff ? `Edit Staff · ${staff.fullName}` : 'Create Staff Account'}
          </h2>
          <button
            type="button"
            className="grid size-8 place-items-center rounded-md text-[#6E654E] hover:bg-[#F7F5EE]"
            aria-label="Close"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            <Icon name="remove" />
          </button>
        </div>

        <div>
          <label className="label" htmlFor="st-fullname">Name *</label>
          <input
            id="st-fullname"
            className="input"
            required
            maxLength={120}
            autoFocus
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
        </div>

        <div>
          <label className="label" htmlFor="st-email">Email Address *</label>
          <input
            id="st-email"
            type="email"
            className="input"
            required
            maxLength={160}
            autoCapitalize="none"
            autoCorrect="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div>
          <label className="label" htmlFor="st-mobile">Mobile Number</label>
          <CountryCodePhoneInput
            id="st-mobile"
            value={mobile}
            disabled={busy}
            onChange={(next) => {
              setMobile(next);
              setError(undefined);
            }}
          />
        </div>

        {!staff && (
          <>
            <div>
              <label className="label" htmlFor="st-password">Password *</label>
              <div className="relative">
                <input
                  id="st-password"
                  type={showPassword ? 'text' : 'password'}
                  className="input pr-11"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="absolute inset-y-0 right-0 grid w-11 place-items-center text-[#6E654E]"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((s) => !s)}
                >
                  <Icon name={showPassword ? 'eyeOff' : 'preview'} />
                </button>
              </div>
              <p className="mt-1 text-xs text-[#6E654E]">{PASSWORD_HINT}</p>
            </div>

            <div>
              <label className="label" htmlFor="st-confirm">Confirm Password *</label>
              <input
                id="st-confirm"
                type={showPassword ? 'text' : 'password'}
                className="input"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>

            <div>
              <label className="label" htmlFor="st-status">Account Status</label>
              <select
                id="st-status"
                className="input"
                value={active ? 'ACTIVE' : 'INACTIVE'}
                onChange={(e) => setActive(e.target.value === 'ACTIVE')}
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </div>
          </>
        )}

        <div className="space-y-2.5 rounded-lg border border-[#DDD6C5] bg-[#F1F0E9]/50 p-3">
          <label
            className="flex cursor-pointer items-center gap-2 text-sm font-medium text-[#302B27]"
            htmlFor="st-pt-enabled"
          >
            <input
              id="st-pt-enabled"
              type="checkbox"
              checked={ptEnabled}
              disabled={busy}
              onChange={(e) => {
                setPtEnabled(e.target.checked);
                setError(undefined);
              }}
            />
            <span>Enable for Personal Training (PT)</span>
          </label>
          {ptEnabled && (
            <div>
              <label className="label" htmlFor="st-pt-rate">
                PT Rate per Session (₹) *
              </label>
              <NumericInput
                id="st-pt-rate"
                mode="decimal"
                required
                disabled={busy}
                value={ptRate}
                onValueChange={(v) => {
                  setPtRate(v);
                  setError(undefined);
                }}
              />
            </div>
          )}
          {!ptEnabled && staff?.ptEnabled && (
            <p className="text-xs text-[#6E654E]">
              Removing from PT hides this staff member from the Receipt Maker dropdown without deactivating or deleting their account.
            </p>
          )}
        </div>

        {error && (
          <p className="alert text-xs sm:text-sm" role="alert">
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="btn w-full sm:w-auto"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            Cancel
          </button>
          <button type="submit" className="btn-primary w-full sm:w-auto" disabled={busy}>
            <Icon name={busy ? 'spinner' : 'save'} className={busy ? 'size-4 animate-spin' : 'size-4'} />
            {busy ? (staff ? 'Updating…' : 'Creating…') : staff ? 'Save Changes' : 'Create Staff'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function ResetPasswordModal({
  staff,
  onDone,
  onClose,
}: {
  staff: StaffMember;
  onDone: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const dialog = useRef<HTMLDialogElement>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const lockRef = useRef(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (lockRef.current || busy) return;
    setError(undefined);
    if (!STRONG_PASSWORD_PATTERN.test(password)) {
      return setError(STRONG_PASSWORD_MESSAGE);
    }
    if (password !== confirmPassword) return setError('Passwords do not match.');
    lockRef.current = true;
    setBusy(true);
    try {
      await api.resetStaffPassword(staff.id, password, confirmPassword);
      toast.success(`Password reset for ${staff.fullName}. Active sessions revoked.`);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="modal max-w-md"
      onClose={onClose}
      onCancel={(e) => busy && e.preventDefault()}
    >
      <form className="space-y-3.5" onSubmit={submit}>
        <h2 className="text-lg font-semibold text-[#302B27]">
          Reset Password · {staff.fullName}
        </h2>
        <p className="text-xs text-[#6E654E]">
          Active sessions for this staff member will be signed out immediately.
        </p>
        <div>
          <label className="label" htmlFor="rp-new">New Password *</label>
          <div className="relative">
            <input
              id="rp-new"
              type={showPassword ? 'text' : 'password'}
              className="input pr-11"
              required
              minLength={8}
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="absolute inset-y-0 right-0 grid w-11 place-items-center text-[#6E654E]"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((s) => !s)}
            >
              <Icon name={showPassword ? 'eyeOff' : 'preview'} />
            </button>
          </div>
          <p className="mt-1 text-xs text-[#6E654E]">{PASSWORD_HINT}</p>
        </div>
        <div>
          <label className="label" htmlFor="rp-confirm">Confirm Password *</label>
          <input
            id="rp-confirm"
            type={showPassword ? 'text' : 'password'}
            className="input"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
        </div>
        {error && (
          <p className="alert text-xs sm:text-sm" role="alert">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="btn w-full sm:w-auto"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            Cancel
          </button>
          <button type="submit" className="btn-primary w-full sm:w-auto" disabled={busy}>
            {busy && <Icon name="spinner" className="size-4 animate-spin" />}
            {busy ? 'Resetting…' : 'Reset Password'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

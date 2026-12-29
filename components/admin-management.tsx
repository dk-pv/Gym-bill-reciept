'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import { useConfirm } from '@/components/confirm-provider';
import { CountryCodePhoneInput } from '@/components/country-code-phone-input';
import { Icon } from '@/components/icon';
import { StaffListSkeleton } from '@/components/skeletons';
import { useToast } from '@/components/toast-provider';
import { api, errorMessage } from '@/lib/api/client';
import type { AdminAccount } from '@/lib/api/types';
import { formatDisplayPhone, validateInternationalPhone } from '@/lib/countries';
import { receiptDate, receiptTime } from '@/lib/format';
import { PASSWORD_HINT, STRONG_PASSWORD_PATTERN } from '@/lib/password';
import { useApi } from '@/lib/use-api';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AdminManagement() {
  const { user, isAdmin } = useAuth();
  const confirm = useConfirm();
  const toast = useToast();

  const [refreshKey, setRefreshKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<AdminAccount | null>(null);
  const [resetTarget, setResetTarget] = useState<AdminAccount | null>(null);

  const list = useApi(
    () => (isAdmin ? api.listAdmins() : Promise.resolve(null)),
    isAdmin ? `admins:${refreshKey}` : '',
  );

  if (!isAdmin) return null;

  const admins = list.data?.data ?? [];
  const activeCount = list.data?.activeCount ?? 0;

  async function toggleStatus(account: AdminAccount) {
    if (account.id === user?.id) {
      toast.warning('You cannot deactivate your own admin account.');
      return;
    }
    if (account.active && activeCount <= 1) {
      toast.warning('Cannot deactivate the last active admin account.');
      return;
    }
    if (account.active) {
      await confirm({
        title: `Deactivate ${account.fullName}?`,
        description:
          'Active sessions for this admin will be signed out immediately and they will not be able to log in.',
        confirmLabel: 'Deactivate',
        tone: 'danger',
        successMessage: `${account.fullName} deactivated.`,
        onConfirm: async () => {
          await api.deactivateAdmin(account.id);
          setRefreshKey((n) => n + 1);
        },
      });
      return;
    }
    try {
      await api.activateAdmin(account.id);
      toast.success(`${account.fullName} activated.`);
      setRefreshKey((n) => n + 1);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#302B27]">Admin Management</h2>
          <p className="text-xs text-[#6E654E]">
            Manage administrator accounts. Passwords are stored securely and changed separately.
          </p>
        </div>
        <button
          type="button"
          className="btn-primary w-full sm:w-auto"
          onClick={() => setCreateOpen(true)}
        >
          <Icon name="plus" />
          Create Admin
        </button>
      </div>

      {list.error ? (
        <div className="alert space-y-2" role="alert">
          <p>{list.error}</p>
          <button type="button" className="btn" onClick={list.reload}>
            Retry
          </button>
        </div>
      ) : !list.data ? (
        <StaffListSkeleton rows={3} />
      ) : admins.length === 0 ? (
        <div className="rounded-lg border border-[#DDD6C5] bg-[#F1F0E9]/40 py-8 text-center text-sm text-[#6E654E]">
          No admin accounts found.
        </div>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-xl border border-[#DDD6C5] lg:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#DDD6C5] bg-[#E2DCC7]/40 text-xs font-semibold text-[#51463F]">
                    <th className="px-4 py-3 whitespace-nowrap">Full Name</th>
                    <th className="px-4 py-3 whitespace-nowrap">Email</th>
                    <th className="px-4 py-3 whitespace-nowrap">Phone</th>
                    <th className="px-4 py-3 whitespace-nowrap">Status</th>
                    <th className="px-4 py-3 whitespace-nowrap">Last Login</th>
                    <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEE9DC] bg-white">
                  {admins.map((a) => {
                    const isSelf = a.id === user?.id;
                    const isLastActive = a.active && activeCount <= 1;
                    const disableDeactivate = a.active && (isSelf || isLastActive);
                    return (
                      <tr key={a.id} className="hover:bg-[#F7F5EE]">
                        <td className="px-4 py-3 font-medium text-[#302B27]">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span>{a.fullName}</span>
                            {isSelf && (
                              <span className="chip bg-[#E2DCC7] px-1.5 py-0 text-[10px] text-[#51463F]">
                                You
                              </span>
                            )}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#51463F]">
                          {a.email ?? '-'}
                        </td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap text-[#51463F]">
                          {formatDisplayPhone(a.mobile)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`chip ${
                              a.active
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-red-100 text-red-800'
                            }`}
                          >
                            {a.active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap text-[#6E654E]">
                          {a.lastLoginAt
                            ? `${receiptDate(a.lastLoginAt)}, ${receiptTime(a.lastLoginAt)}`
                            : 'Never'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              className="btn min-h-8 px-2.5 py-1 text-xs"
                              onClick={() => setEditing(a)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn min-h-8 px-2.5 py-1 text-xs"
                              onClick={() => setResetTarget(a)}
                            >
                              Reset Password
                            </button>
                            {!disableDeactivate && (
                              <button
                                type="button"
                                className={`btn min-h-8 px-2.5 py-1 text-xs ${
                                  a.active ? 'text-red-700' : 'text-emerald-800'
                                }`}
                                onClick={() => void toggleStatus(a)}
                              >
                                {a.active ? 'Deactivate' : 'Activate'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-3 lg:hidden">
            {admins.map((a) => {
              const isSelf = a.id === user?.id;
              const isLastActive = a.active && activeCount <= 1;
              const disableDeactivate = a.active && (isSelf || isLastActive);
              return (
                <div key={a.id} className="space-y-3 rounded-xl border border-[#DDD6C5] bg-white p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-[#302B27]">
                        <span className="truncate">{a.fullName}</span>
                        {isSelf && (
                          <span className="chip bg-[#E2DCC7] px-1.5 py-0 text-[10px] text-[#51463F]">
                            You
                          </span>
                        )}
                      </p>
                      <p className="truncate text-xs text-[#51463F]">{a.email ?? '-'}</p>
                      {a.mobile && (
                        <p className="text-xs text-[#6E654E]">{formatDisplayPhone(a.mobile)}</p>
                      )}
                    </div>
                    <span
                      className={`chip shrink-0 ${
                        a.active
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {a.active ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <p className="text-xs text-[#6E654E]">
                    Last login:{' '}
                    {a.lastLoginAt
                      ? `${receiptDate(a.lastLoginAt)}, ${receiptTime(a.lastLoginAt)}`
                      : 'Never'}
                  </p>
                  <div className="flex flex-wrap gap-2 border-t border-[#EEE9DC] pt-2">
                    <button
                      type="button"
                      className="btn min-h-9 min-w-[6.5rem] flex-1 text-xs"
                      onClick={() => setEditing(a)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn min-h-9 min-w-[6.5rem] flex-1 text-xs"
                      onClick={() => setResetTarget(a)}
                    >
                      Reset Password
                    </button>
                    {!disableDeactivate && (
                      <button
                        type="button"
                        className={`btn min-h-9 min-w-[6.5rem] flex-1 text-xs ${
                          a.active ? 'text-red-700' : 'text-emerald-800'
                        }`}
                        onClick={() => void toggleStatus(a)}
                      >
                        {a.active ? 'Deactivate' : 'Activate'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {(createOpen || editing) && (
        <AdminFormModal
          account={editing}
          isSelf={!!editing && editing.id === user?.id}
          isLastActive={!!editing && editing.active && activeCount <= 1}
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
        <ResetAdminPasswordModal
          account={resetTarget}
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

function AdminFormModal({
  account,
  isSelf,
  isLastActive,
  onSaved,
  onClose,
}: {
  account: AdminAccount | null;
  isSelf: boolean;
  isLastActive: boolean;
  onSaved: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [fullName, setFullName] = useState(account?.fullName ?? '');
  const [email, setEmail] = useState(account?.email ?? '');
  const [mobile, setMobile] = useState(account?.mobile ?? '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [active, setActive] = useState(account?.active ?? true);
  const [busy, setBusy] = useState(false);
  const lockRef = useRef(false);
  const [error, setError] = useState<string>();

  const statusLocked = isSelf || isLastActive;

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (lockRef.current || busy) return;
    setError(undefined);
    const trimmedName = fullName.trim();
    const normalizedEmail = email.trim().toLowerCase();
    if (!trimmedName) return setError('Full name is required.');
    if (!normalizedEmail || !EMAIL_PATTERN.test(normalizedEmail)) {
      return setError('Please enter a valid email address.');
    }
    if (!mobile.trim()) return setError('Phone number is required.');
    const mobileErr = validateInternationalPhone(mobile);
    if (mobileErr) return setError(mobileErr);

    if (!account) {
      if (!STRONG_PASSWORD_PATTERN.test(password)) {
        return setError(PASSWORD_HINT);
      }
      if (password !== confirmPassword) {
        return setError('Passwords do not match.');
      }
    }

    lockRef.current = true;
    setBusy(true);
    try {
      if (account) {
        await api.updateAdmin(account.id, {
          fullName: trimmedName,
          email: normalizedEmail,
          mobile: mobile.trim(),
          ...(statusLocked ? {} : { active }),
        });
        toast.success('Admin account updated.');
      } else {
        await api.createAdmin({
          fullName: trimmedName,
          email: normalizedEmail,
          mobile: mobile.trim(),
          password,
          confirmPassword,
        });
        toast.success('Admin account created.');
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
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(e) => busy && e.preventDefault()}
    >
      <form className="space-y-3.5" onSubmit={submit} noValidate>
        <div className="flex items-center justify-between gap-2">
          <h2 id={titleId} className="text-lg font-semibold text-[#302B27]">
            {account ? 'Edit Admin' : 'Create Admin'}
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
          <label className="label" htmlFor="adm-fullname">Full Name *</label>
          <input
            id="adm-fullname"
            className="input"
            required
            maxLength={120}
            autoFocus
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
        </div>

        <div>
          <label className="label" htmlFor="adm-email">Email Address *</label>
          <input
            id="adm-email"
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
          <label className="label" htmlFor="adm-mobile">Phone Number *</label>
          <CountryCodePhoneInput
            id="adm-mobile"
            value={mobile}
            disabled={busy}
            onChange={(next) => {
              setMobile(next);
              setError(undefined);
            }}
          />
        </div>

        {account ? (
          <div className="space-y-1">
            <label className="label" htmlFor="adm-status">Account Status</label>
            <select
              id="adm-status"
              className="input"
              disabled={busy || statusLocked}
              value={active ? 'ACTIVE' : 'INACTIVE'}
              onChange={(e) => setActive(e.target.value === 'ACTIVE')}
            >
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
            {isSelf && (
              <p className="text-xs text-[#6E654E]">
                You cannot deactivate your own admin account.
              </p>
            )}
            {!isSelf && isLastActive && (
              <p className="text-xs text-[#6E654E]">
                At least one active admin account is required.
              </p>
            )}
            <p className="text-xs text-[#6E654E]">
              Use Reset Password to change this admin&apos;s password.
            </p>
          </div>
        ) : (
          <>
            <div>
              <label className="label" htmlFor="adm-password">Password *</label>
              <div className="relative">
                <input
                  id="adm-password"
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
              <label className="label" htmlFor="adm-confirm">Confirm Password *</label>
              <input
                id="adm-confirm"
                type={showPassword ? 'text' : 'password'}
                className="input"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
          </>
        )}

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
            {busy ? (account ? 'Updating…' : 'Creating…') : account ? 'Save Changes' : 'Create Admin'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function ResetAdminPasswordModal({
  account,
  onDone,
  onClose,
}: {
  account: AdminAccount;
  onDone: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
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
      return setError(PASSWORD_HINT);
    }
    if (password !== confirmPassword) {
      return setError('Passwords do not match.');
    }
    lockRef.current = true;
    setBusy(true);
    try {
      await api.resetAdminPassword(account.id, password, confirmPassword);
      toast.success(`Password reset for ${account.fullName}. Active sessions revoked.`);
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
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(e) => busy && e.preventDefault()}
    >
      <form className="space-y-3.5" onSubmit={submit} noValidate>
        <h2 id={titleId} className="text-lg font-semibold text-[#302B27]">
          Reset Password · {account.fullName}
        </h2>
        <p className="text-xs text-[#6E654E]">
          Active sessions for this admin will be signed out immediately.
        </p>

        <div>
          <label className="label" htmlFor="arp-new">New Password *</label>
          <div className="relative">
            <input
              id="arp-new"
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
          <label className="label" htmlFor="arp-confirm">Confirm Password *</label>
          <input
            id="arp-confirm"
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
            {busy ? 'Resetting…' : 'Reset Password'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

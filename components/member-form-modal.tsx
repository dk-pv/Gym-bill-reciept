'use client';

import { useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '@/lib/api/client';
import type {
  BillingMember,
  BillingMemberInput,
  Member,
  MemberGender,
  MemberInput,
  MembershipPlan,
  MemberStatus,
} from '@/lib/api/types';
import { validateInternationalPhone } from '@/lib/countries';
import { addPlanDuration, todayIst } from '@/lib/membership';
import { inr } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { CountryCodePhoneInput } from './country-code-phone-input';
import { Icon } from './icon';
import { useToast } from './toast-provider';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function MemberFormModal({
  open,
  member,
  initialCode,
  initialName,
  onSaved,
  onClose,
}: {
  open: boolean;
  member?: Member | null;
  initialCode?: string;
  initialName?: string;
  onSaved: (saved: Member) => void;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <MemberFormModalInner
      key={member?.id ?? `new:${initialCode ?? ''}:${initialName ?? ''}`}
      member={member ?? null}
      initialCode={initialCode}
      initialName={initialName}
      onSaved={onSaved}
      onClose={onClose}
    />
  );
}

function MemberFormModalInner({
  member,
  initialCode,
  initialName,
  onSaved,
  onClose,
}: {
  member: Member | null;
  initialCode?: string;
  initialName?: string;
  onSaved: (saved: Member) => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const dialog = useRef<HTMLDialogElement>(null);
  const plans = useApi(
    () => (member ? api.listPlans() : Promise.resolve([] as MembershipPlan[])),
    member ? 'member-modal-plans' : '',
  );

  const [memberCode, setMemberCode] = useState(member?.memberCode ?? initialCode ?? '');
  const [name, setName] = useState(member?.name ?? initialName ?? '');
  const [mobile, setMobile] = useState(member?.mobile ?? '');
  const [email, setEmail] = useState(member?.email ?? '');
  const [gender, setGender] = useState<MemberGender | ''>(member?.gender ?? '');
  const [dateOfBirth, setDateOfBirth] = useState(member?.dateOfBirth?.slice(0, 10) ?? '');
  const [address, setAddress] = useState(member?.address ?? '');
  const [membershipPlanId, setMembershipPlanId] = useState(member?.membershipPlanId ?? '');
  const [membershipStartDate, setMembershipStartDate] = useState(
    member?.membershipStartDate?.slice(0, 10) ?? todayIst(),
  );
  const [membershipExpiryDate, setMembershipExpiryDate] = useState(
    member?.membershipExpiryDate?.slice(0, 10) ?? '',
  );
  const [status, setStatus] = useState<MemberStatus>(member?.status ?? 'ACTIVE');
  const [notes, setNotes] = useState(member?.notes ?? '');
  const [busy, setBusy] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const planList = plans.data ?? [];
  const planById = new Map(planList.map((p) => [p.id, p]));

  function selectPlan(nextPlanId: string) {
    setMembershipPlanId(nextPlanId);
    const plan = planById.get(nextPlanId);
    if (!plan) return;
    const start = membershipStartDate || todayIst();
    setMembershipStartDate(start);
    setMembershipExpiryDate(addPlanDuration(start, plan.durationValue, plan.durationUnit));
  }

  function changeStart(nextStart: string) {
    setMembershipStartDate(nextStart);
    const plan = planById.get(membershipPlanId);
    if (plan && nextStart) {
      setMembershipExpiryDate(addPlanDuration(nextStart, plan.durationValue, plan.durationUnit));
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current || busy) return;
    setError(undefined);
    const trimmedName = name.trim();
    if (!trimmedName) return setError('Member name is required.');
    const trimmedMobile = mobile.trim();
    const mobileError = validateInternationalPhone(trimmedMobile);
    if (mobileError) return setError(mobileError);
    const trimmedEmail = email.trim();
    if (trimmedEmail && !EMAIL_RE.test(trimmedEmail)) {
      return setError('Please enter a valid email address.');
    }
    if (member && !memberCode.trim()) {
      return setError('Member ID is required.');
    }
    if (member && membershipStartDate && membershipExpiryDate && membershipExpiryDate < membershipStartDate) {
      return setError('Expiry date cannot be before start date.');
    }

    const payload: MemberInput = member
      ? {
        memberCode: memberCode.trim().toUpperCase(),
        name: trimmedName,
        mobile: trimmedMobile || undefined,
        email: trimmedEmail || undefined,
        gender: gender || undefined,
        dateOfBirth: dateOfBirth || undefined,
        address: address.trim() || undefined,
        membershipPlanId: membershipPlanId || undefined,
        membershipStartDate: membershipPlanId || membershipStartDate ? membershipStartDate || undefined : undefined,
        membershipExpiryDate: membershipExpiryDate || undefined,
        status,
        notes: notes.trim() || undefined,
      }
      : {
        name: trimmedName,
        ...(trimmedMobile ? { mobile: trimmedMobile } : {}),
        ...(gender ? { gender } : {}),
      };

    submittingRef.current = true;
    setBusy(true);
    try {
      const saved = member
        ? await api.updateMember(member.id, {
          ...payload,
          mobile: trimmedMobile || (null as unknown as undefined),
          email: trimmedEmail || (null as unknown as undefined),
          gender: gender || (null as unknown as undefined),
          dateOfBirth: dateOfBirth || (null as unknown as undefined),
          address: address.trim() || (null as unknown as undefined),
          membershipPlanId: membershipPlanId || (null as unknown as undefined),
          membershipStartDate: membershipStartDate || (null as unknown as undefined),
          membershipExpiryDate: membershipExpiryDate || (null as unknown as undefined),
          notes: notes.trim() || (null as unknown as undefined),
        })
        : await api.createMember(payload);
      toast.success(member ? 'Member updated successfully.' : 'Member created successfully.');
      onSaved(saved);
    } catch (err) {
      const msg = errorMessage(err);
      setError(msg);
      toast.error(msg);
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="modal max-w-2xl"
      onClose={onClose}
      onCancel={(e) => busy && e.preventDefault()}
    >
      <form className="space-y-4" onSubmit={submit}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">
            {member ? `Edit Member · ${member.memberCode}` : 'Add New Member'}
          </h2>
          <button
            type="button"
            className="grid size-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100"
            aria-label="Close"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            <Icon name="remove" />
          </button>
        </div>

        <div className={member ? 'grid gap-3 sm:grid-cols-2' : 'space-y-3'}>
          {member && (
            <div>
              <label className="label" htmlFor="mem-code">
                Member ID *
              </label>
              <input
                id="mem-code"
                className="input uppercase"
                required
                maxLength={40}
                value={memberCode}
                onChange={(e) => setMemberCode(e.target.value.toUpperCase())}
              />
            </div>
          )}

          <div>
            <label className="label" htmlFor="mem-name">Member Name *</label>
            <input
              id="mem-name"
              className="input"
              required
              maxLength={120}
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div>
            <label className="label" htmlFor="mem-mobile">Mobile Number</label>
            <CountryCodePhoneInput
              id="mem-mobile"
              value={mobile}
              disabled={busy}
              onChange={(next) => {
                setMobile(next);
                setError(undefined);
              }}
            />
          </div>

          {member && (
            <div>
              <label className="label" htmlFor="mem-email">Email Address</label>
              <input
                id="mem-email"
                type="email"
                className="input"
                maxLength={160}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          )}

          <div>
            <label className="label" htmlFor="mem-gender">Gender</label>
            <select id="mem-gender" className="input" value={gender} onChange={(e) => setGender(e.target.value as MemberGender | '')}>
              <option value="">Select Gender</option>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
              <option value="OTHER">Other</option>
              <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
            </select>
          </div>

          {member && (
            <>
              <div>
                <label className="label" htmlFor="mem-dob">Date of birth</label>
                <input
                  id="mem-dob"
                  type="date"
                  className="input"
                  max={todayIst()}
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="label" htmlFor="mem-addr">Address</label>
                <input
                  id="mem-addr"
                  className="input"
                  maxLength={400}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </div>

              <div>
                <label className="label" htmlFor="mem-plan">Select Membership Plan</label>
                <select
                  id="mem-plan"
                  className="input"
                  value={membershipPlanId}
                  onChange={(e) => selectPlan(e.target.value)}
                >
                  <option value="">Select Membership Plan</option>
                  {planList.map((p: MembershipPlan) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.pricingType === 'VARIABLE' ? 'Variable' : inr(p.price)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="label" htmlFor="mem-status">Status</label>
                <select
                  id="mem-status"
                  className="input"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as MemberStatus)}
                >
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                  <option value="EXPIRED">Expired</option>
                  <option value="ARCHIVED">Archived</option>
                </select>
              </div>

              <div>
                <label className="label" htmlFor="mem-start">Start date</label>
                <input
                  id="mem-start"
                  type="date"
                  className="input"
                  value={membershipStartDate}
                  onChange={(e) => changeStart(e.target.value)}
                />
              </div>

              <div>
                <label className="label" htmlFor="mem-expiry">Validity / expiry date</label>
                <input
                  id="mem-expiry"
                  type="date"
                  className="input"
                  value={membershipExpiryDate}
                  onChange={(e) => setMembershipExpiryDate(e.target.value)}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="label" htmlFor="mem-notes">Notes</label>
                <textarea
                  id="mem-notes"
                  className="input min-h-16"
                  maxLength={500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </>
          )}
        </div>

        {error && <p className="alert" role="alert">{error}</p>}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn w-full sm:w-auto" disabled={busy} onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="btn-primary w-full sm:w-auto" disabled={busy}>
            <Icon name={busy ? 'spinner' : 'save'} className={busy ? 'size-4 animate-spin' : 'size-4'} />
            {busy ? (member ? 'Updating…' : 'Creating…') : member ? 'Save member' : 'Create member'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function BillingMemberModal({
  open,
  onCreated,
  onClose,
}: {
  open: boolean;
  onCreated: (member: BillingMember) => void;
  onClose: () => void;
}) {
  if (!open) return null;
  return <BillingMemberModalInner onCreated={onCreated} onClose={onClose} />;
}

function BillingMemberModalInner({
  onCreated,
  onClose,
}: {
  onCreated: (member: BillingMember) => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [gender, setGender] = useState<MemberGender | ''>('');
  const [busy, setBusy] = useState(false);
  const submitLockRef = useRef(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (submitLockRef.current || busy) return;
    setError(undefined);
    const trimmedName = name.trim();
    if (!trimmedName) return setError('Member name is required.');
    const trimmedMobile = mobile.trim();
    const mobileError = validateInternationalPhone(trimmedMobile);
    if (mobileError) return setError(mobileError);

    const payload: BillingMemberInput = {
      name: trimmedName,
      ...(trimmedMobile ? { mobile: trimmedMobile } : {}),
      ...(gender ? { gender } : {}),
    };

    submitLockRef.current = true;
    setBusy(true);
    try {
      const created = await api.createBillingMember(payload);
      toast.success(`Member created (${created.memberCode}).`);
      onCreated(created);
    } catch (err) {
      const msg = errorMessage(err);
      setError(msg);
      toast.error(msg);
    } finally {
      submitLockRef.current = false;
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
      <form className="space-y-4" onSubmit={submit}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-[#302B27]">New Member</h2>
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

        <div className="space-y-3">
          <div>
            <label className="label" htmlFor="bm-name">Member Name *</label>
            <input
              id="bm-name"
              className="input"
              required
              maxLength={120}
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div>
            <label className="label" htmlFor="bm-mobile">Mobile Number</label>
            <CountryCodePhoneInput
              id="bm-mobile"
              value={mobile}
              disabled={busy}
              onChange={(next) => {
                setMobile(next);
                setError(undefined);
              }}
            />
          </div>

          <div>
            <label className="label" htmlFor="bm-gender">Gender</label>
            <select
              id="bm-gender"
              className="input"
              value={gender}
              onChange={(e) => setGender(e.target.value as MemberGender | '')}
            >
              <option value="">Select Gender</option>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
              <option value="OTHER">Other</option>
              <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
            </select>
          </div>
        </div>

        {error && <p className="alert" role="alert">{error}</p>}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn w-full sm:w-auto" disabled={busy} onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="btn-primary w-full sm:w-auto" disabled={busy}>
            <Icon name={busy ? 'spinner' : 'plus'} className={busy ? 'size-4 animate-spin' : 'size-4'} />
            {busy ? 'Creating…' : 'Create Member'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function RenewMemberModal({
  member,
  onRenewed,
  onClose,
}: {
  member: Member | null;
  onRenewed: (updated: Member) => void;
  onClose: () => void;
}) {
  if (!member) return null;
  return <RenewMemberModalInner key={member.id} member={member} onRenewed={onRenewed} onClose={onClose} />;
}

function RenewMemberModalInner({
  member,
  onRenewed,
  onClose,
}: {
  member: Member;
  onRenewed: (updated: Member) => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const dialog = useRef<HTMLDialogElement>(null);
  const plans = useApi(() => api.listPlans(), 'renew-plans');
  const planList = plans.data ?? [];
  const planById = new Map(planList.map((p) => [p.id, p]));

  const defaultStart =
    member.membershipExpiryDate && member.membershipExpiryDate.slice(0, 10) > todayIst()
      ? member.membershipExpiryDate.slice(0, 10)
      : todayIst();

  const [membershipPlanId, setMembershipPlanId] = useState(member.membershipPlanId ?? '');
  const [startDate, setStartDate] = useState(defaultStart);
  const [expiryOverride, setExpiryOverride] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const renewLockRef = useRef(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const selectedPlan = planById.get(membershipPlanId);
  const expiryDate =
    expiryOverride ??
    (selectedPlan && startDate
      ? addPlanDuration(startDate, selectedPlan.durationValue, selectedPlan.durationUnit)
      : '');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (renewLockRef.current || busy) return;
    if (!membershipPlanId) return setError('Select a membership plan.');
    renewLockRef.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const updated = await api.renewMember(member.id, {
        membershipPlanId,
        membershipStartDate: startDate || undefined,
        membershipExpiryDate: expiryDate || undefined,
        notes: notes.trim() || undefined,
      });
      toast.success(`Membership renewed for ${member.name}.`);
      onRenewed(updated);
    } catch (err) {
      const msg = errorMessage(err);
      setError(msg);
      toast.error(msg);
    } finally {
      renewLockRef.current = false;
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} className="modal max-w-md" onClose={onClose} onCancel={(e) => busy && e.preventDefault()}>
      <form className="space-y-4" onSubmit={submit}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Renew Membership · {member.memberCode}</h2>
          <button
            type="button"
            className="grid size-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100"
            aria-label="Close"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            <Icon name="remove" />
          </button>
        </div>

        <p className="text-sm text-slate-600">
          Member: <strong className="text-slate-900">{member.name}</strong>
        </p>

        <div>
          <label className="label" htmlFor="ren-plan">Membership plan *</label>
          <select
            id="ren-plan"
            className="input"
            required
            value={membershipPlanId}
            onChange={(e) => {
              setMembershipPlanId(e.target.value);
              setExpiryOverride(null);
            }}
          >
            <option value="">Select plan…</option>
            {planList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.pricingType === 'VARIABLE' ? 'Variable' : inr(p.price)})
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="ren-start">Start date</label>
            <input
              id="ren-start"
              type="date"
              className="input"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setExpiryOverride(null);
              }}
            />
          </div>
          <div>
            <label className="label" htmlFor="ren-exp">Expiry date</label>
            <input
              id="ren-exp"
              type="date"
              className="input"
              value={expiryDate}
              onChange={(e) => setExpiryOverride(e.target.value)}
            />
          </div>
        </div>

        <div>
          <label className="label" htmlFor="ren-notes">Notes</label>
          <input id="ren-notes" className="input" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        {error && <p className="alert" role="alert">{error}</p>}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn w-full sm:w-auto" disabled={busy} onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="btn-primary w-full sm:w-auto" disabled={busy}>
            {busy && <Icon name="spinner" className="size-4 animate-spin" />}
            {busy ? 'Renewing…' : 'Confirm renewal'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

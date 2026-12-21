'use client';

import { useState } from 'react';
import { api, errorMessage } from '@/lib/api/client';
import type {
  DurationUnit,
  GymSettings,
  MemberIdConfigInput,
  MemberIdYearMode,
  MembershipPlan,
  PaperWidthMm,
  PricingType,
} from '@/lib/api/types';
import { inr } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { useConfirm } from './confirm-provider';
import { Icon } from './icon';
import { useToast } from './toast-provider';

const DURATION_UNITS: { value: DurationUnit; label: string }[] = [
  { value: 'DAYS', label: 'Days' },
  { value: 'WEEKS', label: 'Weeks' },
  { value: 'MONTHS', label: 'Months' },
  { value: 'YEARS', label: 'Years' },
];

const YEAR_MODES: { value: MemberIdYearMode; label: string; example: string }[] = [
  { value: 'NONE', label: 'No year', example: 'BNB-0001' },
  { value: 'FINANCIAL_YEAR', label: 'Financial year (YY-YY)', example: 'BNB/26-27/0001' },
  { value: 'CALENDAR_YEAR', label: 'Calendar year (YYYY)', example: 'MEM-2026-00001' },
];

const SEPARATORS: { value: '' | '-' | '/' | '_'; label: string }[] = [
  { value: '-', label: 'Hyphen (-)' },
  { value: '/', label: 'Slash (/)' },
  { value: '_', label: 'Underscore (_)' },
  { value: '', label: 'None' },
];

const PAPER_WIDTHS: { value: PaperWidthMm; label: string; desc: string }[] = [
  { value: 80, label: '80 mm', desc: 'Compact standard thermal roll' },
  { value: 100, label: '100 mm (Default)', desc: 'Recommended wider BAR N BOX receipt layout' },
  { value: 120, label: '120 mm', desc: 'Extra-wide thermal / counter print format' },
];

export function PaperSettingsForm({
  settings,
  onSaved,
}: {
  settings: GymSettings;
  onSaved: (next: GymSettings) => void;
}) {
  return <PaperSettingsFormInner key={`${settings.updatedAt}:${settings.paperWidthMm}`} settings={settings} onSaved={onSaved} />;
}

function PaperSettingsFormInner({
  settings,
  onSaved,
}: {
  settings: GymSettings;
  onSaved: (next: GymSettings) => void;
}) {
  const toast = useToast();
  const [width, setWidth] = useState<PaperWidthMm>(settings.paperWidthMm || 100);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const updated = await api.updatePaperWidth(width);
      onSaved(updated);
      toast.success(`Default receipt width set to ${width} mm.`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={save}>
      <p className="text-sm text-slate-600">
        Applies to new receipts, PDF downloads, and prints. Previously issued receipts keep their original layout width.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        {PAPER_WIDTHS.map((opt) => (
          <label
            key={opt.value}
            className="flex cursor-pointer flex-col gap-1 rounded-xl border border-slate-200 bg-white p-3.5 transition-colors hover:bg-slate-50 has-checked:border-ink has-checked:bg-ink/5 has-checked:ring-1 has-checked:ring-ink"
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <input
                type="radio"
                name="paperWidthMm"
                value={opt.value}
                checked={width === opt.value}
                onChange={() => setWidth(opt.value)}
              />
              {opt.label}
            </span>
            <span className="pl-5 text-xs text-slate-500">{opt.desc}</span>
          </label>
        ))}
      </div>
      <div className="flex justify-end">
        <button type="submit" className="btn-primary w-full sm:w-auto" disabled={busy}>
          <Icon name="save" />
          {busy ? 'Saving…' : 'Save paper width'}
        </button>
      </div>
    </form>
  );
}

export function MemberIdConfigForm({
  settings,
  onSaved,
}: {
  settings: GymSettings;
  onSaved: (next: GymSettings) => void;
}) {
  return <MemberIdConfigFormInner key={settings.updatedAt} settings={settings} onSaved={onSaved} />;
}

function formatPreviewSample(cfg: MemberIdConfigInput): string {
  const now = new Date();
  const ist = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const [y, m] = ist.split('-').map(Number);
  const fyStart = m >= 4 ? y : y - 1;
  const yy = (n: number) => String(n % 100).padStart(2, '0');
  const yearPart =
    cfg.memberIdYearMode === 'CALENDAR_YEAR'
      ? String(y)
      : cfg.memberIdYearMode === 'FINANCIAL_YEAR'
        ? `${yy(fyStart)}-${yy(fyStart + 1)}`
        : undefined;
  const seq = String(Math.max(1, cfg.memberIdStartNumber)).padStart(cfg.memberIdDigits, '0');
  return [cfg.memberIdPrefix.trim().toUpperCase() || 'BNB', yearPart, seq].filter(Boolean).join(cfg.memberIdSeparator);
}

function MemberIdConfigFormInner({
  settings,
  onSaved,
}: {
  settings: GymSettings;
  onSaved: (next: GymSettings) => void;
}) {
  const toast = useToast();
  const [cfg, setCfg] = useState<MemberIdConfigInput>({
    memberIdPrefix: settings.memberIdPrefix || 'BNB',
    memberIdSeparator: (['', '-', '/', '_'].includes(settings.memberIdSeparator)
      ? settings.memberIdSeparator
      : '-') as MemberIdConfigInput['memberIdSeparator'],
    memberIdDigits: settings.memberIdDigits || 4,
    memberIdStartNumber: settings.memberIdStartNumber || 1,
    memberIdYearMode: settings.memberIdYearMode || 'NONE',
  });
  const [busy, setBusy] = useState(false);

  const previewKey = JSON.stringify(cfg);
  const preview = useApi(
    () =>
      api.previewMemberId({
        prefix: cfg.memberIdPrefix.trim().toUpperCase() || 'BNB',
        separator: cfg.memberIdSeparator,
        digits: cfg.memberIdDigits,
        startNumber: cfg.memberIdStartNumber,
        yearMode: cfg.memberIdYearMode,
      }),
    `member-id-preview:${previewKey}`,
  );

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const prefix = cfg.memberIdPrefix.trim().toUpperCase();
    if (!/^[A-Z0-9]{1,12}$/.test(prefix)) {
      return toast.warning('Prefix must be 1–12 letters or numbers.');
    }
    setBusy(true);
    try {
      const updated = await api.updateMemberIdConfig({ ...cfg, memberIdPrefix: prefix });
      onSaved(updated);
      toast.success('Member ID configuration saved.');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={save}>
      <p className="text-sm text-slate-600">
        Applies to new members only. Existing members keep their issued Member IDs.
      </p>

      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
        <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">Format preview</p>
        <p className="mt-1 font-mono text-lg font-semibold text-slate-900">
          {preview.data?.sample ?? formatPreviewSample(cfg)}
        </p>
        {preview.data && (
          <p className="mt-0.5 text-xs text-slate-500">
            Next sequence #{preview.data.nextSequence} ({preview.data.scopeKey})
          </p>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label className="label" htmlFor="mid-prefix">Prefix *</label>
          <input
            id="mid-prefix"
            className="input uppercase"
            required
            maxLength={12}
            pattern="[A-Za-z0-9]{1,12}"
            value={cfg.memberIdPrefix}
            onChange={(e) =>
              setCfg((c) => ({ ...c, memberIdPrefix: e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase() }))
            }
          />
        </div>
        <div>
          <label className="label" htmlFor="mid-sep">Separator</label>
          <select
            id="mid-sep"
            className="input"
            value={cfg.memberIdSeparator}
            onChange={(e) =>
              setCfg((c) => ({ ...c, memberIdSeparator: e.target.value as MemberIdConfigInput['memberIdSeparator'] }))
            }
          >
            {SEPARATORS.map((s) => (
              <option key={s.label} value={s.value}>{s.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="mid-digits">Number of digits *</label>
          <input
            id="mid-digits"
            type="number"
            className="input"
            min={3}
            max={8}
            required
            value={cfg.memberIdDigits}
            onChange={(e) =>
              setCfg((c) => ({ ...c, memberIdDigits: Math.min(8, Math.max(3, Number(e.target.value) || 4)) }))
            }
          />
        </div>
        <div>
          <label className="label" htmlFor="mid-start">Starting number *</label>
          <input
            id="mid-start"
            type="number"
            className="input"
            min={1}
            max={999999}
            required
            value={cfg.memberIdStartNumber}
            onChange={(e) =>
              setCfg((c) => ({ ...c, memberIdStartNumber: Math.max(1, Number(e.target.value) || 1) }))
            }
          />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="mid-year">Year component</label>
          <select
            id="mid-year"
            className="input"
            value={cfg.memberIdYearMode}
            onChange={(e) => setCfg((c) => ({ ...c, memberIdYearMode: e.target.value as MemberIdYearMode }))}
          >
            {YEAR_MODES.map((ym) => (
              <option key={ym.value} value={ym.value}>
                {ym.label} (e.g. {ym.example})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex justify-end">
        <button type="submit" className="btn-primary w-full sm:w-auto" disabled={busy}>
          <Icon name="save" />
          {busy ? 'Saving…' : 'Save ID format'}
        </button>
      </div>
    </form>
  );
}

export function MembershipPlansManager({ onChanged }: { onChanged?: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [reloadKey, setReloadKey] = useState(0);
  const [showArchived, setShowArchived] = useState(false);
  const plans = useApi(() => api.listAdminPlans(true, true), `admin-plans:${reloadKey}`);

  const [editing, setEditing] = useState<MembershipPlan | null>(null);
  const [planCode, setPlanCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [durationValue, setDurationValue] = useState('1');
  const [durationUnit, setDurationUnit] = useState<DurationUnit>('MONTHS');
  const [pricingType, setPricingType] = useState<PricingType>('FIXED');
  const [price, setPrice] = useState('');
  const [displayOrder, setDisplayOrder] = useState('0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  function resetForm() {
    setEditing(null);
    setPlanCode('');
    setName('');
    setDescription('');
    setDurationValue('1');
    setDurationUnit('MONTHS');
    setPricingType('FIXED');
    setPrice('');
    setDisplayOrder('0');
    setError(undefined);
  }

  function startEdit(p: MembershipPlan) {
    setEditing(p);
    setPlanCode(p.planCode);
    setName(p.name);
    setDescription(p.description ?? '');
    setDurationValue(String(p.durationValue));
    setDurationUnit(p.durationUnit);
    setPricingType(p.pricingType);
    setPrice(p.price);
    setDisplayOrder(String(p.displayOrder));
    setError(undefined);
  }

  async function savePlan(e: React.FormEvent) {
    e.preventDefault();
    const code = planCode.trim().toUpperCase();
    const trimmedName = name.trim();
    if (!/^[A-Z0-9][A-Z0-9_-]{1,29}$/.test(code)) {
      return setError('Plan code must be 2–30 uppercase letters, numbers, - or _.');
    }
    if (!trimmedName) return setError('Plan name is required.');
    const resolvedPrice = pricingType === 'VARIABLE' ? (price.trim() || '0') : price.trim();
    if (pricingType === 'FIXED' && (!resolvedPrice || Number(resolvedPrice) <= 0)) {
      return setError('Fixed plans require a price above ₹0.');
    }

    setBusy(true);
    setError(undefined);
    try {
      const payload = {
        planCode: code,
        name: trimmedName,
        description: description.trim() || undefined,
        durationValue: Math.max(1, Number(durationValue) || 1),
        durationUnit,
        pricingType,
        price: resolvedPrice,
        displayOrder: Math.max(0, Number(displayOrder) || 0),
      };
      if (editing) {
        await api.updatePlan(editing.id, payload);
        toast.success('Membership plan updated.');
      } else {
        await api.createPlan(payload);
        toast.success('Membership plan created.');
      }
      resetForm();
      setReloadKey((n) => n + 1);
      onChanged?.();
    } catch (err) {
      const msg = errorMessage(err);
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(p: MembershipPlan) {
    setBusy(true);
    try {
      await api.updatePlan(p.id, { active: !p.active });
      toast.info(p.active ? `${p.name} deactivated.` : `${p.name} activated.`);
      setReloadKey((n) => n + 1);
      onChanged?.();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function archivePlan(p: MembershipPlan) {
    await confirm({
      title: `Archive "${p.name}"?`,
      description: 'Archived plans cannot be assigned to new members or receipts. Existing members and historical receipts keep their data.',
      confirmLabel: 'Archive plan',
      tone: 'danger',
      successMessage: `${p.name} archived.`,
      onConfirm: async () => {
        await api.archivePlan(p.id);
        setReloadKey((n) => n + 1);
        onChanged?.();
      },
    });
  }

  async function restorePlan(p: MembershipPlan) {
    setBusy(true);
    try {
      await api.restorePlan(p.id);
      toast.success(`${p.name} restored.`);
      setReloadKey((n) => n + 1);
      onChanged?.();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const visiblePlans = (plans.data ?? []).filter((p) => (showArchived ? true : !p.archivedAt));

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        Configure membership plans, fixed or trainer-variable pricing, and durations. Price updates affect future bills only.
      </p>

      <form className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-12" onSubmit={savePlan}>
        <div className="sm:col-span-4">
          <label className="label" htmlFor="plan-name">{editing ? 'Edit plan name *' : 'Plan name *'}</label>
          <input id="plan-name" className="input" required maxLength={120} placeholder="Monthly" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="sm:col-span-3">
          <label className="label" htmlFor="plan-code">Plan code *</label>
          <input
            id="plan-code"
            className="input uppercase"
            required
            maxLength={30}
            placeholder="MONTHLY"
            value={planCode}
            onChange={(e) => setPlanCode(e.target.value.toUpperCase())}
          />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="plan-dur">Duration *</label>
          <input
            id="plan-dur"
            type="number"
            className="input"
            min={1}
            max={3650}
            required
            value={durationValue}
            onChange={(e) => setDurationValue(e.target.value)}
          />
        </div>
        <div className="sm:col-span-3">
          <label className="label" htmlFor="plan-unit">Unit *</label>
          <select id="plan-unit" className="input" value={durationUnit} onChange={(e) => setDurationUnit(e.target.value as DurationUnit)}>
            {DURATION_UNITS.map((u) => (
              <option key={u.value} value={u.value}>{u.label}</option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-3">
          <label className="label" htmlFor="plan-ptype">Pricing type *</label>
          <select id="plan-ptype" className="input" value={pricingType} onChange={(e) => setPricingType(e.target.value as PricingType)}>
            <option value="FIXED">Fixed</option>
            <option value="VARIABLE">Variable (trainer-based)</option>
          </select>
        </div>
        <div className="sm:col-span-3">
          <label className="label" htmlFor="plan-price">
            {pricingType === 'VARIABLE' ? 'Default / min price (₹)' : 'Price (₹) *'}
          </label>
          <input
            id="plan-price"
            className="input"
            inputMode="decimal"
            required={pricingType === 'FIXED'}
            placeholder={pricingType === 'VARIABLE' ? '0' : '4000'}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="plan-order">Order</label>
          <input
            id="plan-order"
            type="number"
            className="input"
            min={0}
            max={9999}
            value={displayOrder}
            onChange={(e) => setDisplayOrder(e.target.value)}
          />
        </div>
        <div className="sm:col-span-4">
          <label className="label" htmlFor="plan-desc">Description</label>
          <input id="plan-desc" className="input" maxLength={300} placeholder="Optional plan description" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>

        {error && <p className="alert sm:col-span-12" role="alert">{error}</p>}

        <div className="flex flex-wrap justify-end gap-2 sm:col-span-12">
          {editing && (
            <button type="button" className="btn w-full sm:w-auto" disabled={busy} onClick={resetForm}>
              Cancel
            </button>
          )}
          <button type="submit" className="btn-primary w-full sm:w-auto" disabled={busy}>
            <Icon name={editing ? 'save' : 'plus'} />
            {busy ? 'Saving…' : editing ? 'Update plan' : 'Add plan'}
          </button>
        </div>
      </form>

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-500">
          {visiblePlans.length} plan(s)
        </span>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
          Show archived
        </label>
      </div>

      {plans.error ? (
        <p className="alert" role="alert">{plans.error}</p>
      ) : !plans.data ? (
        <p className="text-sm text-slate-500">Loading plans…</p>
      ) : visiblePlans.length === 0 ? (
        <p className="rounded-lg border border-slate-200 px-4 py-6 text-center text-sm text-slate-500">
          No membership plans found.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {visiblePlans.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 px-3.5 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900">
                  <span>{p.name}</span>
                  <span className="chip bg-slate-100 font-mono text-[11px] text-slate-600">{p.planCode}</span>
                  {p.pricingType === 'VARIABLE' && (
                    <span className="chip bg-amber-100 text-amber-900">Variable</span>
                  )}
                  {p.archivedAt ? (
                    <span className="chip bg-red-100 text-red-800">Archived</span>
                  ) : !p.active ? (
                    <span className="chip bg-slate-100 text-slate-600">Inactive</span>
                  ) : null}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {p.durationValue} {p.durationUnit.toLowerCase()} ·{' '}
                  {p.pricingType === 'VARIABLE' ? 'Trainer variable rate' : inr(p.price)}
                  {p.description ? ` · ${p.description}` : ''}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {!p.archivedAt && (
                  <>
                    <button type="button" className="btn px-2.5 py-1.5 text-xs" disabled={busy} onClick={() => startEdit(p)}>
                      Edit
                    </button>
                    <button type="button" className="btn px-2.5 py-1.5 text-xs" disabled={busy} onClick={() => void toggleActive(p)}>
                      {p.active ? 'Deactivate' : 'Activate'}
                    </button>
                    <button type="button" className="btn px-2.5 py-1.5 text-xs text-red-700" disabled={busy} onClick={() => void archivePlan(p)}>
                      Archive
                    </button>
                  </>
                )}
                {p.archivedAt && (
                  <button type="button" className="btn px-2.5 py-1.5 text-xs" disabled={busy} onClick={() => void restorePlan(p)}>
                    Restore
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

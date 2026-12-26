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
} from '@/lib/api/types';
import { inr, ptMoney } from '@/lib/format';
import { validateDecimalInput, validateIntegerInput } from '@/lib/numeric';
import { useApi } from '@/lib/use-api';
import { Icon } from './icon';
import { NumericInput } from './numeric-input';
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
    if (busy) return;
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
  const [prefix, setPrefix] = useState(settings.memberIdPrefix || 'BNB');
  const [separator, setSeparator] = useState<MemberIdConfigInput['memberIdSeparator']>(
    (['', '-', '/', '_'].includes(settings.memberIdSeparator)
      ? settings.memberIdSeparator
      : '-') as MemberIdConfigInput['memberIdSeparator'],
  );
  const [digitsText, setDigitsText] = useState(String(settings.memberIdDigits || 4));
  const [startNumberText, setStartNumberText] = useState(String(settings.memberIdStartNumber || 1));
  const [yearMode, setYearMode] = useState<MemberIdYearMode>(settings.memberIdYearMode || 'NONE');
  const [touched, setTouched] = useState({ digits: false, start: false });
  const [busy, setBusy] = useState(false);

  const digitsCheck = validateIntegerInput(digitsText, {
    label: 'Number of digits',
    min: 3,
    max: 8,
  });
  const startCheck = validateIntegerInput(startNumberText, {
    label: 'Starting number',
    min: 1,
    max: 999999,
  });
  const cfgValid = digitsCheck.value !== undefined && startCheck.value !== undefined;
  const previewCfg: MemberIdConfigInput = {
    memberIdPrefix: prefix.trim().toUpperCase() || 'BNB',
    memberIdSeparator: separator,
    memberIdDigits: digitsCheck.value ?? (settings.memberIdDigits || 4),
    memberIdStartNumber: startCheck.value ?? (settings.memberIdStartNumber || 1),
    memberIdYearMode: yearMode,
  };

  const previewKey = cfgValid ? JSON.stringify(previewCfg) : '';
  const preview = useApi(
    () =>
      cfgValid
        ? api.previewMemberId({
            prefix: previewCfg.memberIdPrefix,
            separator: previewCfg.memberIdSeparator,
            digits: previewCfg.memberIdDigits,
            startNumber: previewCfg.memberIdStartNumber,
            yearMode: previewCfg.memberIdYearMode,
          })
        : Promise.resolve(null),
    previewKey ? `member-id-preview:${previewKey}` : '',
  );

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setTouched({ digits: true, start: true });
    const nextPrefix = prefix.trim().toUpperCase();
    if (!/^[A-Z0-9]{1,12}$/.test(nextPrefix)) {
      return toast.warning('Prefix must be 1–12 letters or numbers.');
    }
    if (digitsCheck.error) return toast.warning(digitsCheck.error);
    if (startCheck.error) return toast.warning(startCheck.error);

    setBusy(true);
    try {
      const updated = await api.updateMemberIdConfig({
        memberIdPrefix: nextPrefix,
        memberIdSeparator: separator,
        memberIdDigits: digitsCheck.value!,
        memberIdStartNumber: startCheck.value!,
        memberIdYearMode: yearMode,
      });
      onSaved(updated);
      toast.success('Member ID configuration saved.');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={save} noValidate>
      <p className="text-sm text-[#6E654E]">
        Applies to new members only. Existing members keep their issued Member IDs.
      </p>

      <div className="rounded-xl border border-[#DDD6C5] bg-[#F1F0E9]/70 px-4 py-3">
        <p className="text-xs font-medium tracking-wide text-[#6E654E] uppercase">Format preview</p>
        <p className="mt-1 font-mono text-lg font-semibold text-[#302B27]">
          {preview.data?.sample ?? formatPreviewSample(previewCfg)}
        </p>
        {preview.data && (
          <p className="mt-0.5 text-xs text-[#6E654E]">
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
            value={prefix}
            onChange={(e) => setPrefix(e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase())}
          />
        </div>
        <div>
          <label className="label" htmlFor="mid-sep">Separator</label>
          <select
            id="mid-sep"
            className="input"
            value={separator}
            onChange={(e) =>
              setSeparator(e.target.value as MemberIdConfigInput['memberIdSeparator'])
            }
          >
            {SEPARATORS.map((s) => (
              <option key={s.label} value={s.value}>{s.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="mid-digits">Number of digits *</label>
          <NumericInput
            id="mid-digits"
            mode="integer"
            min={3}
            max={8}
            required
            value={digitsText}
            error={touched.digits ? digitsCheck.error : undefined}
            onValueChange={setDigitsText}
            onBlur={() => setTouched((t) => ({ ...t, digits: true }))}
          />
          {touched.digits && digitsCheck.error && (
            <p id="mid-digits-error" className="mt-1 text-xs text-red-700" role="alert">
              {digitsCheck.error}
            </p>
          )}
        </div>
        <div>
          <label className="label" htmlFor="mid-start">Starting number *</label>
          <NumericInput
            id="mid-start"
            mode="integer"
            min={1}
            max={999999}
            required
            value={startNumberText}
            error={touched.start ? startCheck.error : undefined}
            onValueChange={setStartNumberText}
            onBlur={() => setTouched((t) => ({ ...t, start: true }))}
          />
          {touched.start && startCheck.error && (
            <p id="mid-start-error" className="mt-1 text-xs text-red-700" role="alert">
              {startCheck.error}
            </p>
          )}
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="mid-year">Year component</label>
          <select
            id="mid-year"
            className="input"
            value={yearMode}
            onChange={(e) => setYearMode(e.target.value as MemberIdYearMode)}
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
  const [reloadKey, setReloadKey] = useState(0);
  const plans = useApi(() => api.listAdminPlans(true, false), `admin-plans:${reloadKey}`);
  const settings = useApi(() => api.getSettings(), `admin-pt-settings:${reloadKey}`);

  const [editing, setEditing] = useState<MembershipPlan | null>(null);
  const [name, setName] = useState('');
  const [durationValue, setDurationValue] = useState('1');
  const [durationUnit, setDurationUnit] = useState<DurationUnit>('MONTHS');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  function resetForm() {
    setEditing(null);
    setName('');
    setDurationValue('1');
    setDurationUnit('MONTHS');
    setPrice('');
    setError(undefined);
  }

  function startEdit(p: MembershipPlan) {
    setEditing(p);
    setName(p.name);
    setDurationValue(String(p.durationValue));
    setDurationUnit(p.durationUnit);
    setPrice(p.price);
    setError(undefined);
  }

  async function savePlan(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const trimmedName = name.trim();
    if (!trimmedName) return setError('Plan name is required.');
    const priceCheck = validateDecimalInput(price, { label: 'Price' });
    if (priceCheck.error) return setError(priceCheck.error);
    const durCheck = validateIntegerInput(durationValue, {
      label: 'Duration',
      min: 1,
      max: 3650,
    });
    if (durCheck.error) return setError(durCheck.error);

    setBusy(true);
    setError(undefined);
    try {
      const payload = {
        name: trimmedName,
        durationValue: durCheck.value!,
        durationUnit,
        pricingType: editing ? editing.pricingType : ('FIXED' as const),
        price: priceCheck.value!,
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

  const allPlans = plans.data ?? [];
  const visiblePlans = allPlans.filter(
    (p) => p.pricingType !== 'VARIABLE' && p.planCode !== 'PT' && !p.archivedAt,
  );

  return (
    <div className="space-y-5">
      {settings.error ? (
        <p className="alert" role="alert">{settings.error}</p>
      ) : settings.data ? (
        <PersonalTrainingConfigCard
          key={`${settings.data.ptEnabled}:${settings.data.ptRatePerSession}:${settings.data.updatedAt}`}
          ptEnabled={settings.data.ptEnabled}
          ptRatePerSession={settings.data.ptRatePerSession}
          onSaved={() => {
            setReloadKey((n) => n + 1);
            onChanged?.();
          }}
        />
      ) : (
        <div className="rounded-xl border border-[#C9BD96] bg-[#E2DCC7]/40 p-4 text-sm text-[#6E654E]">
          Loading Personal Training configuration…
        </div>
      )}

      <div className="space-y-4">
        <div className="space-y-0.5">
          <h3 className="text-sm font-semibold text-[#302B27]">Membership Plans</h3>
          <p className="text-xs text-[#6E654E]">
            Fixed-price plans and durations. Updates apply to future receipts only.
          </p>
        </div>

        <form className="grid grid-cols-1 gap-3 rounded-xl border border-[#DDD6C5] bg-[#F1F0E9]/60 p-3.5 sm:grid-cols-2" onSubmit={savePlan} noValidate>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="plan-name">{editing ? 'Edit Plan Name *' : 'Plan Name *'}</label>
            <input id="plan-name" className="input" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="plan-price">Price (₹) *</label>
            <NumericInput
              id="plan-price"
              mode="decimal"
              required
              value={price}
              onValueChange={(v) => {
                setPrice(v);
                setError(undefined);
              }}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label" htmlFor="plan-dur">Duration *</label>
              <NumericInput
                id="plan-dur"
                mode="integer"
                min={1}
                max={3650}
                required
                value={durationValue}
                onValueChange={(v) => {
                  setDurationValue(v);
                  setError(undefined);
                }}
              />
            </div>
            <div>
              <label className="label" htmlFor="plan-unit">Unit *</label>
              <select id="plan-unit" className="input" value={durationUnit} onChange={(e) => setDurationUnit(e.target.value as DurationUnit)}>
                {DURATION_UNITS.map((u) => (
                  <option key={u.value} value={u.value}>{u.label}</option>
                ))}
              </select>
            </div>
          </div>

          {error && <p className="alert sm:col-span-2" role="alert">{error}</p>}

          <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end">
            {editing && (
              <button type="button" className="btn w-full sm:w-auto" disabled={busy} onClick={resetForm}>
                Cancel
              </button>
            )}
            <button type="submit" className="btn-primary w-full sm:w-auto" disabled={busy}>
              <Icon name={editing ? 'save' : 'plus'} />
              {busy ? 'Saving…' : editing ? 'Update Plan' : 'Create Plan'}
            </button>
          </div>
        </form>

        {plans.error ? (
          <p className="alert" role="alert">{plans.error}</p>
        ) : !plans.data ? (
          <p className="text-sm text-[#6E654E]">Loading plans…</p>
        ) : visiblePlans.length === 0 ? (
          <p className="rounded-lg border border-[#DDD6C5] px-4 py-6 text-center text-sm text-[#6E654E]">
            No membership plans found.
          </p>
        ) : (
          <>
            <div className="hidden overflow-x-auto rounded-xl border border-[#DDD6C5] bg-white sm:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#DDD6C5] bg-[#E2DCC7]/40 text-xs font-semibold text-[#51463F]">
                    <th className="px-4 py-3">Plan Name</th>
                    <th className="px-4 py-3">Price</th>
                    <th className="px-4 py-3">Duration</th>
                    <th className="px-4 py-3">Duration Unit</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEE9DC]">
                  {visiblePlans.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F7F5EE]">
                      <td className="px-4 py-3 font-medium text-[#302B27]">{p.name}</td>
                      <td className="px-4 py-3 font-semibold tabular-nums text-[#302B27]">{inr(p.price)}</td>
                      <td className="px-4 py-3 tabular-nums text-[#51463F]">{p.durationValue}</td>
                      <td className="px-4 py-3 text-[#51463F]">
                        {DURATION_UNITS.find((u) => u.value === p.durationUnit)?.label ?? p.durationUnit}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          className="btn min-h-8 px-2.5 py-1 text-xs"
                          disabled={busy}
                          onClick={() => startEdit(p)}
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-[#EEE9DC] rounded-xl border border-[#DDD6C5] bg-white sm:hidden">
              {visiblePlans.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-3.5 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[#302B27]">{p.name}</p>
                    <p className="mt-0.5 text-xs text-[#6E654E] tabular-nums">
                      {inr(p.price)} · {p.durationValue}{' '}
                      {DURATION_UNITS.find((u) => u.value === p.durationUnit)?.label ?? p.durationUnit}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn min-h-9 shrink-0 px-3 py-1.5 text-xs"
                    disabled={busy}
                    onClick={() => startEdit(p)}
                  >
                    Edit
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

function PersonalTrainingConfigCard({
  ptEnabled,
  ptRatePerSession,
  onSaved,
}: {
  ptEnabled: boolean;
  ptRatePerSession: string;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [rate, setRate] = useState(Number(ptRatePerSession) > 0 ? ptRatePerSession : '');
  const [enabled, setEnabled] = useState(ptEnabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const rateCheck = validateDecimalInput(rate, {
    label: 'Price per session',
    required: enabled,
  });
  const validRate = rateCheck.value !== undefined && !rateCheck.error;
  const exampleTotal = validRate ? String(Number(rateCheck.value) * 5) : null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (rateCheck.error) return setError(rateCheck.error);
    const trimmed = rateCheck.value;
    if (enabled && !trimmed) {
      return setError('Enter a price per session before enabling Personal Training.');
    }
    setBusy(true);
    setError(undefined);
    try {
      await api.updatePersonalTrainingSettings({
        ptEnabled: enabled,
        ...(trimmed ? { ptRatePerSession: trimmed } : {}),
      });
      toast.success('Personal Training settings saved.');
      onSaved();
    } catch (err) {
      const msg = errorMessage(err);
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={save}
      noValidate
      className="space-y-3 rounded-xl border border-[#C9BD96] bg-[#E2DCC7]/40 p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#302B27]">
            Personal Training Configuration
          </h3>
          <p className="text-xs text-[#6E654E]">
            Independent billable service. Duration (1–12 months) is informational only and does not affect the total or create a membership plan.
          </p>
        </div>
        <span
          className={`chip ${
            enabled && validRate
              ? 'bg-emerald-100 text-emerald-800'
              : 'bg-[#E2DCC7] text-[#51463F]'
          }`}
        >
          {enabled && validRate ? 'Active' : enabled ? 'Rate required' : 'Disabled'}
        </span>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <div className="min-w-0 sm:min-w-44 sm:flex-1">
          <label className="label" htmlFor="pt-rate-per-session">
            Price per Session (₹) *
          </label>
          <NumericInput
            id="pt-rate-per-session"
            mode="decimal"
            value={rate}
            onValueChange={(v) => {
              setRate(v);
              setError(undefined);
            }}
          />
        </div>
        <div className="shrink-0">
          <label className="flex min-h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg border border-[#DDD6C5] bg-white px-3 text-sm font-medium text-[#302B27]">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => {
                setEnabled(e.target.checked);
                setError(undefined);
              }}
            />
            Enable Personal Training
          </label>
        </div>
        <div className="w-full sm:w-auto sm:shrink-0">
          <button type="submit" className="btn-primary w-full sm:w-auto" disabled={busy}>
            <Icon name="save" className="size-4" />
            {busy ? 'Saving…' : 'Save settings'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#51463F] tabular-nums">
        <span>
          Current rate:{' '}
          <strong>
            {Number(ptRatePerSession) > 0 ? `${ptMoney(ptRatePerSession)} / session` : 'Not set'}
          </strong>
        </span>
        {exampleTotal && (
          <span>
            Example: 5 sessions &times; {ptMoney(rate.trim())} ={' '}
            <strong>{ptMoney(exampleTotal)}</strong>
          </span>
        )}
      </div>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

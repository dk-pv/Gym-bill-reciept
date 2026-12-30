'use client';

import { useEffect, useRef, useState } from 'react';
import { api, assetUrl, errorMessage } from '@/lib/api/client';
import type { AssetKind, CatalogueItem, GymSettings, GymSettingsInput } from '@/lib/api/types';
import { displayCatalogueName, inr, isLegacyMembershipCatalogueItem, isTemporaryCatalogueItem } from '@/lib/format';
import { validateDecimalInput } from '@/lib/numeric';
import {
  isReceiptDesignDirty,
  type ReceiptDesignDraft,
  toReceiptDesignDraft,
} from '@/lib/receipt-design-draft';
import { useApi } from '@/lib/use-api';
import { useDebounced } from '@/lib/use-debounced';
import { useConfirm } from './confirm-provider';
import { CountryCodePhoneInput } from './country-code-phone-input';
import { Icon } from './icon';
import { NumericInput } from './numeric-input';
import { CatalogueSkeleton, UpdatingIndicator } from './skeletons';
import { useToast } from './toast-provider';

const ALLOWED_FILE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_UPLOAD_BYTES = 500 * 1024;
const opt = (s: string) => s.trim() || undefined;

function settingsToInput(s: GymSettings): GymSettingsInput {
  return {
    businessName: s.businessName,
    address: s.address,
    city: s.city ?? '',
    state: s.state ?? '',
    pinCode: s.pinCode ?? '',
    phone: s.phone ?? '',
    email: s.email ?? '',
    headerText: s.headerText ?? '',
    receiptHeading: s.receiptHeading ?? '',
    receiptPrefix: s.receiptPrefix,
    receiptFooter: s.receiptFooter ?? '',
    validityLabel: s.validityLabel || 'MEMBERSHIP VALID THRU',
    thankYouMessage: s.thankYouMessage ?? '',
    showLogo: s.showLogo,
    logoSizePercent: s.logoSizePercent ?? 100,
    gstEnabled: s.gstEnabled,
    gstin: s.gstin ?? '',
    gstLegalName: s.gstLegalName ?? '',
    pricesIncludeGst: s.pricesIncludeGst,
  };
}

function buildSettingsPayload(f: GymSettingsInput): GymSettingsInput {
  return {
    businessName: f.businessName.trim(),
    address: f.address.trim(),
    city: opt(f.city ?? ''),
    state: opt(f.state ?? ''),
    pinCode: opt(f.pinCode ?? ''),
    phone: opt(f.phone ?? ''),
    email: opt(f.email ?? ''),
    headerText: opt(f.headerText ?? ''),
    receiptHeading: opt(f.receiptHeading ?? ''),
    receiptPrefix: f.receiptPrefix.trim().toUpperCase(),
    receiptFooter: opt(f.receiptFooter ?? ''),
    validityLabel: opt(f.validityLabel ?? '') ?? 'MEMBERSHIP VALID THRU',
    thankYouMessage: opt(f.thankYouMessage ?? ''),
    showLogo: f.showLogo ?? true,
    logoSizePercent: f.logoSizePercent ?? 100,
    gstEnabled: f.gstEnabled,
    gstin: opt(f.gstin ?? ''),
    gstLegalName: opt(f.gstLegalName ?? ''),
    pricesIncludeGst: f.pricesIncludeGst,
  };
}

export function BusinessDetailsForm({
  settings,
  onSaved,
}: {
  settings: GymSettings;
  onSaved: (next: GymSettings) => void;
}) {
  return <BusinessDetailsFormInner key={settings.updatedAt} settings={settings} onSaved={onSaved} />;
}

function BusinessDetailsFormInner({
  settings,
  onSaved,
}: {
  settings: GymSettings;
  onSaved: (next: GymSettings) => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<GymSettingsInput>(() => settingsToInput(settings));
  const [busy, setBusy] = useState(false);
  const bizLockRef = useRef(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();

  const set = <K extends keyof GymSettingsInput>(k: K) => (v: GymSettingsInput[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setNotice(undefined);
    setError(undefined);
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (bizLockRef.current || busy) return;
    bizLockRef.current = true;
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const updated = await api.updateSettings(buildSettingsPayload(form));
      onSaved(updated);
      setNotice('Business details updated.');
      toast.success('Business details updated.');
    } catch (err) {
      const msg = errorMessage(err);
      setError(msg);
      toast.error(msg);
    } finally {
      bizLockRef.current = false;
      setBusy(false);
    }
  }

  return (
    <form className="grid grid-cols-1 gap-3 sm:grid-cols-2" onSubmit={save}>
      <div>
        <label className="label" htmlFor="biz-name">Business name *</label>
        <input id="biz-name" className="input" required maxLength={120} value={form.businessName} onChange={(e) => set('businessName')(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="biz-prefix">Receipt prefix *</label>
        <input id="biz-prefix" className="input uppercase" required maxLength={4} pattern="[A-Za-z0-9]{1,4}" value={form.receiptPrefix} onChange={(e) => set('receiptPrefix')(e.target.value.toUpperCase())} />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="biz-addr">Address *</label>
        <textarea id="biz-addr" className="input min-h-20" required maxLength={500} value={form.address} onChange={(e) => set('address')(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="biz-city">City</label>
        <input id="biz-city" className="input" maxLength={80} value={form.city ?? ''} onChange={(e) => set('city')(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="biz-state">State</label>
        <input id="biz-state" className="input" maxLength={80} value={form.state ?? ''} onChange={(e) => set('state')(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="biz-pin">PIN code</label>
        <input id="biz-pin" className="input" maxLength={12} value={form.pinCode ?? ''} onChange={(e) => set('pinCode')(e.target.value)} />
      </div>
      <div className="min-w-0">
        <label className="label" htmlFor="biz-phone">Contact number</label>
        <CountryCodePhoneInput
          id="biz-phone"
          value={form.phone ?? ''}
          disabled={busy}
          onChange={(next) => set('phone')(next)}
        />
      </div>
      <div>
        <label className="label" htmlFor="biz-email">Email address</label>
        <input id="biz-email" type="email" className="input" maxLength={160} value={form.email ?? ''} onChange={(e) => set('email')(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="biz-header">Receipt header info</label>
        <input id="biz-header" className="input" maxLength={300} value={form.headerText ?? ''} onChange={(e) => set('headerText')(e.target.value)} />
      </div>

      <div className="sm:col-span-2 flex flex-wrap items-center gap-4 border-t border-slate-100 pt-2">
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <input type="checkbox" checked={form.gstEnabled} onChange={(e) => set('gstEnabled')(e.target.checked)} />
          Enable GST
        </label>
        {form.gstEnabled && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={form.pricesIncludeGst} onChange={(e) => set('pricesIncludeGst')(e.target.checked)} />
            Prices include GST
          </label>
        )}
      </div>

      {form.gstEnabled && (
        <>
          <div>
            <label className="label" htmlFor="biz-gstin">GSTIN *</label>
            <input id="biz-gstin" className="input uppercase" required maxLength={15} value={form.gstin ?? ''} onChange={(e) => set('gstin')(e.target.value.toUpperCase())} />
          </div>
          <div>
            <label className="label" htmlFor="biz-legal">GST legal name *</label>
            <input id="biz-legal" className="input" required maxLength={120} value={form.gstLegalName ?? ''} onChange={(e) => set('gstLegalName')(e.target.value)} />
          </div>
        </>
      )}

      {error && <p className="alert sm:col-span-2" role="alert">{error}</p>}
      {notice && <p className="text-sm text-emerald-800 sm:col-span-2" role="status">{notice}</p>}

      <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end">
        <button
          type="button"
          className="btn w-full sm:w-auto"
          disabled={busy}
          onClick={() => {
            setForm(settingsToInput(settings));
            setError(undefined);
            setNotice(undefined);
          }}
        >
          Cancel
        </button>
        <button type="submit" className="btn-primary w-full sm:w-auto" disabled={busy}>
          <Icon name={busy ? 'spinner' : 'save'} className={busy ? 'size-4 animate-spin' : 'size-4'} />
          {busy ? 'Saving…' : 'Save details'}
        </button>
      </div>
    </form>
  );
}

export type { ReceiptDesignDraft };

export function ReceiptDesignForm({
  settings,
  onSaved,
  onDraftChange,
}: {
  settings: GymSettings;
  onSaved: (next: GymSettings) => void;
  onDraftChange?: (draft: ReceiptDesignDraft | null) => void;
}) {
  return (
    <ReceiptDesignFormInner
      key={settings.updatedAt}
      settings={settings}
      onSaved={onSaved}
      onDraftChange={onDraftChange}
    />
  );
}

function ReceiptDesignFormInner({
  settings,
  onSaved,
  onDraftChange,
}: {
  settings: GymSettings;
  onSaved: (next: GymSettings) => void;
  onDraftChange?: (draft: ReceiptDesignDraft | null) => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<GymSettingsInput>(() => settingsToInput(settings));
  const [busy, setBusy] = useState(false);
  const designLockRef = useRef(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();

  const logoSize = form.logoSizePercent ?? 100;
  const savedDraft = toReceiptDesignDraft(settings);
  const currentDraft = toReceiptDesignDraft(form);
  const isDirty = isReceiptDesignDirty(currentDraft, savedDraft);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const set = <K extends keyof GymSettingsInput>(k: K) => (v: GymSettingsInput[K]) => {
    // Keep setForm pure: never invoke parent state callbacks inside a state updater function.
    const next = { ...form, [k]: v };
    const nextDraft = toReceiptDesignDraft(next);
    setForm(next);
    onDraftChange?.(isReceiptDesignDirty(nextDraft, savedDraft) ? nextDraft : null);
    setNotice(undefined);
    setError(undefined);
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (designLockRef.current || busy) return;
    designLockRef.current = true;
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const updated = await api.updateSettings(buildSettingsPayload(form));
      onDraftChange?.(null);
      onSaved(updated);
      setNotice('Receipt design saved.');
      toast.success('Receipt design saved.');
    } catch (err) {
      const msg = errorMessage(err);
      setError(msg);
      toast.error(msg);
    } finally {
      designLockRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="space-y-4 border-b border-[#EEE9DC] pb-4">
        <AssetSlot kind="LOGO" label="Business logo" currentUrl={settings.logoUrl} onUpdated={onSaved} />

        <div className="space-y-2 rounded-lg border border-[#EEE9DC] bg-[#F7F5EE]/60 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-sm font-medium text-[#302B27]" htmlFor="des-logo-size">
              Business Logo Size
            </label>
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-white px-2 py-0.5 text-xs font-semibold tabular-nums text-[#51463F] ring-1 ring-[#DDD6C5]">
                {logoSize}%
              </span>
              <button
                type="button"
                className="btn min-h-8 px-2.5 py-1 text-xs"
                disabled={busy || logoSize === 100}
                onClick={() => set('logoSizePercent')(100)}
              >
                Reset to Default
              </button>
            </div>
          </div>
          <input
            id="des-logo-size"
            type="range"
            min={50}
            max={180}
            step={5}
            disabled={busy}
            value={logoSize}
            onChange={(e) => set('logoSizePercent')(Number(e.target.value))}
            className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-[#DDD6C5] accent-[#51463F] disabled:cursor-not-allowed disabled:opacity-50"
          />
          <div className="flex justify-between text-[11px] tabular-nums text-[#6E654E]">
            <span>50%</span>
            <span>100% (Default)</span>
            <span>180%</span>
          </div>
          <p className="text-xs text-[#6E654E]">
            Applies to preview, print, and PDF. Preserves original aspect ratio and never exceeds receipt width.
          </p>
        </div>
      </div>

      <form className="grid grid-cols-1 gap-3 sm:grid-cols-2" onSubmit={save}>
        <div>
          <label className="label" htmlFor="des-heading">Receipt heading</label>
          <input id="des-heading" className="input" maxLength={120} placeholder={settings.businessName} value={form.receiptHeading ?? ''} onChange={(e) => set('receiptHeading')(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="des-validity">Membership validity label</label>
          <input id="des-validity" className="input" maxLength={60} value={form.validityLabel ?? ''} onChange={(e) => set('validityLabel')(e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="des-thanks">Thank-you message</label>
          <input id="des-thanks" className="input" maxLength={300} value={form.thankYouMessage ?? ''} onChange={(e) => set('thankYouMessage')(e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="des-footer">Footer text</label>
          <textarea id="des-footer" className="input min-h-20" maxLength={300} value={form.receiptFooter ?? ''} onChange={(e) => set('receiptFooter')(e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <input type="checkbox" checked={form.showLogo !== false} onChange={(e) => set('showLogo')(e.target.checked)} />
            Show business logo on receipts
          </label>
        </div>

        {error && <p className="alert sm:col-span-2" role="alert">{error}</p>}
        {notice && <p className="text-sm text-emerald-800 sm:col-span-2" role="status">{notice}</p>}

        <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="btn w-full sm:w-auto"
            disabled={busy}
            onClick={() => {
              setForm(settingsToInput(settings));
              onDraftChange?.(null);
              setError(undefined);
              setNotice(undefined);
            }}
          >
            Cancel
          </button>
          <button type="submit" className="btn-primary w-full sm:w-auto" disabled={busy}>
            <Icon name={busy ? 'spinner' : 'save'} className={busy ? 'size-4 animate-spin' : 'size-4'} />
            {busy ? 'Saving…' : 'Save design'}
          </button>
        </div>
      </form>
    </div>
  );
}

function AssetSlot({
  kind,
  label,
  currentUrl,
  onUpdated,
}: {
  kind: AssetKind;
  label: string;
  currentUrl: string | null;
  onUpdated: (next: GymSettings) => void;
}) {
  const confirm = useConfirm();
  const toast = useToast();
  const [staged, setStaged] = useState<{ file: File; preview: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    return () => {
      if (staged) URL.revokeObjectURL(staged.preview);
    };
  }, [staged]);

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    setError(undefined);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!ALLOWED_FILE_TYPES.has(file.type)) {
      return setError('Use PNG, JPG, JPEG, or WebP.');
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return setError('Image must be 500 KB or smaller.');
    }
    setStaged({ file, preview: URL.createObjectURL(file) });
  }

  async function saveUpload() {
    if (!staged || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await api.uploadAsset(kind, staged.file);
      const next = await api.getSettings();
      onUpdated(next);
      setStaged(null);
      toast.success(`${label} updated.`);
    } catch (err) {
      const msg = errorMessage(err);
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function removeCurrent() {
    await confirm({
      title: `Remove ${label.toLowerCase()}?`,
      description: `This removes the ${label.toLowerCase()} from new receipts. Existing receipts keep their original snapshot.`,
      confirmLabel: 'Remove',
      tone: 'danger',
      successMessage: `${label} removed.`,
      onConfirm: async () => {
        setBusy(true);
        setError(undefined);
        try {
          await api.removeAsset(kind);
          onUpdated(await api.getSettings());
        } finally {
          setBusy(false);
        }
      },
    });
  }

  const shownUrl = staged ? staged.preview : currentUrl ? assetUrl(currentUrl) : null;

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-slate-200 p-3 sm:flex-row sm:items-center sm:gap-4">
      <div className="grid h-24 w-full shrink-0 place-items-center overflow-hidden rounded-md bg-slate-50 p-2 sm:w-40">
        {shownUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shownUrl} alt={label} className="max-h-20 max-w-full object-contain" />
        ) : (
          <span className="text-xs text-slate-400">None</span>
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <p className="text-sm font-medium text-slate-800">{label}</p>
        {error && <p className="text-xs text-red-700" role="alert">{error}</p>}
        <div className="flex flex-wrap gap-1.5">
          <label className="btn cursor-pointer px-2.5 py-1.5 text-xs">
            <Icon name="upload" className="size-3.5" />
            {currentUrl ? 'Replace' : 'Upload'}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy} onChange={onFile} />
          </label>
          {staged && (
            <>
              <button type="button" className="btn-primary px-2.5 py-1.5 text-xs" disabled={busy} onClick={saveUpload}>
                {busy && <Icon name="spinner" className="size-3.5 animate-spin" />}
                {busy ? 'Uploading…' : 'Save'}
              </button>
              <button type="button" className="btn px-2.5 py-1.5 text-xs" disabled={busy} onClick={() => setStaged(null)}>
                Cancel
              </button>
            </>
          )}
          {!staged && currentUrl && (
            <button type="button" className="btn px-2.5 py-1.5 text-xs text-red-700" disabled={busy} onClick={removeCurrent}>
              Remove
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function CatalogueManager({
  onChanged,
  gstEnabled = false,
  productsOnly = false,
}: {
  onChanged?: () => void;
  gstEnabled?: boolean;
  productsOnly?: boolean;
}) {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search.trim(), 250);
  const [reloadKey, setReloadKey] = useState(0);
  const items = useApi(
    (signal) => api.listAdminCatalogue(debouncedSearch || undefined, productsOnly, { signal }),
    `admin-cat:${productsOnly}:${debouncedSearch}:${reloadKey}`,
  );
  const [editing, setEditing] = useState<CatalogueItem | null>(null);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [gstRate, setGstRate] = useState('0');
  const [sacCode, setSacCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const catLockRef = useRef(false);
  const [error, setError] = useState<string>();

  function startNew() {
    setEditing(null);
    setName('');
    setPrice('');
    setGstRate('0');
    setSacCode('');
    setError(undefined);
  }

  function startEdit(item: CatalogueItem) {
    setEditing(item);
    setName(item.name);
    setPrice(item.price);
    setGstRate(item.gstRate);
    setSacCode(item.sacCode ?? '');
    setError(undefined);
  }

  async function saveItem() {
    if (catLockRef.current || busy) return;
    if (!name.trim()) {
      return setError('Name is required.');
    }
    const priceCheck = validateDecimalInput(price, { label: 'Price', allowZero: true });
    if (priceCheck.error) {
      return setError(priceCheck.error);
    }
    const gstCheck = gstEnabled
      ? validateDecimalInput(gstRate, {
          label: 'GST %',
          allowZero: true,
          max: 100,
          required: false,
        })
      : {};
    if (gstCheck.error) {
      return setError(gstCheck.error);
    }
    catLockRef.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const payload = {
        name: name.trim(),
        price: priceCheck.value!,
        ...(gstEnabled ? { gstRate: gstCheck.value ?? '0', sacCode: sacCode.trim() || undefined } : {}),
      };
      if (editing) {
        await api.updateCatalogueItem(editing.id, payload);
        toast.success('Catalogue item updated.');
      } else {
        await api.createCatalogueItem(payload);
        toast.success('Catalogue item added.');
      }
      startNew();
      setReloadKey((n) => n + 1);
      onChanged?.();
    } catch (err) {
      const msg = errorMessage(err);
      setError(msg);
      toast.error(msg);
    } finally {
      catLockRef.current = false;
      setBusy(false);
    }
  }

  async function toggleActive(item: CatalogueItem) {
    if (catLockRef.current || busy) return;
    catLockRef.current = true;
    setBusy(true);
    setTogglingId(item.id);
    setError(undefined);
    try {
      await api.updateCatalogueItem(item.id, { active: !item.active });
      toast.info(item.active ? 'Catalogue item deactivated.' : 'Catalogue item activated.');
      setReloadKey((n) => n + 1);
      onChanged?.();
    } catch (err) {
      const msg = errorMessage(err);
      setError(msg);
      toast.error(msg);
    } finally {
      catLockRef.current = false;
      setTogglingId(null);
      setBusy(false);
    }
  }

  const visibleItems = (items.data ?? []).filter(
    (item) => !productsOnly || (!item.membershipPlan && !isLegacyMembershipCatalogueItem(item.name)),
  );

  return (
    <div className="space-y-4">
      <div
        className="grid grid-cols-1 gap-3 rounded-lg border border-[#DDD6C5] bg-[#F1F0E9]/70 p-3 sm:grid-cols-2"
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void saveItem();
          }
        }}
      >
        <div className="sm:col-span-2">
          <label className="label" htmlFor="cat-name">
            {editing ? 'Edit name' : productsOnly ? 'New product name' : 'New item name'}
          </label>
          <input id="cat-name" className="input" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="cat-price">Price (₹)</label>
          <NumericInput
            id="cat-price"
            mode="decimal"
            value={price}
            onValueChange={(v) => {
              setPrice(v);
              setError(undefined);
            }}
          />
        </div>
        {gstEnabled && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label" htmlFor="cat-gst">GST %</label>
              <NumericInput
                id="cat-gst"
                mode="decimal"
                max={100}
                value={gstRate}
                onValueChange={(v) => {
                  setGstRate(v);
                  setError(undefined);
                }}
              />
            </div>
            <div>
              <label className="label" htmlFor="cat-sac">SAC</label>
              <input id="cat-sac" className="input" maxLength={8} value={sacCode} onChange={(e) => setSacCode(e.target.value)} />
            </div>
          </div>
        )}
        <div className={`flex flex-col-reverse gap-2 sm:flex-row sm:items-end sm:justify-end ${gstEnabled ? 'sm:col-span-2' : ''}`}>
          {editing && (
            <button type="button" className="btn w-full sm:w-auto" disabled={busy} onClick={startNew}>
              Cancel
            </button>
          )}
          <button type="button" className="btn-primary w-full sm:w-auto" disabled={busy} onClick={() => void saveItem()}>
            <Icon
              name={busy && !togglingId ? 'spinner' : editing ? 'save' : 'plus'}
              className={busy && !togglingId ? 'size-4 animate-spin' : 'size-4'}
            />
            {busy && !togglingId
              ? editing
                ? 'Updating…'
                : 'Adding…'
              : editing
                ? 'Update'
                : productsOnly
                  ? 'Add product'
                  : 'Add item'}
          </button>
        </div>
        {error && <p className="alert sm:col-span-2" role="alert">{error}</p>}
      </div>

      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#887E63]" />
        <input
          className="input pl-9"
          placeholder={productsOnly ? 'Search products…' : 'Search catalogue…'}
          aria-label={productsOnly ? 'Search products' : 'Search catalogue'}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {items.loading && items.data && (
        <div className="flex justify-end">
          <UpdatingIndicator />
        </div>
      )}

      {items.error ? (
        <div className="alert flex flex-wrap items-center justify-between gap-2" role="alert">
          <span>{items.error}</span>
          <button type="button" className="btn min-h-8 px-2.5 py-1 text-xs" onClick={items.reload}>
            Retry
          </button>
        </div>
      ) : !items.data ? (
        <CatalogueSkeleton />
      ) : visibleItems.length === 0 ? (
        <p className="rounded-lg border border-[#DDD6C5] px-4 py-6 text-center text-sm text-[#6E654E]">
          {search.trim()
            ? 'No matching items found.'
            : productsOnly
              ? 'No products yet.'
              : 'No catalogue items yet.'}
        </p>
      ) : (
        <ul className="divide-y divide-[#EEE9DC] rounded-lg border border-[#DDD6C5]">
          {visibleItems.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-[#302B27]">
                  <span>{displayCatalogueName(item.name)}</span>
                  {item.membershipPlan && !productsOnly && (
                    <span className="chip bg-[#E2DCC7] text-[#51463F]">Plan</span>
                  )}
                  {isTemporaryCatalogueItem(item.name) && (
                    <span className="chip bg-amber-100 text-amber-900">Test</span>
                  )}
                  {!item.active && (
                    <span className="chip bg-[#F1F0E9] text-[#6E654E]">Inactive</span>
                  )}
                </p>
                <p className="text-xs text-[#6E654E]">{inr(item.price)}</p>
              </div>
              <button type="button" className="btn min-h-9 px-2.5 py-1.5 text-xs" disabled={busy} onClick={() => startEdit(item)}>
                Edit
              </button>
              <button
                type="button"
                className="btn min-h-9 px-2.5 py-1.5 text-xs"
                disabled={busy}
                onClick={() => toggleActive(item)}
              >
                {togglingId === item.id && <Icon name="spinner" className="size-3.5 animate-spin" />}
                {togglingId === item.id
                  ? 'Updating…'
                  : item.active
                    ? 'Deactivate'
                    : 'Activate'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

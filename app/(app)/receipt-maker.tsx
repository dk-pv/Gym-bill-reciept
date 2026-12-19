'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useAuth } from '@/components/auth-provider';
import { BusinessDetailsForm, CatalogueManager, ReceiptDesignForm } from '@/components/admin-forms';
import { BnbReceipt, useMixcase } from '@/components/bnb-receipt';
import { Icon, type IconName } from '@/components/icon';
import { ReceiptActions } from '@/components/receipt-actions';
import { SheetBadge, SheetSyncLine } from '@/components/sheets-status';
import { ApiError, api, errorMessage } from '@/lib/api/client';
import type { ActivePaymentMethod, CardType, CatalogueItem, DraftPdfInput, GymSettings, Issuer, Quote, Receipt, ReceiptInput, ReceiptSummary, SheetStatus } from '@/lib/api/types';
import { CARD_TYPES, PAYMENT_METHODS } from '@/lib/api/types';
import { cardLastFourProblem, displayCatalogueName, inr, receiptDate, receiptDay, receiptTime, upiIdProblem } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { useDebounced } from '@/lib/use-debounced';

const MONEY = /^\d{1,10}(\.\d{1,2})?$/;
const optional = (s: string) => s.trim() || undefined;
const money = (s: string) => (MONEY.test(s) ? s : undefined);

interface Form {
  memberName: string;
  memberCode: string;
  membershipType: string;
  membershipEnd: string;
  lines: { catalogueItemId: string; quantity: number }[];
  discount: string;
  paymentMethod: ActivePaymentMethod;
  amountReceived: string;
  cardType: CardType | '';
  cardLastFour: string;
  upiId: string;
  showPaymentDetails: boolean;
  /** Why a saved receipt is being corrected (reissue only). */
  reason: string;
}

const EMPTY: Form = {
  memberName: '',
  memberCode: '',
  membershipType: '',
  membershipEnd: '',
  lines: [],
  discount: '',
  paymentMethod: 'CASH',
  amountReceived: '',
  cardType: '',
  cardLastFour: '',
  upiId: '',
  showPaymentDetails: true,
  reason: '',
};

const fromReceipt = (r: Receipt): Form => ({
  ...EMPTY,
  memberName: r.memberName,
  memberCode: r.memberCode ?? '',
  membershipType: r.membershipType ?? '',
  membershipEnd: r.membershipEnd?.slice(0, 10) ?? '',
  lines: r.items.map((i) => ({ catalogueItemId: i.catalogueItemId, quantity: i.quantity })),
  discount: r.discount === '0' ? '' : r.discount,
  paymentMethod: r.paymentMethod === 'BANK_TRANSFER' ? 'CASH' : r.paymentMethod,
  amountReceived: r.paymentMethod === 'CASH' ? r.amountReceived : '',
  cardType: r.cardType ?? '',
  cardLastFour: r.cardLastFour ?? '',
  upiId: r.upiId ?? '',
  showPaymentDetails: r.showPaymentDetails ?? true,
});

const issuerOf = ({
  businessName,
  address,
  city,
  state,
  pinCode,
  phone,
  email,
  headerText,
  receiptHeading,
  validityLabel,
  thankYouMessage,
  showLogo,
  logoSha256,
  logoAssetId,
  logoUrl,
  headerImageAssetId,
  headerImageUrl,
  receiptAssetId,
  receiptAssetUrl,
  gstin,
  gstLegalName,
  receiptFooter,
}: GymSettings): Issuer => ({
  businessName,
  address,
  city,
  state,
  pinCode,
  phone,
  email,
  headerText,
  receiptHeading,
  validityLabel,
  thankYouMessage,
  showLogo,
  logoSha256,
  logoAssetId,
  logoUrl,
  headerImageAssetId,
  headerImageUrl,
  receiptAssetId,
  receiptAssetUrl,
  gstin,
  gstLegalName,
  receiptFooter,
});

/** Loads what the editor needs. `?reissue=<id>` corrects a saved receipt (void and replace). */
export default function ReceiptMaker() {
  const router = useRouter();
  const reissueId = useSearchParams().get('reissue');
  const [run, setRun] = useState(0);
  const catalogue = useApi(() => api.listCatalogue(), 'catalogue');
  const settings = useApi(() => api.getSettings(), 'settings');
  const original = useApi<Receipt | null>(
    () => (reissueId ? api.getReceipt(reissueId) : Promise.resolve(null)),
    `original:${reissueId}`,
  );

  const error = catalogue.error ?? settings.error ?? original.error;
  if (error) {
    // The form stays closed until the items and header load: nothing can be saved meanwhile.
    return (
      <div className="alert space-y-2" role="alert">
        <p>{error}</p>
        <button
          type="button"
          className="btn"
          onClick={() => [catalogue, settings, original].forEach((r) => r.reload())}
        >
          Try again
        </button>
      </div>
    );
  }
  if (!catalogue.data || !settings.data || original.loading) return <p className="text-sm text-slate-500">Loading…</p>;
  if (!catalogue.data.length) {
    return <p className="notice">No items available.</p>;
  }
  return (
    <Editor
      key={`${reissueId}:${run}`}
      catalogue={catalogue.data}
      settings={settings.data}
      issuer={issuerOf(settings.data)}
      gstEnabled={settings.data.gstEnabled}
      original={original.data ?? null}
      onPricesChanged={catalogue.reload}
      onSettingsChanged={settings.reload}
      onReset={() => (reissueId ? router.replace('/') : setRun((n) => n + 1))}
    />
  );
}

/** The current time, for the draft receipt's date and time (to the second, as printed). */
function useNow() {
  const [now, setNow] = useState(() => new Date().toISOString());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date().toISOString()), 1_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function Editor({
  catalogue,
  settings,
  issuer,
  gstEnabled,
  original,
  onPricesChanged,
  onSettingsChanged,
  onReset,
}: {
  catalogue: CatalogueItem[];
  settings: GymSettings;
  issuer: Issuer;
  gstEnabled: boolean;
  original: Receipt | null;
  /** The server quoted a price the loaded catalogue does not show: load it again. */
  onPricesChanged: () => void;
  onSettingsChanged: () => void;
  onReset: () => void;
}) {
  const { admin } = useAuth();
  const [manageCatalogue, setManageCatalogue] = useState(false);
  const byId = new Map(catalogue.map((i) => [i.id, i]));
  const initial = original ? fromReceipt(original) : EMPTY;
  const [form, setForm] = useState(initial);
  const [saved, setSaved] = useState<Receipt | null>(null);
  const [sheetStatus, setSheetStatus] = useState<SheetStatus | null | undefined>();
  /** The server quote the user is asked to confirm, and why it differs from the preview, if it does. */
  const [confirm, setConfirm] = useState<{ quote: Quote; note?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  /** Phones show the editor or the preview (with the buttons), not both. */
  const [view, setView] = useState<'edit' | 'preview'>('edit');
  // One idempotency key per distinct submission: retrying reuses it, so a receipt is saved once.
  const attempt = useRef<{ payload: string; key: string } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const now = useNow();
  const asideRef = useRef<HTMLElement>(null);
  const mixcase = useMixcase();

  const set = <K extends keyof Form>(field: K) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));
  const setLines = (update: (lines: Form['lines']) => Form['lines']) => setForm((f) => ({ ...f, lines: update(f.lines) }));
  const cash = form.paymentMethod === 'CASH';
  const card = form.paymentMethod === 'CARD';
  const upi = form.paymentMethod === 'UPI';

  function selectPaymentMethod(method: ActivePaymentMethod) {
    setForm((f) => ({
      ...f,
      paymentMethod: method,
      ...(method !== 'CASH' ? { amountReceived: '' } : {}),
      ...(method !== 'CARD' ? { cardType: '', cardLastFour: '' } : {}),
      ...(method !== 'UPI' ? { upiId: '' } : {}),
    }));
  }

  // Totals always come from the server (prices live in the database); the preview follows each edit.
  const quoteInput = {
    items: form.lines,
    discount: money(form.discount),
    amountReceived: cash ? money(form.amountReceived) : undefined,
  };
  const quoteKey = form.lines.length ? JSON.stringify(quoteInput) : '';
  const debounced = useDebounced(quoteKey, 200);
  const quote = useApi(() => (debounced ? api.quote(JSON.parse(debounced)) : Promise.resolve(null)), debounced);
  const shown = quote.data ?? null;
  const fresh = debounced === quoteKey && !quote.loading && !quote.error;

  const discountError =
    form.discount && !MONEY.test(form.discount)
      ? 'Enter a valid amount.'
      : quote.error?.startsWith('Discount')
        ? 'Discount exceeds subtotal.'
        : undefined;
  const receivedError =
    cash && form.amountReceived && !MONEY.test(form.amountReceived)
      ? 'Enter a valid amount.'
      : fresh && shown && Number(shown.amountReceived) < Number(shown.total)
        ? `Less than total (${inr(shown.total)}).`
        : undefined;
  const cardLastFourError = card && form.cardLastFour ? cardLastFourProblem(form.cardLastFour) : undefined;
  const upiError = upi && form.upiId ? upiIdProblem(form.upiId) : undefined;
  const cardMissing = card && (!form.cardType || !!cardLastFourProblem(form.cardLastFour));
  const upiMissing = upi && !!upiIdProblem(form.upiId);
  const paymentIncomplete = cardMissing || upiMissing;
  const itemsError = quote.error && !discountError ? quote.error : undefined;
  // Keeps the "Add item" list honest after a price change (the lines already use the quote).
  const pricesChanged = !!shown?.lines.some((l) => {
    const item = byId.get(l.catalogueItemId);
    return item && Number(item.price) !== Number(l.unitPrice);
  });
  useEffect(() => {
    if (pricesChanged) onPricesChanged();
  }, [pricesChanged, onPricesChanged]);

  // A field the browser rejects may be in a closed section, or in the editor a phone has hidden
  // behind the preview: show it first, so the browser can point at it.
  useEffect(() => {
    const form = formRef.current!;
    const reveal = (e: Event) => {
      flushSync(() => setView('edit'));
      (e.target as Element).closest('details')?.setAttribute('open', '');
    };
    form.addEventListener('invalid', reveal, true);
    return () => form.removeEventListener('invalid', reveal, true);
  }, []);

  // Computers: the preview stays in view while the editor scrolls. Taller than the window, it moves
  // with the page until its foot is in view, then stays: one scrollbar, and nothing is cut off.
  useEffect(() => {
    const aside = asideRef.current!;
    const place = () => {
      aside.style.top = `${Math.min(16, window.innerHeight - aside.offsetHeight - 16)}px`;
    };
    const resized = new ResizeObserver(place);
    resized.observe(aside);
    window.addEventListener('resize', place);
    return () => {
      resized.disconnect();
      window.removeEventListener('resize', place);
    };
  }, []);

  function addItem(id: string) {
    if (!id) return;
    setLines((ls) =>
      ls.some((l) => l.catalogueItemId === id)
        ? ls.map((l) => (l.catalogueItemId === id ? { ...l, quantity: Math.min(l.quantity + 1, 1000) } : l))
        : [...ls, { catalogueItemId: id, quantity: 1 }],
    );
  }

  function reset() {
    const dirty = JSON.stringify(form) !== JSON.stringify(initial);
    if (!saved && dirty && !window.confirm('Clear unsaved receipt?')) return;
    onReset();
  }

  useEffect(() => {
    if (confirm && !dialog.current?.open) dialog.current?.showModal();
    if (!confirm) dialog.current?.close();
  }, [confirm]);

  /** SAVE: get the latest server totals and ask for confirmation. Nothing is saved yet. */
  async function review(e: React.FormEvent) {
    e.preventDefault();
    if (busy || saved) return;
    setBusy(true);
    setError(undefined);
    try {
      const q = await api.quote(quoteInput);
      if (Number(q.amountReceived) < Number(q.total)) throw new Error('Cash received is less than total.');
      const changed = fresh && shown && shown.quoteHash !== q.quoteHash;
      setConfirm({
        quote: q,
        note: changed ? `Prices updated. New total: ${inr(q.total)}.` : undefined,
      });
      if (changed) quote.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  /** Confirmed: save exactly the confirmed totals, or show what changed and ask again. */
  async function save() {
    if (!confirm || busy || saved) return;
    const paymentFields =
      form.paymentMethod === 'CARD'
        ? { cardType: form.cardType as CardType, cardLastFour: form.cardLastFour }
        : form.paymentMethod === 'UPI'
          ? { upiId: form.upiId.trim() }
          : {};
    const input: ReceiptInput = {
      memberName: form.memberName.trim(),
      memberCode: optional(form.memberCode),
      membershipType: optional(form.membershipType),
      membershipEnd: optional(form.membershipEnd),
      // Carried over unchanged from a receipt being corrected; this page does not edit them.
      memberPhone: original?.memberPhone ?? undefined,
      membershipStart: original?.membershipStart?.slice(0, 10),
      notes: original?.notes ?? undefined,
      ...quoteInput,
      paymentMethod: form.paymentMethod,
      ...paymentFields,
      showPaymentDetails: form.showPaymentDetails,
      quoteHash: confirm.quote.quoteHash,
    };
    const payload = JSON.stringify([input, original?.id, form.reason]);
    if (attempt.current?.payload !== payload) attempt.current = { payload, key: crypto.randomUUID() };

    setBusy(true);
    setError(undefined);
    try {
      const receipt = original
        ? await api.reissueReceipt(original.id, { ...input, reason: form.reason.trim() }, attempt.current.key)
        : await api.createReceipt(input, attempt.current.key);
      setSaved(receipt);
      setConfirm(null);
    } catch (err) {
      const changed = err instanceof ApiError && err.status === 409 ? (err.body.quote as Quote | undefined) : undefined;
      if (changed) {
        setConfirm({
          quote: changed,
          note: `Totals changed. New total: ${inr(changed.total)}.`,
        });
        quote.reload();
      } else {
        setError(errorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  }

  const draft: Receipt = {
    id: 'draft',
    receiptNumber: 'Assigned on save',
    financialYear: '',
    status: 'ISSUED',
    issuedAt: now,
    memberName: form.memberName.trim(),
    memberCode: optional(form.memberCode) ?? null,
    memberPhone: null,
    membershipType: optional(form.membershipType) ?? null,
    membershipStart: null,
    membershipEnd: optional(form.membershipEnd) ?? null,
    subtotal: shown?.subtotal ?? '0',
    discount: shown?.discount ?? '0',
    taxableAmount: shown?.taxableAmount ?? '0',
    cgstAmount: shown?.cgstAmount ?? '0',
    sgstAmount: shown?.sgstAmount ?? '0',
    total: shown?.total ?? '0',
    paymentMethod: form.paymentMethod,
    cardType: card && form.cardType ? form.cardType : null,
    cardLastFour: card && form.cardLastFour ? form.cardLastFour : null,
    upiId: upi && form.upiId.trim() ? form.upiId.trim() : null,
    showPaymentDetails: form.showPaymentDetails,
    amountReceived: shown?.amountReceived ?? '0',
    changeDue: shown?.changeDue ?? '0',
    gstApplied: shown?.gstApplied ?? false,
    pricesIncludeGst: shown?.pricesIncludeGst ?? false,
    issuer: shown?.issuer ?? issuer,
    notes: original?.notes ?? null,
    voidedAt: null,
    voidReason: null,
    items: (shown?.lines ?? []).map((l, i) => ({ ...l, id: `draft-${i}`, lineNo: i + 1 })),
    reissuedFrom: original && { id: original.id, receiptNumber: original.receiptNumber },
    reissuedAs: null,
  };
  const quoted = (id: string) => shown?.lines.find((l) => l.catalogueItemId === id);
  const q = confirm?.quote;
  const short = !!q && Number(q.amountReceived) < Number(q.total);
  const methodLabel = PAYMENT_METHODS.find((m) => m.value === form.paymentMethod)?.label ?? '';
  const current = fresh ? shown : null; // server totals for exactly what is on screen
  const canSave = !busy && !!form.lines.length && !discountError && !receivedError && !paymentIncomplete && !itemsError;
  const canUseDraft = !busy && !!current && !discountError && !receivedError && !paymentIncomplete && !itemsError;
  const draftInput: DraftPdfInput | undefined = canUseDraft
    ? {
        memberName: optional(form.memberName),
        memberCode: optional(form.memberCode),
        membershipType: optional(form.membershipType),
        membershipEnd: optional(form.membershipEnd),
        memberPhone: original?.memberPhone ?? undefined,
        notes: original?.notes ?? undefined,
        ...quoteInput,
        paymentMethod: form.paymentMethod,
        ...(card && form.cardType && form.cardLastFour
          ? { cardType: form.cardType, cardLastFour: form.cardLastFour }
          : {}),
        ...(upi && form.upiId.trim() ? { upiId: form.upiId.trim() } : {}),
        showPaymentDetails: form.showPaymentDetails,
        reissuedFromId: original?.id,
      }
    : undefined;
  const draftHint = !form.lines.length
    ? 'Add at least one item.'
    : discountError || receivedError || itemsError
      ? 'Fix form errors.'
      : cardMissing
        ? 'Enter card type and last 4 digits.'
        : upiMissing
          ? 'Enter a valid UPI ID.'
          : 'Calculating…';
  const saveLabel = busy && !confirm ? 'Checking…' : 'Save receipt';
  const show = (v: typeof view) => {
    setView(v);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="grid items-start gap-6 pb-28 lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] lg:gap-8 lg:pb-0">
      <div className={`min-w-0 space-y-3 ${view === 'preview' ? 'max-lg:hidden' : ''}`}>
        <form ref={formRef} id="receipt-form" onSubmit={review} className="space-y-3">
          {original && !saved && (
            <div className="notice space-y-2">
              <p>Correcting <strong>{original.receiptNumber}</strong>. Saving replaces it.</p>
              <label className="label" htmlFor="reason">Correction reason *</label>
              <input id="reason" className="input" required minLength={3} maxLength={300} value={form.reason} onChange={set('reason')} />
            </div>
          )}

          <fieldset disabled={!!saved || busy} className="min-w-0 space-y-3">
            <Panel
              icon="member"
              title="Member details"
              summary={[form.memberName.trim() || 'Enter member details', form.memberCode.trim(), form.membershipType.trim()]
                .filter(Boolean)
                .join(' · ')}
              open
            >
              <Field label="Member name *" id="memberName">
                <input id="memberName" className="input" required pattern=".*\S.*" title="Member name is required." maxLength={120} autoComplete="off" value={form.memberName} onChange={set('memberName')} />
              </Field>
              <Field label="Member ID" id="memberCode">
                <input id="memberCode" className="input" maxLength={40} autoComplete="off" value={form.memberCode} onChange={set('memberCode')} />
              </Field>
              <Field label="Membership type" id="membershipType">
                <input id="membershipType" className="input" maxLength={60} placeholder="e.g. Monthly, Annual" value={form.membershipType} onChange={set('membershipType')} />
              </Field>
            </Panel>

            <Panel
              icon="items"
              title="Receipt items"
              summary={
                form.lines.length
                  ? `${form.lines.length} ${form.lines.length === 1 ? 'item' : 'items'}${current ? ` · ${inr(current.subtotal)}` : ''}`
                  : 'Add items'
              }
            >
              <div className="space-y-3 sm:col-span-2">
                <select className="input" value="" onChange={(e) => addItem(e.target.value)} aria-label="Add item">
                  <option value="">+ Add item…</option>
                  {catalogue.map((i) => (
                    <option key={i.id} value={i.id}>
                      {displayCatalogueName(i.name)} ({inr(i.price)})
                    </option>
                  ))}
                </select>
                {form.lines.length === 0 ? (
                  <p className="text-sm text-slate-500">No items added.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {form.lines.map((line, i) => {
                      const item = byId.get(line.catalogueItemId);
                      const name = item?.name ?? 'item';
                      const amount = fresh ? quoted(line.catalogueItemId)?.amount : undefined;
                      const unitPrice = quoted(line.catalogueItemId)?.unitPrice ?? item?.price;
                      return (
                        <li key={line.catalogueItemId} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
                          <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                            <p className="text-sm font-medium break-words">
                              {item?.name ?? <span className="text-red-700">Unavailable</span>}
                            </p>
                            {unitPrice && (
                              <p className="flex items-center gap-1 text-xs text-slate-500">
                                <Icon name="lock" className="size-3" />
                                {inr(unitPrice)} each
                              </p>
                            )}
                          </div>
                          <Quantity
                            value={line.quantity}
                            name={name}
                            onChange={(quantity) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, quantity } : l)))}
                          />
                          <span className="ml-auto w-24 text-right text-sm font-medium tabular-nums">{amount ? inr(amount) : '…'}</span>
                          <button
                            type="button"
                            className="grid size-9 place-items-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-700"
                            aria-label={`Remove ${name}`}
                            onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
                          >
                            <Icon name="remove" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {itemsError && <p className="alert" role="alert">{itemsError}</p>}
                {admin && (
                  <div className="border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      className="btn text-xs"
                      onClick={() => setManageCatalogue((v) => !v)}
                    >
                      {manageCatalogue ? 'Hide catalogue manager' : 'Manage catalogue'}
                    </button>
                    {manageCatalogue && (
                      <div className="mt-3">
                        <CatalogueManager
                          gstEnabled={gstEnabled}
                          onChanged={() => {
                            onPricesChanged();
                            quote.reload();
                          }}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </Panel>

            <Panel
              icon="discount"
              title="Discount"
              summary={discountError ? 'Invalid discount' : current && Number(current.discount) ? `${inr(current.discount)} off` : 'None'}
            >
              <Field label="Discount (₹)" id="discount" error={discountError} hint="Optional flat discount.">
                <input id="discount" className="input" inputMode="decimal" placeholder="0" value={form.discount} onChange={set('discount')} aria-invalid={!!discountError} />
              </Field>
            </Panel>

            <Panel
              icon="payment"
              title="Payment"
              summary={
                receivedError
                  ? 'Check cash received'
                  : cardMissing
                    ? 'Card · enter details'
                    : upiMissing
                      ? 'UPI · enter ID'
                      : cash && current
                        ? `Cash · change ${inr(current.changeDue)}`
                        : card && form.cardType && form.cardLastFour
                          ? `${CARD_TYPES.find((c) => c.value === form.cardType)?.label} · **** ${form.cardLastFour}`
                          : upi && form.upiId.trim()
                            ? `UPI · ${form.upiId.trim()}`
                            : methodLabel
              }
            >
              <fieldset className="sm:col-span-2">
                <legend className="label">Payment method</legend>
                <div className="grid grid-cols-3 gap-2">
                  {PAYMENT_METHODS.map((m) => (
                    <label
                      key={m.value}
                      className="flex cursor-pointer items-center justify-center rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 has-checked:border-slate-900 has-checked:bg-slate-900 has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-slate-400"
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        className="sr-only"
                        value={m.value}
                        checked={form.paymentMethod === m.value}
                        onChange={() => selectPaymentMethod(m.value)}
                      />
                      {m.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              {cash && (
                <>
                  <Field label="Amount received (₹)" id="amountReceived" error={receivedError} hint="Leave blank for exact total.">
                    <input
                      id="amountReceived"
                      className="input"
                      inputMode="decimal"
                      placeholder={shown ? `${shown.total} (exact)` : 'Same as total'}
                      value={form.amountReceived}
                      onChange={set('amountReceived')}
                      aria-invalid={!!receivedError}
                    />
                  </Field>
                  <Field label="Change / Balance" id="change">
                    <output id="change" className="locked flex items-center gap-1 tabular-nums">
                      <Icon name="lock" className="size-3 text-slate-400" />
                      {current ? inr(current.changeDue) : '…'}
                    </output>
                  </Field>
                </>
              )}
              {card && (
                <>
                  <Field label="Card type *" id="cardType">
                    <select
                      id="cardType"
                      className="input"
                      required
                      value={form.cardType}
                      onChange={set('cardType')}
                    >
                      <option value="">Select card type…</option>
                      {CARD_TYPES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Card last 4 digits *" id="cardLastFour" error={cardLastFourError}>
                    <input
                      id="cardLastFour"
                      className="input tabular-nums"
                      inputMode="numeric"
                      maxLength={4}
                      pattern="\d{4}"
                      required
                      placeholder="4242"
                      autoComplete="off"
                      value={form.cardLastFour}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          cardLastFour: e.target.value.replace(/\D/g, '').slice(0, 4),
                        }))
                      }
                      aria-invalid={!!cardLastFourError}
                    />
                  </Field>
                </>
              )}
              {upi && (
                <div className="sm:col-span-2">
                  <Field label="UPI ID *" id="upiId" error={upiError}>
                    <input
                      id="upiId"
                      className="input"
                      required
                      maxLength={100}
                      placeholder="name@okaxis"
                      autoComplete="off"
                      value={form.upiId}
                      onChange={set('upiId')}
                      aria-invalid={!!upiError}
                    />
                  </Field>
                </div>
              )}
              <div className="sm:col-span-2 border-t border-slate-100 pt-2">
                <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.showPaymentDetails}
                    onChange={(e) => setForm((f) => ({ ...f, showPaymentDetails: e.target.checked }))}
                  />
                  Show payment details
                </label>
              </div>
            </Panel>

            <Panel
              icon="validity"
              title="Membership validity"
              summary={form.membershipEnd ? `Valid thru ${receiptDay(form.membershipEnd)}` : 'Not set'}
            >
              <Field
                label="Membership valid thru"
                id="membershipEnd"
                hint={form.membershipEnd ? `Prints as ${receiptDay(form.membershipEnd)}.` : 'Optional.'}
              >
                <input id="membershipEnd" type="date" className="input" value={form.membershipEnd} onChange={set('membershipEnd')} />
              </Field>
            </Panel>
          </fieldset>
        </form>

        <Panel
          icon="receipt"
          title="Receipt information"
          summary={saved ? saved.receiptNumber : `${settings.receiptPrefix} · Assigned on save`}
          badge={admin ? 'Admin' : 'Auto'}
        >
          <dl className="contents">
            <Locked label="Receipt number">{saved?.receiptNumber ?? 'Assigned on save'}</Locked>
            <Locked label="Date and time">
              {saved
                ? `${receiptDate(saved.issuedAt)}, ${receiptTime(saved.issuedAt)}`
                : `${receiptDate(now)}, ${receiptTime(now)}`}
            </Locked>
          </dl>
          {admin && (
            <p className="text-xs text-slate-600 sm:col-span-2">
              Series prefix: <strong>{settings.receiptPrefix}</strong> · GST: <strong>{gstEnabled ? 'On' : 'Off'}</strong>.
              Change prefix and tax settings in Business details below or{' '}
              <Link className="underline" href="/admin/settings">Admin Settings</Link>.
            </p>
          )}
        </Panel>

        <Panel
          icon="business"
          title="Business details"
          summary={issuer.businessName}
          badge={admin ? 'Admin' : 'Locked'}
        >
          {admin ? (
            <div className="sm:col-span-2">
              <BusinessDetailsForm
                settings={settings}
                onSaved={() => {
                  onSettingsChanged();
                  quote.reload();
                }}
              />
            </div>
          ) : (
            <dl className="contents">
              <Locked label="Business name">{issuer.businessName}</Locked>
              <Locked label="Phone">{issuer.phone ?? '-'}</Locked>
              <Locked label="Address" wide>{issuer.address}</Locked>
              {(issuer.city || issuer.state || issuer.pinCode) && (
                <Locked label="Location" wide>
                  {[[issuer.city, issuer.state].filter(Boolean).join(', '), issuer.pinCode].filter(Boolean).join(' - ')}
                </Locked>
              )}
              {issuer.email && <Locked label="Email">{issuer.email}</Locked>}
              <Locked label="Footer and website" wide>{issuer.receiptFooter ?? '-'}</Locked>
              <Locked label="GST" wide>
                {gstEnabled ? `GSTIN ${issuer.gstin}` : 'Off'}
              </Locked>
            </dl>
          )}
        </Panel>

        <Panel
          icon="design"
          title="Receipt design"
          summary="80 mm thermal"
          badge={admin ? 'Admin' : 'Fixed'}
        >
          {admin ? (
            <div className="sm:col-span-2">
              <ReceiptDesignForm
                settings={settings}
                onSaved={() => {
                  onSettingsChanged();
                  quote.reload();
                }}
              />
            </div>
          ) : (
            <dl className="contents">
              <Locked label="Template">BAR N BOX</Locked>
              <Locked label="Paper">80 mm thermal</Locked>
              <Locked label="Font">{mixcase ? 'Mixcase' : mixcase === false ? 'Noto Sans' : '…'}</Locked>
              <Locked label="Colours">
                <span className="mr-1.5 inline-block size-3 rounded-sm border border-slate-300 bg-[#d8ccb4] align-middle" />
                Beige paper, dark ink
              </Locked>
            </dl>
          )}
        </Panel>

        <RecentReceipts refresh={saved?.id} />
      </div>

      <aside ref={asideRef} className={`flex min-w-0 flex-col gap-4 lg:sticky ${view === 'edit' ? 'max-lg:hidden' : ''}`}>
        {/* The toolbar. On computers it stays at the top of the window while the page scrolls. */}
        <div className="card p-3 lg:sticky lg:top-4 lg:z-10">
          <ReceiptActions
            r={saved ?? draft}
            draftInput={saved ? undefined : draftInput}
            canUseDraft={!saved && canUseDraft}
            draftHint={draftHint}
          >
            <button type="button" className="btn" disabled={busy} onClick={reset}>
              <Icon name="reset" />
              {saved ? 'New receipt' : original ? 'Cancel correction' : 'Reset'}
            </button>
            {!saved && (
              // Last in the row, on the right. Phones save from the bottom bar instead.
              <button form="receipt-form" className="btn-primary order-last ml-auto max-lg:hidden" disabled={!canSave}>
                <Icon name="save" />
                {saveLabel}
              </button>
            )}
          </ReceiptActions>
          {error && !confirm && <p className="alert mt-2" role="alert">{error}</p>}
        </div>

        {saved && (
          <div
            className={`card space-y-1 p-4 ${
              sheetStatus === 'SYNCED'
                ? 'border-emerald-300 bg-emerald-50'
                : sheetStatus === 'FAILED'
                  ? 'border-red-300 bg-red-50'
                  : 'border-amber-300 bg-amber-50'
            }`}
            role="status"
          >
            <p
              className={`font-semibold ${
                sheetStatus === 'SYNCED'
                  ? 'text-emerald-900'
                  : sheetStatus === 'FAILED'
                    ? 'text-red-900'
                    : 'text-amber-900'
              }`}
            >
              {sheetStatus === 'SYNCED'
                ? `Receipt saved (${saved.receiptNumber}).`
                : sheetStatus === 'FAILED'
                  ? `Google Sheets failed (${saved.receiptNumber}).`
                  : `Receipt saved (${saved.receiptNumber}).`}
            </p>
            <SheetSyncLine id={saved.id} onStatus={setSheetStatus} />
            <p className="text-sm">
              <Link className="underline" href={`/?reissue=${saved.id}`}>Correct &amp; reissue</Link>
            </p>
          </div>
        )}

        {/* The receipt on a light wash of its own paper colour, sized to the room (globals.css .preview-stage). */}
        <section aria-label="Receipt preview" className="preview-stage rounded-2xl border border-stone-200 bg-stage px-3 py-4 sm:px-6 sm:py-6">
          {saved && (
            <p className="mb-4 flex items-center justify-center gap-2 text-center text-xs text-slate-600">
              <span className="size-2 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
              {saved.receiptNumber}
            </p>
          )}
          <div className={`receipt-sheet mx-auto w-fit transition-opacity ${!saved && !fresh && form.lines.length ? 'opacity-60' : ''}`}>
            <BnbReceipt r={saved ?? draft} />
          </div>
        </section>
      </aside>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 p-2 backdrop-blur lg:hidden">
        <div className="mx-auto grid max-w-md grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
          {(['edit', 'preview'] as const).map((v) => {
            const total = v === 'preview' && !saved && current && <span className="block text-xs font-normal opacity-75">Total {inr(current.total)}</span>;
            return v === 'preview' && view === 'preview' && !saved ? (
              // The preview is showing: this place now saves, with the same confirmation. Its own key
              // makes it a new element: reusing the tab would turn the tap that opened the preview
              // into a submit.
              <button key="save" form="receipt-form" className="btn-primary min-h-11 px-3 py-2" disabled={!canSave}>
                <Icon name="save" />
                <span className="text-left leading-tight">
                  {saveLabel}
                  {total}
                </span>
              </button>
            ) : (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => show(v)}
                className={`flex min-h-11 items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium ${view === v ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
              >
                <Icon name={v === 'edit' ? 'edit' : 'preview'} />
                <span className="text-left leading-tight">
                  {v === 'edit' ? 'Edit' : saved ? 'Receipt' : 'Preview & save'}
                  {total}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <dialog ref={dialog} className="modal" onClose={() => setConfirm(null)} onCancel={(e) => busy && e.preventDefault()}>
        {q && (
          <div className="space-y-3 text-sm">
            <h2 className="text-lg font-semibold">{original ? 'Save corrected receipt?' : 'Save receipt?'}</h2>
            {confirm.note && <p className="notice">{confirm.note}</p>}
            <dl className="space-y-0.5">
              <Pair k="Member" v={[form.memberName.trim(), form.memberCode.trim()].filter(Boolean).join(' · ')} />
              <Pair k="Membership" v={form.membershipType.trim() || '-'} />
              <Pair k="Valid thru" v={form.membershipEnd ? receiptDay(form.membershipEnd) : '-'} />
            </dl>
            <dl className="space-y-0.5 border-t border-slate-200 pt-2">
              {q.lines.map((l) => (
                <Pair key={l.catalogueItemId} k={`${l.name} × ${l.quantity}`} v={inr(l.amount)} />
              ))}
            </dl>
            <dl className="space-y-0.5 border-t border-slate-200 pt-2">
              <Pair k="Subtotal" v={inr(q.subtotal)} />
              <Pair k="Discount" v={`- ${inr(q.discount)}`} />
              <Pair k="Total" v={inr(q.total)} strong />
              <Pair k="Payment" v={methodLabel} />
              {cash && (
                <>
                  <Pair k="Amount received" v={inr(q.amountReceived)} />
                  <Pair k="Change" v={inr(q.changeDue)} />
                </>
              )}
              {card && form.cardType && form.cardLastFour && (
                <Pair
                  k="Card"
                  v={`${CARD_TYPES.find((c) => c.value === form.cardType)?.label} · **** ${form.cardLastFour}`}
                />
              )}
              {upi && form.upiId.trim() && <Pair k="UPI ID" v={form.upiId.trim()} />}
              {!form.showPaymentDetails && <Pair k="Receipt printout" v="Payment details hidden" />}
            </dl>
            <p className="alert">
              {original
                ? `This voids ${original.receiptNumber} and saves a new receipt.`
                : 'This assigns a receipt number and saves to Google Sheets.'}
            </p>
            {short && <p className="alert">Cash received is less than total.</p>}
            {error && <p className="alert" role="alert">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn" disabled={busy} onClick={() => setConfirm(null)}>
                Cancel
              </button>
              <button type="button" className="btn-primary" disabled={busy || short} onClick={save} autoFocus>
                {busy ? 'Saving…' : 'Confirm and save'}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}

/** One editor section: opens and closes, and says what it holds while closed. */
function Panel({
  icon,
  title,
  summary,
  badge,
  open,
  onToggle,
  children,
}: {
  icon: IconName;
  title: string;
  summary: string;
  /** For sections staff cannot change. */
  badge?: string;
  open?: boolean;
  onToggle?: (open: boolean) => void;
  children: React.ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(!!open);
  return (
    <details
      className="panel group"
      open={isOpen}
      onToggle={(e) => {
        const next = e.currentTarget.open;
        setIsOpen(next);
        onToggle?.(next);
      }}
    >
      <summary>
        <span className="grid size-9 place-items-center rounded-lg bg-slate-100 text-slate-600 group-open:bg-ink group-open:text-white">
          <Icon name={icon} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{title}</span>
          <span className="block truncate text-sm text-slate-500">{summary}</span>
        </span>
        {badge && (
          <span className="chip bg-slate-100 text-slate-600">
            <Icon name="lock" className="size-3" />
            {badge}
          </span>
        )}
        <Icon name="chevron" className="size-5 text-slate-400 transition-transform group-open:rotate-180" />
      </summary>
      <div className="panel-body">{children}</div>
    </details>
  );
}

/**
 * The latest receipts, loaded each time the section is opened (and after a save). The full
 * history is the Google Sheet. A receipt's Sheet status comes from the server when it is opened:
 * the history list (GET /receipts) does not include it.
 */
function RecentReceipts({ refresh }: { refresh?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Panel icon="history" title="Recent receipts" summary="Latest 20" onToggle={setOpen}>
      {open && <RecentList refresh={refresh} />}
    </Panel>
  );
}

function RecentList({ refresh }: { refresh?: string }) {
  const list = useApi(() => api.listReceipts(20), `recent:${refresh}`);
  if (list.error) {
    return (
      <div className="alert space-y-2 sm:col-span-2" role="alert">
        <p>{list.error}</p>
        <button type="button" className="btn" onClick={list.reload}>Try again</button>
      </div>
    );
  }
  if (!list.data) return <p className="text-sm text-slate-500 sm:col-span-2">Loading…</p>;
  const { data, total } = list.data;
  if (!data.length) return <p className="text-sm text-slate-500 sm:col-span-2">No receipts yet.</p>;
  return (
    // min-w-0: the rows' truncated member lines must not widen the panel's grid on phones.
    <div className="min-w-0 space-y-2 sm:col-span-2">
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {data.map((r) => (
          <RecentRow key={r.id} r={r} />
        ))}
      </ul>
      {total > data.length && (
        <p className="text-xs text-slate-500">Showing latest {data.length} of {total}.</p>
      )}
    </div>
  );
}

function RecentRow({ r }: { r: ReceiptSummary }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <details className="group/row" onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-2.5 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-slate-400 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 text-sm font-medium">
              {r.receiptNumber}
              {r.status === 'VOID' && <span className="chip bg-red-100 text-red-800">Void</span>}
              <SheetBadge status={r.sheetStatus} />
            </span>
            <span className="block truncate text-xs text-slate-500">
              {r.memberName} · {receiptDate(r.issuedAt)}, {receiptTime(r.issuedAt)}
            </span>
          </span>
          <span className="text-sm font-medium tabular-nums">{inr(r.total)}</span>
          <Icon name="chevron" className="size-4 text-slate-400 transition-transform group-open/row:rotate-180" />
        </summary>
        {open && <RecentDetail id={r.id} />}
      </details>
    </li>
  );
}

/** A saved receipt's Sheet status and actions, as after saving it. */
function RecentDetail({ id }: { id: string }) {
  const receipt = useApi(() => api.getReceipt(id), `recent-receipt:${id}`);
  if (receipt.error) return <p className="alert mx-3 mb-3" role="alert">{receipt.error}</p>;
  const r = receipt.data;
  if (!r) return <p className="px-3 pb-3 text-sm text-slate-500">Loading…</p>;
  return (
    <div className="space-y-2 px-3 pb-3">
      <SheetSyncLine id={r.id} />
      <ReceiptActions r={r} />
      <p className="text-sm">
        {r.reissuedAs ? (
          `Corrected: replaced by ${r.reissuedAs.receiptNumber}.`
        ) : (
          <>
            <Link className="underline" href={`/?reissue=${r.id}`}>Correct &amp; reissue</Link>
          </>
        )}
      </p>
    </div>
  );
}

function Field({ label, id, error, hint, children }: { label: string; id: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      {children}
      {error ? <p className="mt-1 text-xs text-red-700">{error}</p> : hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

/** A value shown for reference that staff cannot change. */
function Locked({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={`locked ${wide ? 'sm:col-span-2' : ''}`}>
      <dt className="flex items-center gap-1 text-xs font-medium text-slate-500">
        <Icon name="lock" className="size-3" />
        {label}
      </dt>
      <dd className="mt-0.5 break-words whitespace-pre-line">{children}</dd>
    </div>
  );
}

/** Quantity 1 to 1000, with buttons large enough to tap. */
function Quantity({ value, name, onChange }: { value: number; name: string; onChange: (n: number) => void }) {
  const set = (n: number) => onChange(Math.max(1, Math.min(1000, n || 1)));
  const step = 'grid size-9 place-items-center text-slate-600 hover:bg-slate-50 disabled:opacity-40';
  return (
    <div className="inline-flex items-center overflow-hidden rounded-md border border-slate-300 bg-white">
      <button type="button" className={step} aria-label={`One less ${name}`} disabled={value <= 1} onClick={() => set(value - 1)}>
        <Icon name="minus" />
      </button>
      <input
        type="number"
        className="w-12 border-x border-slate-300 py-1.5 text-center text-sm tabular-nums outline-none [appearance:textfield] focus:bg-slate-50 [&::-webkit-inner-spin-button]:appearance-none"
        min={1}
        max={1000}
        required
        aria-label={`Quantity of ${name}`}
        value={value}
        onChange={(e) => set(Number(e.target.value))}
      />
      <button type="button" className={step} aria-label={`One more ${name}`} disabled={value >= 1000} onClick={() => set(value + 1)}>
        <Icon name="plus" />
      </button>
    </div>
  );
}

function Pair({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? 'text-base font-semibold' : ''}`}>
      <dt className="min-w-0 break-words">{k}</dt>
      <dd className="text-right tabular-nums">{v}</dd>
    </div>
  );
}

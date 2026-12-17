'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { BnbReceipt, useMixcase } from '@/components/bnb-receipt';
import { Icon, type IconName } from '@/components/icon';
import { ReceiptActions } from '@/components/receipt-actions';
import { SheetBadge, SheetSyncLine } from '@/components/sheets-status';
import { ApiError, api, errorMessage } from '@/lib/api/client';
import type { CatalogueItem, GymSettings, Issuer, PaymentMethod, Quote, Receipt, ReceiptInput, ReceiptSummary } from '@/lib/api/types';
import { PAYMENT_METHODS } from '@/lib/api/types';
import { inr, receiptDate, receiptDay, receiptTime } from '@/lib/format';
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
  paymentMethod: PaymentMethod;
  amountReceived: string;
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
  paymentMethod: r.paymentMethod,
});

const issuerOf = ({ businessName, address, phone, logoSha256, gstin, gstLegalName, receiptFooter }: GymSettings): Issuer => ({
  businessName,
  address,
  phone,
  logoSha256,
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
    return (
      <p className="notice">
        No items and prices are set up yet. They are managed on the server, not on this page: see “Items and prices”
        in the backend README.
      </p>
    );
  }
  return (
    <Editor
      key={`${reissueId}:${run}`}
      catalogue={catalogue.data}
      issuer={issuerOf(settings.data)}
      gstEnabled={settings.data.gstEnabled}
      original={original.data ?? null}
      onPricesChanged={catalogue.reload}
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
  issuer,
  gstEnabled,
  original,
  onPricesChanged,
  onReset,
}: {
  catalogue: CatalogueItem[];
  issuer: Issuer;
  gstEnabled: boolean;
  original: Receipt | null;
  /** The server quoted a price the loaded catalogue does not show: load it again. */
  onPricesChanged: () => void;
  onReset: () => void;
}) {
  const byId = new Map(catalogue.map((i) => [i.id, i]));
  const initial = original ? fromReceipt(original) : EMPTY;
  const [form, setForm] = useState(initial);
  const [saved, setSaved] = useState<Receipt | null>(null);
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
      ? 'Enter rupees, e.g. 500 or 499.50.'
      : quote.error?.startsWith('Discount')
        ? 'The discount cannot be more than the subtotal.'
        : undefined;
  const receivedError =
    cash && form.amountReceived && !MONEY.test(form.amountReceived)
      ? 'Enter rupees, e.g. 2000.'
      : fresh && shown && Number(shown.amountReceived) < Number(shown.total)
        ? `Less than the total (${inr(shown.total)}).`
        : undefined;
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
    if (!saved && dirty && !window.confirm('Clear this receipt? It has not been saved. Saved receipts are not affected.')) return;
    onReset();
  }

  useEffect(() => {
    if (confirm && !dialog.current?.open) dialog.current?.showModal();
    if (!confirm) dialog.current?.close();
  }, [confirm]);

  /** SAVE: get the latest server totals and ask for confirmation. Nothing is saved yet. */
  async function review(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const q = await api.quote(quoteInput);
      if (Number(q.amountReceived) < Number(q.total)) throw new Error('The cash received is less than the total.');
      const changed = fresh && shown && shown.quoteHash !== q.quoteHash;
      setConfirm({
        quote: q,
        note: changed
          ? `Prices or business details changed after the preview was drawn. Total: was ${inr(shown.total)}, now ${inr(q.total)}.`
          : undefined,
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
    if (!confirm) return;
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
          note: `Prices or business details changed while you were confirming. Total: was ${inr(confirm.quote.total)}, now ${inr(changed.total)}. Check the summary and confirm again.`,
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
  const canSave = !busy && !!form.lines.length && !discountError && !receivedError && !itemsError;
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
              <p>
                Correcting <strong>{original.receiptNumber}</strong>. Saving voids it
                {original.status === 'VOID' ? ' (already void)' : ''} and issues a new receipt in its place.
              </p>
              <label className="label" htmlFor="reason">Reason for the correction *</label>
              <input id="reason" className="input" required minLength={3} maxLength={300} value={form.reason} onChange={set('reason')} />
            </div>
          )}

          <fieldset disabled={!!saved || busy} className="min-w-0 space-y-3">
            <Panel
              icon="member"
              title="Member details"
              summary={[form.memberName.trim() || 'Member name needed', form.memberCode.trim(), form.membershipType.trim()]
                .filter(Boolean)
                .join(' · ')}
              open
            >
              <Field label="Member name *" id="memberName">
                <input id="memberName" className="input" required pattern=".*\S.*" title="Enter the member's name" maxLength={120} autoComplete="off" value={form.memberName} onChange={set('memberName')} />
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
                  ? `${form.lines.length} ${form.lines.length === 1 ? 'item' : 'items'}${current ? ` · subtotal ${inr(current.subtotal)}` : ''}`
                  : 'Add at least one item from the catalogue'
              }
              open
            >
              <div className="space-y-3 sm:col-span-2">
                <select className="input" value="" onChange={(e) => addItem(e.target.value)} aria-label="Add item">
                  <option value="">+ Add item from the catalogue…</option>
                  {catalogue.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({inr(i.price)})
                    </option>
                  ))}
                </select>
                {form.lines.length === 0 ? (
                  <p className="text-sm text-slate-500">No items yet. Add at least one.</p>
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
                              {item?.name ?? <span className="text-red-700">No longer available</span>}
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
                <p className="flex items-center gap-1 text-xs text-slate-500">
                  <Icon name="lock" className="size-3" />
                  Names and prices come from the catalogue on the server. Only the quantity can be changed here.
                </p>
              </div>
            </Panel>

            <Panel
              icon="discount"
              title="Discount"
              summary={discountError ? 'Check the discount' : current && Number(current.discount) ? `${inr(current.discount)} off` : 'No discount'}
            >
              <Field label="Discount (₹)" id="discount" error={discountError} hint="A flat amount off the subtotal; never more than the subtotal.">
                <input id="discount" className="input" inputMode="decimal" placeholder="0" value={form.discount} onChange={set('discount')} aria-invalid={!!discountError} />
              </Field>
            </Panel>

            <Panel
              icon="payment"
              title="Payment"
              summary={receivedError ? 'Check the cash received' : cash && current ? `Cash · change ${inr(current.changeDue)}` : methodLabel}
            >
              <fieldset className="sm:col-span-2">
                <legend className="label">Payment method</legend>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {PAYMENT_METHODS.map((m) => (
                    <label
                      key={m.value}
                      className="flex cursor-pointer items-center justify-center rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 has-checked:border-slate-900 has-checked:bg-slate-900 has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-slate-400"
                    >
                      <input type="radio" name="paymentMethod" className="sr-only" value={m.value} checked={form.paymentMethod === m.value} onChange={set('paymentMethod')} />
                      {m.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              {cash && (
                <>
                  <Field label="Cash received (₹)" id="amountReceived" error={receivedError} hint="Leave blank if the exact total was paid.">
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
                  <Field label="Change (calculated)" id="change">
                    <output id="change" className="locked flex items-center gap-1 tabular-nums">
                      <Icon name="lock" className="size-3 text-slate-400" />
                      {current ? inr(current.changeDue) : '…'}
                    </output>
                  </Field>
                </>
              )}
            </Panel>

            <Panel
              icon="validity"
              title="Membership validity"
              summary={form.membershipEnd ? `Valid thru ${receiptDay(form.membershipEnd)}` : 'No date set'}
            >
              <Field
                label="Membership valid thru"
                id="membershipEnd"
                hint={form.membershipEnd ? `Prints as ${receiptDay(form.membershipEnd)}.` : 'Optional. Prints as DD/MM/YYYY.'}
              >
                <input id="membershipEnd" type="date" className="input" value={form.membershipEnd} onChange={set('membershipEnd')} />
              </Field>
            </Panel>
          </fieldset>

          <Panel icon="receipt" title="Receipt information" summary={saved ? saved.receiptNumber : 'Set automatically when you save'} badge="Automatic">
            <dl className="contents">
              <Locked label="Receipt number">{saved?.receiptNumber ?? 'Assigned on save'}</Locked>
              <Locked label="Date and time">
                {saved
                  ? `${receiptDate(saved.issuedAt)}, ${receiptTime(saved.issuedAt)}`
                  : `Set on save (now ${receiptDate(now)}, ${receiptTime(now)})`}
              </Locked>
            </dl>
            <p className="text-xs text-slate-500 sm:col-span-2">
              The receipt number is kept in the system, the PDF file name and the Google Sheet. As on the original BAR N BOX
              receipt, it is not printed.
            </p>
          </Panel>

          <Panel icon="business" title="Business details" summary={`${issuer.businessName} · set on the server`} badge="Locked">
            <dl className="contents">
              <Locked label="Business name">{issuer.businessName}</Locked>
              <Locked label="Phone">{issuer.phone ?? '-'}</Locked>
              <Locked label="Address" wide>{issuer.address}</Locked>
              <Locked label="Footer and website" wide>{issuer.receiptFooter ?? '-'}</Locked>
              <Locked label="GST" wide>
                {gstEnabled ? `Applied. GSTIN ${issuer.gstin}` : 'Not applied (GST is switched off in the business settings)'}
              </Locked>
            </dl>
            <p className="text-xs text-slate-500 sm:col-span-2">Only the administrator can change these, on the server.</p>
          </Panel>

          <Panel icon="design" title="Receipt design" summary="The BAR N BOX receipt · 80 mm" badge="Fixed">
            <dl className="contents">
              <Locked label="Template">BAR N BOX receipt, the only template</Locked>
              <Locked label="Paper">80 mm thermal</Locked>
              <Locked label="Font">
                {mixcase ? 'Mixcase' : mixcase === false ? 'Noto Sans, until the licensed Mixcase file is installed' : '…'}
              </Locked>
              <Locked label="Colours">
                <span className="mr-1.5 inline-block size-3 rounded-sm border border-slate-300 bg-[#d8ccb4] align-middle" />
                Beige paper, dark ink
              </Locked>
            </dl>
            <p className="text-xs text-slate-500 sm:col-span-2">
              The layout, font, colours and dividers follow the client&apos;s original receipt and cannot be changed here.
            </p>
          </Panel>
        </form>

        <RecentReceipts refresh={saved?.id} />
      </div>

      <aside ref={asideRef} className={`flex min-w-0 flex-col gap-4 lg:sticky ${view === 'edit' ? 'max-lg:hidden' : ''}`}>
        {/* The toolbar. On computers it stays at the top of the window while the page scrolls. */}
        <div className="card p-3 lg:sticky lg:top-4 lg:z-10">
          <ReceiptActions r={saved}>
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
          <div className="card space-y-1 border-emerald-300 bg-emerald-50 p-4" role="status">
            <p className="font-semibold text-emerald-900">
              Saved receipt {saved.receiptNumber} ({receiptDate(saved.issuedAt)}, {receiptTime(saved.issuedAt)}).
            </p>
            <SheetSyncLine id={saved.id} />
            <p className="text-sm">
              Wrong details? <Link className="underline" href={`/?reissue=${saved.id}`}>Correct this receipt</Link> (it is
              voided and a corrected receipt is issued in its place).
            </p>
          </div>
        )}

        {/* The receipt on a light wash of its own paper colour, sized to the room (globals.css .preview-stage). */}
        <section aria-label="Receipt preview" className="preview-stage rounded-2xl border border-stone-200 bg-stage px-3 py-4 sm:px-6 sm:py-6">
          <p className="mb-4 flex items-center justify-center gap-2 text-center text-xs text-slate-600">
            <span className={`size-2 shrink-0 rounded-full ${saved ? 'bg-emerald-500' : 'bg-amber-500'}`} aria-hidden="true" />
            {saved ? `Saved receipt ${saved.receiptNumber}` : 'Live preview: not saved. The receipt number, date and time are set on save.'}
          </p>
          <div className={`receipt-sheet mx-auto w-fit transition-opacity ${!saved && !fresh && form.lines.length ? 'opacity-60' : ''}`}>
            <BnbReceipt r={saved ?? draft} />
          </div>
          {mixcase === false && (
            <p className="mt-4 text-center text-xs text-slate-500">
              The Mixcase font is not installed yet, so the receipt uses Noto Sans in its place (preview, PDF and print).
            </p>
          )}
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
            <h2 className="text-lg font-semibold">{original ? 'Save the corrected receipt?' : 'Save this receipt?'}</h2>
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
                  <Pair k="Cash received" v={inr(q.amountReceived)} />
                  <Pair k="Change" v={inr(q.changeDue)} />
                </>
              )}
            </dl>
            <p className="alert">
              Saving is permanent. The receipt gets the next receipt number and the current date and time, and cannot be
              edited or deleted afterwards, only voided or corrected with a new receipt.
              {original && ` ${original.receiptNumber} will be voided and replaced by it.`}
            </p>
            {short && <p className="alert">The cash received is less than this total. Cancel and correct the cash received.</p>}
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
  return (
    <details className="panel group" open={open} onToggle={(e) => onToggle?.(e.currentTarget.open)}>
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
    <Panel icon="history" title="Recent receipts" summary="The latest 20 · the full history is in the Google Sheet" onToggle={setOpen}>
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
  if (!data.length) return <p className="text-sm text-slate-500 sm:col-span-2">No receipts saved yet.</p>;
  return (
    // min-w-0: the rows' truncated member lines must not widen the panel's grid on phones.
    <div className="min-w-0 space-y-2 sm:col-span-2">
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {data.map((r) => (
          <RecentRow key={r.id} r={r} />
        ))}
      </ul>
      <p className="text-xs text-slate-500">
        {total > data.length ? `The latest ${data.length} of ${total}. ` : ''}Open a receipt for its PDF,
        printing, WhatsApp and correction.
      </p>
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
            {r.status === 'VOID' ? ' (already void: issues a replacement)' : ' (voids it and issues a corrected receipt)'}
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

// Display only. Amounts come from the API already calculated; never compute with these.
const INR = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

export const inr = (amount: string) => INR.format(Number(amount));

// As printed on the BAR N BOX receipt: the same formats as the server PDF.
const RUPEES = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });
const IST_DAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric' });
const IST_CLOCK = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
/** "40350" -> "₹40350.00" (no thousands separators, as on the reference receipt) */
export const receiptMoney = (amount: string) => `₹${RUPEES.format(Number(amount))}`;
/** A moment -> "15/12/2026" (IST) */
export const receiptDate = (iso: string) => IST_DAY.format(new Date(iso));
/** A moment -> "06:45:02 PM" (IST) */
export const receiptTime = (iso: string) => IST_CLOCK.format(new Date(iso)).toUpperCase();
/** A calendar date ("2026-12-31...") -> "31/12/2026" */
export const receiptDay = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
/** Item prices as on the reference receipt: "₹20000", "₹350"; paise only when there are some ("₹1499.50"). */
export const itemMoney = (amount: string) => (Number.isInteger(Number(amount)) ? `₹${Number(amount)}` : receiptMoney(amount));
/** A long-running temporary item prefix checked by backend/src/receipts/receipts.service.ts. */
export const TEMPORARY_ITEM_PREFIX = 'TEST - ';
/** True when a catalogue item uses temporary test pricing (blocked from real saving on the server). */
export const isTemporaryCatalogueItem = (name: string) => name.startsWith(TEMPORARY_ITEM_PREFIX);
/** True for legacy unlinked "TEST - * Membership" / "TEST - Personal Training" rows excluded from Products. */
export const isLegacyMembershipCatalogueItem = (name: string) =>
  isTemporaryCatalogueItem(name) && /(membership|personal training)/i.test(name);
/** User-facing catalogue dropdown label with the internal "TEST - " prefix stripped. */
export const displayCatalogueName = (name: string) =>
  isTemporaryCatalogueItem(name) ? name.slice(TEMPORARY_ITEM_PREFIX.length) : name;

export const CARD_LAST_FOUR = /^\d{4}$/;
export const UPI_ID = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/;

export function cardLastFourProblem(value: string): string | undefined {
  if (!value) return 'Enter last 4 digits.';
  return CARD_LAST_FOUR.test(value) ? undefined : 'Enter exactly 4 numeric digits.';
}

export function upiIdProblem(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return 'Enter UPI ID.';
  return UPI_ID.test(trimmed) ? undefined : 'Enter a valid UPI ID (e.g. name@okaxis).';
}

/** An item as on the reference receipt: "2 x PERSONAL TRAINING @ ₹10000", or the name alone. */
export const itemLabel = (name: string, quantity: number, unitPrice: string) =>
  quantity > 1 ? `${quantity} x ${name.toUpperCase()} @ ${itemMoney(unitPrice)}` : name.toUpperCase();

const PT_INR_INT = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const PT_INR_DEC = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Grouped Indian rupee amount for Personal Training detail lines (₹650, ₹6,500, ₹650.50). */
export const ptMoney = (amount: string) => {
  const n = Number(amount);
  return Number.isInteger(n) ? `₹${PT_INR_INT.format(n)}` : `₹${PT_INR_DEC.format(n)}`;
};

/** Section-based Personal Training detail lines (matches receipt-pdf.ts). */
export const ptDetailLines = (
  ptSections?: number | null,
  ptDurationMonths?: number | null,
  ptRatePerSection?: string | null,
  amount?: string | null,
  ptStaffName?: string | null,
  ptStartDate?: string | null,
  ptEndDate?: string | null,
): string[] | null => {
  if (!ptSections || !ptDurationMonths || !ptRatePerSection) return null;
  const lines: string[] = [];
  if (ptStaffName?.trim()) {
    lines.push(`PT Staff: ${ptStaffName.trim()}`);
  }
  lines.push(
    `Sessions: ${ptSections}`,
    `Duration: ${ptDurationMonths} ${ptDurationMonths === 1 ? 'Month' : 'Months'}`,
  );
  if (ptStartDate) {
    lines.push(`PT Start Date: ${receiptDay(ptStartDate)}`);
  }
  if (ptEndDate) {
    lines.push(`PT Valid Until: ${receiptDay(ptEndDate)}`);
  }
  lines.push(`Rate per Session: ${ptMoney(ptRatePerSection)}`);
  if (amount !== undefined && amount !== null) {
    lines.push(`Total: ${ptMoney(amount)}`);
  }
  return lines;
};

/** Compact single-line Personal Training summary for confirmations and history. */
export const ptBreakdownLabel = (
  ptSections?: number | null,
  ptDurationMonths?: number | null,
  ptRatePerSection?: string | null,
  ptStaffName?: string | null,
  ptStartDate?: string | null,
  ptEndDate?: string | null,
): string | null => {
  const lines = ptDetailLines(
    ptSections,
    ptDurationMonths,
    ptRatePerSection,
    undefined,
    ptStaffName,
    ptStartDate,
    ptEndDate,
  );
  return lines ? lines.join(' · ') : null;
};

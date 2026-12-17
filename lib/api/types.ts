/** Money and rates travel as decimal strings ("1499.5"); never do arithmetic on them here. */
export type Money = string;

export type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER';
export type ReceiptStatus = 'ISSUED' | 'VOID';

export const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'CASH', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'CARD', label: 'Card' },
  { value: 'BANK_TRANSFER', label: 'Bank transfer' },
];

export interface GymSettingsInput {
  businessName: string;
  address: string;
  phone?: string;
  receiptPrefix: string;
  receiptFooter?: string;
  gstEnabled: boolean;
  gstin?: string;
  gstLegalName?: string;
  pricesIncludeGst: boolean;
}

export type GymSettings = {
  [K in keyof GymSettingsInput]-?: undefined extends GymSettingsInput[K]
    ? NonNullable<GymSettingsInput[K]> | null
    : GymSettingsInput[K];
} & { logoSha256: string | null; updatedAt: string };

export interface CatalogueItem {
  id: string;
  name: string;
  description: string | null;
  price: Money;
  gstRate: Money;
  sacCode: string | null;
  active: boolean;
}

export interface ReceiptLineInput {
  catalogueItemId: string;
  quantity: number;
}

export interface ReceiptInput {
  memberName: string;
  memberCode?: string;
  memberPhone?: string;
  membershipType?: string;
  membershipStart?: string;
  membershipEnd?: string;
  items: ReceiptLineInput[];
  discount?: Money;
  paymentMethod: PaymentMethod;
  amountReceived?: Money;
  notes?: string;
  /** The `quoteHash` of the quote the user confirmed. */
  quoteHash: string;
}

/** Unsaved receipt payload sent to generate a thermal PDF without saving or allocating a number. */
export type DraftPdfInput = Omit<ReceiptInput, 'memberName' | 'quoteHash'> & {
  memberName?: string;
  reissuedFromId?: string;
};

interface Totals {
  subtotal: Money;
  discount: Money;
  taxableAmount: Money;
  cgstAmount: Money;
  sgstAmount: Money;
  total: Money;
}

/** A receipt line's server-calculated values. */
interface LineValues {
  catalogueItemId: string;
  name: string;
  sacCode: string | null;
  unitPrice: Money;
  quantity: number;
  amount: Money;
  discount: Money;
  gstRate: Money;
  taxableValue: Money;
  cgstAmount: Money;
  sgstAmount: Money;
  lineTotal: Money;
}

/** Everything a receipt issued now would contain, except its number and time. */
export interface Quote extends Totals {
  gstApplied: boolean;
  pricesIncludeGst: boolean;
  issuer: Issuer;
  amountReceived: Money;
  changeDue: Money;
  lines: LineValues[];
  quoteHash: string;
}

export interface ReceiptItem extends LineValues {
  id: string;
  lineNo: number;
}

export interface Issuer {
  businessName: string;
  address: string;
  phone: string | null;
  logoSha256: string | null;
  gstin: string | null;
  gstLegalName: string | null;
  receiptFooter: string | null;
}

export interface Receipt extends Totals {
  id: string;
  receiptNumber: string;
  financialYear: string;
  status: ReceiptStatus;
  issuedAt: string;
  memberName: string;
  memberCode: string | null;
  memberPhone: string | null;
  membershipType: string | null;
  membershipStart: string | null;
  membershipEnd: string | null;
  paymentMethod: PaymentMethod;
  amountReceived: Money;
  changeDue: Money;
  gstApplied: boolean;
  pricesIncludeGst: boolean;
  issuer: Issuer;
  notes: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  items: ReceiptItem[];
  reissuedFrom: { id: string; receiptNumber: string } | null;
  reissuedAs: { id: string; receiptNumber: string } | null;
  /** Its copy in the Google Sheet (absent on receipts saved before Sheets sync existed). */
  sheetSync?: { status: SheetSyncStatus; lastError: string | null; syncedAt: string | null } | null;
  /** That copy as the server reports it, NOT_CONFIGURED while Sheets is not set up (GET /receipts/:id only). */
  sheetStatus?: SheetStatus | null;
}

/** A row of the receipt history (GET /receipts). Items come with the receipt itself. */
export type ReceiptSummary = Pick<
  Receipt,
  'id' | 'receiptNumber' | 'status' | 'issuedAt' | 'memberName' | 'memberCode' | 'memberPhone' | 'total' | 'paymentMethod'
> & { sheetStatus: SheetStatus | null };

export type SheetSyncStatus = 'PENDING' | 'SYNCED' | 'FAILED';
export type SheetStatus = SheetSyncStatus | 'NOT_CONFIGURED';

export interface SheetsStatus {
  /** connected: a receipt has reached the sheet. not_verified: set up, nothing copied yet. */
  state: 'not_configured' | 'not_verified' | 'connected' | 'pending' | 'google_unavailable' | 'failed';
  configured: boolean;
  problem: string | null;
  pending: number;
  synced: number;
  failed: number;
  lastError: string | null;
  lastSyncedAt: string | null;
}

/** Money and rates travel as decimal strings ("1499.5"); never do arithmetic on them here. */
export type Money = string;

export type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER';
export type ActivePaymentMethod = 'CASH' | 'CARD' | 'UPI';
export type CardType = 'VISA' | 'MASTERCARD' | 'RUPAY' | 'AMEX' | 'OTHER';
export type ReceiptStatus = 'ISSUED' | 'VOID';

export const PAYMENT_METHODS: { value: ActivePaymentMethod; label: string }[] = [
  { value: 'CASH', label: 'Cash' },
  { value: 'CARD', label: 'Card' },
  { value: 'UPI', label: 'UPI' },
];

export const CARD_TYPES: { value: CardType; label: string }[] = [
  { value: 'VISA', label: 'Visa' },
  { value: 'MASTERCARD', label: 'Mastercard' },
  { value: 'RUPAY', label: 'RuPay' },
  { value: 'AMEX', label: 'American Express' },
  { value: 'OTHER', label: 'Other' },
];

export type AdminRole = 'ADMIN';
export type AssetKind = 'LOGO' | 'HEADER_IMAGE' | 'RECEIPT_ASSET';

export interface AdminUser {
  id: string;
  username: string;
  email: string | null;
  role: AdminRole;
}

export interface UploadedAsset {
  id: string;
  kind: AssetKind;
  contentType: string;
  sizeBytes: number;
  storageProvider: string;
  publicUrl: string | null;
  url: string;
}

export interface GymSettingsInput {
  businessName: string;
  address: string;
  city?: string;
  state?: string;
  pinCode?: string;
  phone?: string;
  email?: string;
  headerText?: string;
  receiptHeading?: string;
  receiptPrefix: string;
  receiptFooter?: string;
  validityLabel?: string;
  thankYouMessage?: string;
  showLogo?: boolean;
  gstEnabled: boolean;
  gstin?: string;
  gstLegalName?: string;
  pricesIncludeGst: boolean;
}

export type GymSettings = {
  [K in keyof GymSettingsInput]-?: undefined extends GymSettingsInput[K]
    ? NonNullable<GymSettingsInput[K]> | null
    : GymSettingsInput[K];
} & {
  showLogo: boolean;
  logoSha256: string | null;
  logoAssetId: string | null;
  logoUrl: string | null;
  headerImageAssetId: string | null;
  headerImageUrl: string | null;
  receiptAssetId: string | null;
  receiptAssetUrl: string | null;
  storageMode: 's3' | 'postgres';
  updatedAt: string;
};

export interface CatalogueItemInput {
  name: string;
  description?: string;
  price: Money;
  gstRate?: Money;
  sacCode?: string;
  active?: boolean;
}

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
  paymentMethod: ActivePaymentMethod;
  cardType?: CardType;
  cardLastFour?: string;
  upiId?: string;
  showPaymentDetails?: boolean;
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
  city?: string | null;
  state?: string | null;
  pinCode?: string | null;
  phone: string | null;
  email?: string | null;
  headerText?: string | null;
  receiptHeading?: string | null;
  validityLabel?: string | null;
  thankYouMessage?: string | null;
  showLogo?: boolean;
  logoSha256: string | null;
  logoAssetId?: string | null;
  logoUrl?: string | null;
  headerImageAssetId?: string | null;
  headerImageUrl?: string | null;
  receiptAssetId?: string | null;
  receiptAssetUrl?: string | null;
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
  cardType: CardType | null;
  cardLastFour: string | null;
  upiId: string | null;
  showPaymentDetails: boolean;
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

/** A row of the receipt history (GET /receipts or GET /admin/receipts). */
export type ReceiptSummary = Pick<
  Receipt,
  'id' | 'receiptNumber' | 'status' | 'issuedAt' | 'memberName' | 'memberCode' | 'memberPhone' | 'total' | 'paymentMethod'
> & {
  membershipType?: string | null;
  subtotal?: Money;
  discount?: Money;
  reissuedFrom?: { id: string; receiptNumber: string } | null;
  reissuedAs?: { id: string; receiptNumber: string } | null;
  sheetStatus: SheetStatus | null;
};

export interface AdminReceiptsPage {
  data: ReceiptSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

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

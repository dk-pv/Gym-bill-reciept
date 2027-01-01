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

export type PaperWidthMm = 80 | 100 | 120;
export type DurationUnit = 'DAYS' | 'WEEKS' | 'MONTHS' | 'YEARS';
export type PricingType = 'FIXED' | 'VARIABLE';
export type MemberStatus = 'ACTIVE' | 'INACTIVE' | 'EXPIRED' | 'ARCHIVED';
export type MembershipPeriodStatus = 'ACTIVE' | 'UPCOMING' | 'EXPIRED' | 'CANCELLED';
export type MemberGender = 'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY';
export type MemberIdYearMode = 'NONE' | 'CALENDAR_YEAR' | 'FINANCIAL_YEAR';

export type AdminRole = 'ADMIN' | 'STAFF';
export type AssetKind = 'LOGO' | 'HEADER_IMAGE' | 'RECEIPT_ASSET';

export interface AdminUser {
  id: string;
  fullName?: string | null;
  email: string | null;
  mobile?: string | null;
  role: AdminRole;
  active?: boolean;
  lastLoginAt?: string | null;
}

export interface StaffMember {
  id: string;
  fullName: string;
  email: string | null;
  mobile: string | null;
  role: 'STAFF';
  active: boolean;
  ptEnabled: boolean;
  ptRatePerSession: Money;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  receiptCount: number;
}

export interface PtStaffOption {
  id: string;
  fullName: string;
  ptRatePerSession: Money;
}

export interface CreateStaffInput {
  fullName: string;
  email: string;
  mobile?: string;
  password: string;
  confirmPassword: string;
  active?: boolean;
  ptEnabled?: boolean;
  ptRatePerSession?: Money;
}

export interface UpdateStaffInput {
  fullName?: string;
  email?: string;
  mobile?: string | null;
  ptEnabled?: boolean;
  ptRatePerSession?: Money;
}

export interface AdminAccount {
  id: string;
  fullName: string;
  email: string | null;
  mobile: string | null;
  role: 'ADMIN';
  active: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminsListResponse {
  data: AdminAccount[];
  total: number;
  activeCount: number;
}

export interface CreateAdminInput {
  fullName: string;
  email: string;
  mobile: string;
  password: string;
  confirmPassword: string;
}

export interface UpdateAdminInput {
  fullName?: string;
  email?: string;
  mobile?: string;
  active?: boolean;
}

export interface StaffPage {
  data: StaffMember[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface AuditLogItem {
  id: string;
  actorId: string | null;
  actorName: string | null;
  actorRole: AdminRole | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  summary: string;
  createdAt: string;
}

export interface AuditLogPage {
  data: AuditLogItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface StaffDetail extends StaffMember {
  receipts: ReceiptSummary[];
  activity: AuditLogItem[];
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
  logoSizePercent?: number;
  gstEnabled: boolean;
  gstin?: string;
  gstLegalName?: string;
  pricesIncludeGst: boolean;
  paperWidthMm?: PaperWidthMm;
  memberIdPrefix?: string;
  memberIdSeparator?: string;
  memberIdDigits?: number;
  memberIdStartNumber?: number;
  memberIdYearMode?: MemberIdYearMode;
}

export type GymSettings = {
  [K in keyof GymSettingsInput]-?: undefined extends GymSettingsInput[K]
    ? NonNullable<GymSettingsInput[K]> | null
    : GymSettingsInput[K];
} & {
  showLogo: boolean;
  logoSizePercent?: number | null;
  paperWidthMm: PaperWidthMm;
  memberIdPrefix: string;
  memberIdSeparator: string;
  memberIdDigits: number;
  memberIdStartNumber: number;
  memberIdYearMode: MemberIdYearMode;
  ptEnabled: boolean;
  ptRatePerSession: Money;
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

export interface MembershipPlanInput {
  planCode?: string;
  name: string;
  description?: string;
  durationValue: number;
  durationUnit: DurationUnit;
  pricingType: PricingType;
  price: Money;
  active?: boolean;
  displayOrder?: number;
}

export interface MembershipPlan {
  id: string;
  planCode: string;
  name: string;
  description: string | null;
  durationValue: number;
  durationUnit: DurationUnit;
  pricingType: PricingType;
  price: Money;
  active: boolean;
  archivedAt: string | null;
  displayOrder: number;
  catalogueItemId: string;
  createdAt: string;
  updatedAt: string;
}

export interface MemberIdConfigInput {
  memberIdPrefix: string;
  memberIdSeparator: '' | '-' | '/' | '_';
  memberIdDigits: number;
  memberIdStartNumber: number;
  memberIdYearMode: MemberIdYearMode;
}

export interface MemberIdPreview {
  sample: string;
  nextSequence: number;
  scopeKey: string;
}

export interface MemberInput {
  memberCode?: string;
  name: string;
  mobile?: string;
  email?: string;
  gender?: MemberGender;
  dateOfBirth?: string;
  address?: string;
  membershipPlanId?: string;
  membershipStartDate?: string;
  membershipExpiryDate?: string;
  status?: MemberStatus;
  notes?: string;
}

export interface BillingMemberInput {
  name: string;
  mobile?: string;
  gender?: MemberGender;
}

export interface UpcomingMembership {
  id: string;
  membershipPlanId: string | null;
  planName: string;
  planCode: string | null;
  startDate: string;
  expiryDate: string;
  status: MembershipPeriodStatus;
}

export interface BillingMember {
  id: string;
  memberCode: string;
  name: string;
  mobile: string | null;
  membershipPlanId: string | null;
  membershipPlanName: string | null;
  membershipStartDate: string | null;
  membershipExpiryDate: string | null;
  status: MemberStatus;
  upcomingMemberships?: UpcomingMembership[];
}

export interface Member {
  id: string;
  memberCode: string;
  name: string;
  mobile: string | null;
  email: string | null;
  gender: MemberGender | null;
  dateOfBirth: string | null;
  address: string | null;
  membershipPlanId: string | null;
  membershipPlanName: string | null;
  membershipPlan?: Pick<MembershipPlan, 'id' | 'name'> | null;
  membershipStartDate: string | null;
  membershipExpiryDate: string | null;
  status: MemberStatus;
  notes: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MembershipHistoryItem {
  id: string;
  memberId: string;
  membershipPlanId: string | null;
  planName: string;
  planCode: string | null;
  priceCharged: Money | null;
  eventType: string;
  status?: MembershipPeriodStatus;
  startDate: string | null;
  expiryDate: string | null;
  receiptId: string | null;
  receipt?: { id: string; receiptNumber: string; issuedAt: string; total: Money; status: ReceiptStatus } | null;
  notes: string | null;
  createdAt: string;
}

export interface MemberDetail extends Omit<Member, 'membershipPlan'> {
  membershipPlan?: MembershipPlan | null;
  upcomingMemberships?: UpcomingMembership[];
  history: MembershipHistoryItem[];
  receipts: ReceiptSummary[];
}

export interface MembersPage {
  data: Member[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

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
  membershipPlan?: Pick<
    MembershipPlan,
    'id' | 'planCode' | 'durationValue' | 'durationUnit' | 'pricingType' | 'displayOrder' | 'archivedAt'
  > | null;
}

export interface ReceiptLineInput {
  itemType?: 'PERSONAL_TRAINING';
  catalogueItemId?: string | null;
  customName?: string;
  quantity: number;
  /** Rejected on server for catalogue items and PT; required (> 0) for manual custom items. */
  unitPrice?: Money;
  /** Required when itemType is PERSONAL_TRAINING: active PT-enabled STAFF UUID. */
  ptStaffId?: string;
  /** Required when itemType is PERSONAL_TRAINING (1-100 sessions). */
  ptSections?: number;
  /** Required when itemType is PERSONAL_TRAINING (1-12 months). */
  ptDurationMonths?: number;
  /** India calendar date (YYYY-MM-DD) for Personal Training start; defaults to today (IST) on server if omitted. */
  ptStartDate?: string;
}

export interface ReceiptInput {
  memberId?: string;
  membershipPlanId?: string;
  memberName?: string;
  memberCode?: string;
  memberPhone?: string;
  membershipType?: string;
  membershipStart?: string;
  membershipEnd?: string;
  /** Optional concurrency guard: start date the user saw and confirmed in preview. */
  expectedMembershipStart?: string;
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
  itemType?: 'PERSONAL_TRAINING';
  catalogueItemId: string | null;
  name: string;
  sacCode: string | null;
  unitPrice: Money;
  quantity: number;
  ptSections?: number | null;
  ptDurationMonths?: number | null;
  ptRatePerSection?: Money | null;
  ptStartDate?: string | null;
  ptEndDate?: string | null;
  ptStaffId?: string | null;
  ptStaffName?: string | null;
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
  logoSizePercent?: number | null;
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
  memberId?: string | null;
  membershipPlanId?: string | null;
  paperWidthMm?: PaperWidthMm;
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
  createdByAdminId?: string | null;
  createdByUsername?: string | null;
  createdByName?: string | null;
  createdByRole?: AdminRole | null;
}

/** A row of the receipt history (GET /receipts or GET /admin/receipts). */
export type ReceiptSummary = Pick<
  Receipt,
  | 'id'
  | 'receiptNumber'
  | 'status'
  | 'issuedAt'
  | 'memberName'
  | 'memberCode'
  | 'memberPhone'
  | 'total'
  | 'paymentMethod'
  | 'createdByAdminId'
  | 'createdByUsername'
  | 'createdByName'
  | 'createdByRole'
> & {
  membershipType?: string | null;
  subtotal?: Money;
  discount?: Money;
  reissuedFrom?: { id: string; receiptNumber: string } | null;
  reissuedAs?: { id: string; receiptNumber: string } | null;
};

export interface AdminReceiptsPage {
  data: ReceiptSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface AdminDashboard {
  totalReceipts: number;
  activeStaff: number;
  activeMembers: number;
  expiringSoon: number;
}

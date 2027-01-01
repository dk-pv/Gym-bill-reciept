'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useAuth } from '@/components/auth-provider';
import { BnbReceipt, LiveIstDateTime, useReceiptFontInfo } from '@/components/bnb-receipt';
import { useConfirm } from '@/components/confirm-provider';
import { Icon, type IconName } from '@/components/icon';
import { MemberDetailsFields } from '@/components/member-selector';
import { NumericInput } from '@/components/numeric-input';
import { ReceiptActions } from '@/components/receipt-actions';
import { validateDecimalInput, validateIntegerInput } from '@/lib/numeric';
import { PanelRowSkeleton, ReceiptMakerSkeleton } from '@/components/skeletons';

const PanelFormLoading = () => <PanelRowSkeleton rows={3} />;
const BusinessDetailsForm = dynamic(
  () => import('@/components/admin-forms').then((m) => m.BusinessDetailsForm),
  { ssr: false, loading: PanelFormLoading },
);
const CatalogueManager = dynamic(
  () => import('@/components/admin-forms').then((m) => m.CatalogueManager),
  { ssr: false, loading: PanelFormLoading },
);
const ReceiptDesignForm = dynamic(
  () => import('@/components/admin-forms').then((m) => m.ReceiptDesignForm),
  { ssr: false, loading: PanelFormLoading },
);
const PaperSettingsForm = dynamic(
  () => import('@/components/admin-plan-member-forms').then((m) => m.PaperSettingsForm),
  { ssr: false, loading: PanelFormLoading },
);

const BillingMemberModal = dynamic(
  () => import('@/components/member-form-modal').then((m) => m.BillingMemberModal),
  { ssr: false },
);
import { useToast } from '@/components/toast-provider';
import { ApiError, api, errorMessage } from '@/lib/api/client';
import type {
  ActivePaymentMethod,
  BillingMember,
  CardType,
  CatalogueItem,
  GymSettings,
  Issuer,
  MemberDetail,
  MembershipPeriodStatus,
  MembershipPlan,
  PtStaffOption,
  Quote,
  Receipt,
  ReceiptInput,
  ReceiptLineInput,
  ReceiptSummary,
} from '@/lib/api/types';
import { CARD_TYPES, PAYMENT_METHODS } from '@/lib/api/types';
import { validateInternationalPhone } from '@/lib/countries';
import {
  cardLastFourProblem,
  displayCatalogueName,
  inr,
  isLegacyMembershipCatalogueItem,
  ptBreakdownLabel,
  ptMoney,
  receiptDate,
  receiptDay,
  receiptTime,
  upiIdProblem,
} from '@/lib/format';
import {
  isValidYmdDate,
  previewSequentialSchedule,
  resolveEffectiveMembershipAnchor,
  todayIst,
  validateMembershipStartYmd,
} from '@/lib/membership';
import { computePtValidUntil, validatePtStartYmd } from '@/lib/pt-dates';
import { ptStaffReissueBlockReason, resolvePtStaffScope } from '@/lib/pt-staff';
import { useApi } from '@/lib/use-api';
import { useDebounced } from '@/lib/use-debounced';
import { perfMark, perfMeasure } from '@/lib/perf';

const MONEY = /^\d{1,10}(\.\d{1,2})?$/;
const optional = (s: string) => s.trim() || undefined;
const money = (s: string) => (MONEY.test(s) ? s : undefined);

interface FormLine {
  lineKey: string;
  itemType?: 'PERSONAL_TRAINING';
  catalogueItemId?: string;
  customName?: string;
  customAmountText?: string;
  quantity: number;
  quantityText?: string;
  ptStaffId?: string;
  originalPtStaffName?: string;
  ptSections?: number;
  ptSectionsText?: string;
  ptDurationMonths?: number;
  ptStartDate?: string;
}

interface Form {
  memberId: string;
  memberCode: string;
  memberName: string;
  memberPhone: string;
  membershipPlanId: string;
  membershipStartDate: string;
  lines: FormLine[];
  discount: string;
  paymentMethod: ActivePaymentMethod;
  amountReceived: string;
  cardType: CardType | '';
  cardLastFour: string;
  upiId: string;
  showPaymentDetails: boolean;
  reason: string;
}

const EMPTY: Form = {
  memberId: '',
  memberCode: '',
  memberName: '',
  memberPhone: '',
  membershipPlanId: '',
  membershipStartDate: '',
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

const PT_LINE_KEY = 'pt';
const PT_MONTH_OPTIONS = Array.from({ length: 12 }, (_, i) => i + 1);
const isPersonalTraining = (name: string) => name.toLowerCase().includes('personal training');

function fromReceipt(r: Receipt, plans: MembershipPlan[]): Form {
  const fixedPlanIds = new Set(plans.filter((p) => p.pricingType === 'FIXED').map((p) => p.id));
  const fixedCatIds = new Set(plans.filter((p) => p.pricingType === 'FIXED').map((p) => p.catalogueItemId));
  const variableCatIds = new Set(plans.filter((p) => p.pricingType === 'VARIABLE').map((p) => p.catalogueItemId));
  const primaryPlanId =
    r.membershipPlanId && fixedPlanIds.has(r.membershipPlanId) ? r.membershipPlanId : '';
  const hasFixedItem = r.items.some((i) => i.catalogueItemId && fixedCatIds.has(i.catalogueItemId));
  const today = todayIst();
  const rawStart = r.membershipStart?.slice(0, 10) ?? '';
  const restoredStart = hasFixedItem
    ? rawStart && isValidYmdDate(rawStart)
      ? rawStart > today
        ? today
        : rawStart
      : today
    : '';
  const walkIn = r.memberName === 'Walk-in' || r.memberName === 'Walk-in Customer' || r.memberName === '-';
  return {
    ...EMPTY,
    memberId: r.memberId ?? '',
    memberCode: r.memberCode ?? '',
    memberName: walkIn ? '' : r.memberName,
    memberPhone: r.memberPhone ?? '',
    membershipPlanId: primaryPlanId,
    membershipStartDate: restoredStart,
    lines: r.items.map((i) => {
      const isPtLine =
        Boolean(i.ptSections) ||
        (i.catalogueItemId ? variableCatIds.has(i.catalogueItemId) : false) ||
        (!i.catalogueItemId && i.name.trim().toLowerCase() === 'personal training');
      if (isPtLine) {
        const sessions = i.ptSections ?? 1;
        const rawPtStart = i.ptStartDate?.slice(0, 10) ?? '';
        const restoredPtStart =
          rawPtStart && isValidYmdDate(rawPtStart)
            ? rawPtStart > today
              ? today
              : rawPtStart
            : today;
        return {
          lineKey: PT_LINE_KEY,
          itemType: 'PERSONAL_TRAINING' as const,
          quantity: 1,
          ptStaffId: i.ptStaffId ?? undefined,
          originalPtStaffName: i.ptStaffName ?? undefined,
          ptSections: sessions,
          ptSectionsText: String(sessions),
          ptDurationMonths: i.ptDurationMonths ?? 1,
          ptStartDate: restoredPtStart,
        };
      }
      if (!i.catalogueItemId) {
        return {
          lineKey: `custom:${i.id}`,
          customName: i.name,
          customAmountText: i.unitPrice,
          quantity: i.quantity,
          quantityText: String(i.quantity),
        };
      }
      const isFixedPlan = plans.some(
        (p) => p.pricingType === 'FIXED' && p.catalogueItemId === i.catalogueItemId,
      );
      return {
        lineKey: isFixedPlan ? `plan:${i.id}` : i.catalogueItemId,
        catalogueItemId: i.catalogueItemId,
        quantity: i.quantity,
        quantityText: String(i.quantity),
      };
    }),
    discount: Number(r.discount) === 0 ? '' : r.discount,
    paymentMethod: r.paymentMethod === 'BANK_TRANSFER' ? 'CASH' : r.paymentMethod,
    amountReceived: r.paymentMethod === 'CASH' ? r.amountReceived : '',
    cardType: r.cardType ?? '',
    cardLastFour: r.cardLastFour ?? '',
    upiId: r.upiId ?? '',
    showPaymentDetails: r.showPaymentDetails ?? true,
  };
}

function formWithMember(base: Form, m: BillingMember): Form {
  return {
    ...base,
    memberId: m.id,
    memberCode: m.memberCode,
    memberName: m.name,
    memberPhone: m.mobile ?? '',
  };
}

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
  logoSizePercent,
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
  logoSizePercent,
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

function toBillingMember(m: MemberDetail): BillingMember {
  return {
    id: m.id,
    memberCode: m.memberCode,
    name: m.name,
    mobile: m.mobile,
    membershipPlanId: m.membershipPlanId,
    membershipPlanName: m.membershipPlanName,
    membershipStartDate: m.membershipStartDate,
    membershipExpiryDate: m.membershipExpiryDate,
    status: m.status,
    upcomingMemberships: m.upcomingMemberships ?? [],
  };
}

export default function ReceiptMaker() {
  const { user, admin } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const reissueId = searchParams.get('reissue');
  const memberIdParam = searchParams.get('memberId');
  const [run, setRun] = useState(0);
  const catalogue = useApi(
    (signal) => (user ? api.listCatalogue(false, { signal }) : Promise.resolve(null)),
    user ? 'catalogue' : '',
  );
  const plans = useApi(
    (signal) => (user ? api.listPlans({ signal }) : Promise.resolve(null)),
    user ? 'plans' : '',
  );
  const settings = useApi(
    (signal) => (user ? api.getSettings({ signal }) : Promise.resolve(null)),
    user ? 'settings' : '',
  );
  const ptStaff = useApi(
    (signal) => (user ? api.listBillingPtStaff({ signal }) : Promise.resolve(null)),
    user ? `billing-pt-staff:${user.id}` : '',
  );
  const original = useApi<Receipt | null>(
    (signal) => (user && reissueId ? api.getReceipt(reissueId, { signal }) : Promise.resolve(null)),
    user ? `original:${reissueId}` : '',
  );
  const prefillMember = useApi<MemberDetail | null>(
    (signal) =>
      admin && memberIdParam && !reissueId
        ? api.getMember(memberIdParam, { signal })
        : Promise.resolve(null),
    admin && memberIdParam && !reissueId ? `prefill-member:${memberIdParam}` : '',
  );

  const error =
    catalogue.error ??
    plans.error ??
    settings.error ??
    ptStaff.error ??
    original.error ??
    prefillMember.error;
  if (error) {
    return (
      <div className="alert space-y-2" role="alert">
        <p>{error}</p>
        <button
          type="button"
          className="btn"
          onClick={() =>
            [catalogue, plans, settings, ptStaff, original, prefillMember].forEach((r) => r.reload())
          }
        >
          Try again
        </button>
      </div>
    );
  }
  if (
    !catalogue.data ||
    !plans.data ||
    !settings.data ||
    !ptStaff.data ||
    original.loading ||
    prefillMember.loading
  ) {
    return <ReceiptMakerSkeleton />;
  }
  return (
    <Editor
      key={`${reissueId}:${memberIdParam}:${prefillMember.data?.id ?? ''}:${run}`}
      catalogue={catalogue.data}
      plans={plans.data}
      settings={settings.data}
      ptStaff={ptStaff.data}
      issuer={issuerOf(settings.data)}
      gstEnabled={settings.data.gstEnabled}
      original={original.data ?? null}
      initialMember={prefillMember.data ? toBillingMember(prefillMember.data) : null}
      onPricesChanged={() => {
        catalogue.reload();
        plans.reload();
      }}
      onSettingsChanged={settings.reload}
      onPtStaffChanged={ptStaff.reload}
      onReset={() => (reissueId || memberIdParam ? router.replace('/') : setRun((n) => n + 1))}
    />
  );
}

function Editor({
  catalogue,
  plans,
  settings,
  ptStaff,
  issuer,
  gstEnabled,
  original,
  initialMember,
  onPricesChanged,
  onSettingsChanged,
  onPtStaffChanged,
  onReset,
}: {
  catalogue: CatalogueItem[];
  plans: MembershipPlan[];
  settings: GymSettings;
  ptStaff: PtStaffOption[];
  issuer: Issuer;
  gstEnabled: boolean;
  original: Receipt | null;
  initialMember: BillingMember | null;
  onPricesChanged: () => void;
  onSettingsChanged: () => void;
  onPtStaffChanged: () => void;
  onReset: () => void;
}) {
  const { user, admin } = useAuth();
  const toast = useToast();
  const askConfirm = useConfirm();
  const [manageProducts, setManageProducts] = useState(false);
  const [businessOpen, setBusinessOpen] = useState(false);
  const [designOpen, setDesignOpen] = useState(false);
  const [createMemberOpen, setCreateMemberOpen] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const [productsOpen, setProductsOpen] = useState(() => catalogue.length === 0 && plans.length === 0);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [customDraftName, setCustomDraftName] = useState('');
  const [customDraftAmount, setCustomDraftAmount] = useState('');
  const [customDraftError, setCustomDraftError] = useState<string>();

  const byId = new Map(catalogue.map((i) => [i.id, i]));
  const fixedPlans = plans.filter((p) => p.pricingType === 'FIXED');
  const allPlanCatIds = new Set(plans.map((p) => p.catalogueItemId));
  const standaloneProducts = catalogue.filter(
    (i) => !i.membershipPlan && !isLegacyMembershipCatalogueItem(i.name),
  );
  const { selfPtStaff, visiblePtStaff, isLockedToSelf, defaultPtStaffId } =
    resolvePtStaffScope(user, ptStaff);
  const ptStaffById = new Map(visiblePtStaff.map((s) => [s.id, s]));
  const ptAvailable = visiblePtStaff.length > 0;

  const initial = original
    ? fromReceipt(original, plans)
    : initialMember
      ? formWithMember(EMPTY, initialMember)
      : EMPTY;

  const [selectedMember, setSelectedMember] = useState<BillingMember | null>(initialMember);
  const [form, setForm] = useState(initial);
  const [saved, setSaved] = useState<Receipt | null>(null);
  const [confirm, setConfirm] = useState<{
    quote: Quote;
    note?: string;
    receiptDateYmd: string;
    resolvedSchedule?: { start: string; end: string };
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [view, setView] = useState<'edit' | 'preview'>('edit');
  const attempt = useRef<{ payload: string; key: string } | null>(null);
  const submittingRef = useRef(false);
  const refreshed403KeyRef = useRef<string>('');
  const dialog = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [draftIssuedAt] = useState(() => new Date().toISOString());
  const asideRef = useRef<HTMLElement>(null);
  const fontInfo = useReceiptFontInfo();
  const fontLabel = !fontInfo
    ? '…'
    : fontInfo.mixcaseInstalled && fontInfo.mixcaseWebfontEnabled
      ? 'Mixcase'
      : fontInfo.mixcaseInstalled
        ? 'Mixcase (PDF) · Noto Sans (Web)'
        : 'Noto Sans';

  useEffect(() => {
    perfMark('receipt-maker-interactive');
    perfMeasure('login-to-receipt-maker', 'login-submit', 'receipt-maker-interactive');
    perfMeasure('init-to-receipt-maker', 'app-init', 'receipt-maker-interactive');
  }, []);

  const set = <K extends keyof Form>(field: K) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));
  const setLines = (update: (lines: Form['lines']) => Form['lines']) =>
    setForm((f) => ({ ...f, lines: update(f.lines) }));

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

  const fixedPlanByCatId = new Map(fixedPlans.map((p) => [p.catalogueItemId, p]));
  const selectedFixedPlanLines = form.lines.flatMap((l) => {
    if (!l.catalogueItemId) return [];
    const plan = fixedPlanByCatId.get(l.catalogueItemId);
    return plan ? [{ line: l, plan }] : [];
  });
  const ptLine = form.lines.find((l) => l.itemType === 'PERSONAL_TRAINING') ?? null;
  const selectedPtStaff = ptLine?.ptStaffId ? (ptStaffById.get(ptLine.ptStaffId) ?? null) : null;
  const ptRate = selectedPtStaff?.ptRatePerSession ?? '0';
  const originalPtLine =
    original?.items.find(
      (i) =>
        Boolean(i.ptSections) ||
        (!i.catalogueItemId && i.name.trim().toLowerCase() === 'personal training'),
    ) ?? null;
  const originalPtReissueBlock = ptStaffReissueBlockReason({
    selfPtStaff,
    isReissue: Boolean(original),
    originalPtStaffId: originalPtLine ? (originalPtLine.ptStaffId ?? null) : undefined,
    originalPtStaffName: originalPtLine?.ptStaffName ?? null,
  });
  const ptLineBlockReason = ptStaffReissueBlockReason({
    selfPtStaff,
    isReissue: Boolean(original),
    originalPtStaffId: originalPtLine ? (originalPtLine.ptStaffId ?? null) : undefined,
    originalPtStaffName: originalPtLine?.ptStaffName ?? null,
    currentPtStaffId: ptLine?.ptStaffId ?? null,
  });
  const ptStaffWarning =
    ptLine && !selectedPtStaff
      ? ptLineBlockReason
        ? ptLineBlockReason
        : ptLine.ptStaffId
          ? ptLine.originalPtStaffName
            ? `Previously assigned PT Staff (${ptLine.originalPtStaffName}) is no longer available for PT. Please select an active PT staff member.`
            : 'Selected PT staff member is no longer available for PT. Please select an active PT staff member.'
          : original && originalPtLine && !originalPtLine.ptStaffId
            ? 'This legacy PT receipt has no PT staff assigned. Please select an active PT staff member to reissue.'
            : undefined
      : undefined;
  const ptRateChangedNotice =
    original &&
    originalPtLine &&
    selectedPtStaff &&
    originalPtLine.ptStaffId === selectedPtStaff.id &&
    originalPtLine.ptRatePerSection &&
    Number(originalPtLine.ptRatePerSection) !== Number(selectedPtStaff.ptRatePerSession)
      ? `Current rate for ${selectedPtStaff.fullName} is ${ptMoney(selectedPtStaff.ptRatePerSession)}/session (original receipt: ${ptMoney(originalPtLine.ptRatePerSection)}/session).`
      : undefined;
  const isPtOnly =
    form.lines.length > 0 && form.lines.every((l) => l.itemType === 'PERSONAL_TRAINING');
  const productLines = form.lines.filter(
    (l) => l.itemType !== 'PERSONAL_TRAINING' && !!l.catalogueItemId && !allPlanCatIds.has(l.catalogueItemId),
  );
  const extraLegacyPlanLines = form.lines.filter(
    (l) =>
      l.itemType !== 'PERSONAL_TRAINING' &&
      !!l.catalogueItemId &&
      allPlanCatIds.has(l.catalogueItemId) &&
      !fixedPlanByCatId.has(l.catalogueItemId),
  );
  const customLines = form.lines.filter(
    (l) => l.itemType !== 'PERSONAL_TRAINING' && !l.catalogueItemId,
  );
  const shownProductLines = [...extraLegacyPlanLines, ...productLines, ...customLines];

  const fixedPlanCounts = new Map<string, number>();
  for (const { line, plan } of selectedFixedPlanLines) {
    fixedPlanCounts.set(plan.name, (fixedPlanCounts.get(plan.name) ?? 0) + Math.max(1, line.quantity || 1));
  }
  const derivedMembershipType = [
    ...[...fixedPlanCounts.entries()].map(([name, count]) => (count > 1 ? `${name} (${count})` : name)),
    ...(ptLine ? ['Personal Training'] : []),
  ]
    .join(', ')
    .slice(0, 60);
  const derivedMembershipPlanId = selectedFixedPlanLines[0]?.plan.id ?? '';

  // Validate selected PT staff, sessions (1-100), duration (1-12 months), and PT start date for Personal Training.
  const today = todayIst();
  let ptError: string | undefined;
  let ptSessionError: string | undefined;
  let ptDateError: string | undefined;
  const quantityErrorsByKey = new Map<string, string>();
  const customErrorsByKey = new Map<string, { name?: string; amount?: string }>();
  for (const l of form.lines) {
    if (l.itemType === 'PERSONAL_TRAINING') {
      if (!ptAvailable) {
        ptError = ptStaffWarning ?? 'No PT staff configured.';
      } else if (!l.ptStaffId) {
        ptError =
          ptStaffWarning ?? 'Please select a PT staff member.';
      } else if (!ptStaffById.has(l.ptStaffId)) {
        ptError =
          ptStaffWarning ?? 'Selected PT staff member is no longer available for PT. Please select another PT staff member.';
      } else {
        const secCheck = validateIntegerInput(
          l.ptSectionsText ?? String(l.ptSections ?? 1),
          { label: 'Number of sessions', min: 1, max: 100 },
        );
        if (secCheck.error) {
          ptSessionError = secCheck.error;
          ptError = secCheck.error;
        } else if (!l.ptDurationMonths || l.ptDurationMonths < 1 || l.ptDurationMonths > 12) {
          ptSessionError = 'Select duration (1–12 months).';
          ptError = ptSessionError;
        } else {
          const dateErr = validatePtStartYmd(l.ptStartDate, today);
          if (dateErr) {
            ptDateError = dateErr;
            ptError = dateErr;
          }
        }
      }
      continue;
    }
    if (!l.catalogueItemId) {
      const nameErr = !l.customName?.trim() ? 'Enter an item description.' : undefined;
      const amtCheck = validateDecimalInput(l.customAmountText ?? '', {
        label: 'Amount',
        allowZero: false,
      });
      if (nameErr || amtCheck.error) {
        customErrorsByKey.set(l.lineKey, { name: nameErr, amount: amtCheck.error });
      }
      const qtyCheck = validateIntegerInput(
        l.quantityText ?? String(l.quantity),
        { label: 'Quantity', min: 1, max: 1000 },
      );
      if (qtyCheck.error) {
        quantityErrorsByKey.set(l.lineKey, qtyCheck.error);
      }
      continue;
    }
    const qtyCheck = validateIntegerInput(
      l.quantityText ?? String(l.quantity),
      { label: 'Quantity', min: 1, max: 1000 },
    );
    if (qtyCheck.error) {
      quantityErrorsByKey.set(l.lineKey, qtyCheck.error);
    }
  }
  const firstCustomEntry = customErrorsByKey.values().next().value;
  const firstCustomError = firstCustomEntry?.name ?? firstCustomEntry?.amount;
  const firstQuantityError = quantityErrorsByKey.values().next().value;

  const quoteItems: ReceiptLineInput[] = form.lines.map((l) => {
    if (l.itemType === 'PERSONAL_TRAINING') {
      return {
        itemType: 'PERSONAL_TRAINING',
        quantity: 1,
        ...(l.ptStaffId ? { ptStaffId: l.ptStaffId } : {}),
        ptSections: l.ptSections ?? 1,
        ptDurationMonths: l.ptDurationMonths ?? 1,
        ptStartDate: (l.ptStartDate ?? '').trim() || today,
      };
    }
    if (!l.catalogueItemId) {
      return {
        customName: l.customName?.trim() ?? '',
        unitPrice: l.customAmountText?.trim() ?? '',
        quantity: l.quantity,
      };
    }
    return { catalogueItemId: l.catalogueItemId, quantity: l.quantity };
  });

  // Preview consecutive membership schedule:
  // - If member has an existing ACTIVE/UPCOMING plan ending after today (IST), sequential
  //   scheduling always takes precedence to prevent overlapping periods.
  // - Otherwise anchor at the user-selected Membership Start Date (defaulting to today IST).
  // Personal Training duration is informational only and never modifies membership validity.
  const hasFixedPlans = selectedFixedPlanLines.length > 0;
  const { anchor: effectiveStartAnchor, deferredByExistingSchedule } =
    resolveEffectiveMembershipAnchor(
      today,
      selectedMember
        ? [
            selectedMember.membershipExpiryDate,
            ...(selectedMember.upcomingMemberships ?? []).map((u) => u.expiryDate),
          ]
        : [],
      form.membershipStartDate,
    );
  const hasExistingSchedule = hasFixedPlans && deferredByExistingSchedule;
  const membershipStartError =
    hasFixedPlans && !hasExistingSchedule
      ? validateMembershipStartYmd(form.membershipStartDate, today)
      : undefined;
  const scheduledFixedRows: Array<{
    lineKey: string;
    start: string;
    end: string;
    status: MembershipPeriodStatus;
  }> = [];
  let scheduleCursor = effectiveStartAnchor;
  if (scheduleCursor) {
    for (const { line, plan } of selectedFixedPlanLines) {
      const qty = Math.max(1, line.quantity || 1);
      const periods = previewSequentialSchedule(
        scheduleCursor,
        Array.from({ length: qty }, () => ({
          durationValue: plan.durationValue,
          durationUnit: plan.durationUnit,
        })),
        today,
      );
      if (periods.length) {
        scheduleCursor = periods[periods.length - 1].end;
        scheduledFixedRows.push({
          lineKey: line.lineKey,
          start: periods[0].start,
          end: periods[periods.length - 1].end,
          status: periods[0].status,
        });
      }
    }
  }
  const scheduledByKey = new Map(scheduledFixedRows.map((row) => [row.lineKey, row]));
  const derivedValidity = scheduledFixedRows.length
    ? {
        start: scheduledFixedRows[0].start,
        end: scheduledFixedRows[scheduledFixedRows.length - 1].end,
      }
    : null;
  const isBackdatedStart =
    hasFixedPlans &&
    !hasExistingSchedule &&
    !membershipStartError &&
    Boolean(form.membershipStartDate) &&
    form.membershipStartDate < today;
  const originalQueuedFutureStart =
    original?.membershipStart && original.membershipStart.slice(0, 10) > today
      ? original.membershipStart.slice(0, 10)
      : undefined;

  const phoneError = validateInternationalPhone(form.memberPhone);

  const quoteInput = {
    items: quoteItems,
    discount: money(form.discount),
    amountReceived: cash ? money(form.amountReceived) : undefined,
  };
  const quoteKey =
    form.lines.length && !ptError && !firstCustomError && !firstQuantityError
      ? JSON.stringify(quoteInput)
      : '';
  const debounced = useDebounced(quoteKey, 200);
  const quote = useApi(
    (signal) =>
      debounced
        ? api.quote(JSON.parse(debounced), { signal }).catch((err: unknown) => {
            if (
              err instanceof ApiError &&
              err.status === 403 &&
              refreshed403KeyRef.current !== debounced
            ) {
              refreshed403KeyRef.current = debounced;
              onPtStaffChanged();
            }
            throw err;
          })
        : Promise.resolve(null),
    debounced,
  );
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
        ? `Amount is less than total (${inr(shown.total)}).`
        : undefined;
  const cardLastFourError = card && form.cardLastFour ? cardLastFourProblem(form.cardLastFour) : undefined;
  const upiError = upi && form.upiId ? upiIdProblem(form.upiId) : undefined;
  const cardMissing = card && (!form.cardType || !!cardLastFourProblem(form.cardLastFour));
  const upiMissing = upi && !!upiIdProblem(form.upiId);
  const itemsError = quote.error && !discountError ? quote.error : undefined;

  const ptPricesChanged = !!shown?.lines.some((l) => {
    if (l.itemType !== 'PERSONAL_TRAINING' || !l.ptStaffId) return false;
    const staff = ptStaffById.get(l.ptStaffId);
    if (!staff) return true;
    return (
      Number(staff.ptRatePerSession) !== Number(l.ptRatePerSection ?? 0) ||
      (!!l.ptStaffName && staff.fullName !== l.ptStaffName)
    );
  });
  const cataloguePricesChanged = !!shown?.lines.some((l) => {
    if (l.itemType === 'PERSONAL_TRAINING' || !l.catalogueItemId) return false;
    const item = byId.get(l.catalogueItemId);
    if (!item || item.membershipPlan?.pricingType === 'VARIABLE') return false;
    return Number(item.price) !== Number(l.unitPrice);
  });
  useEffect(() => {
    if (cataloguePricesChanged) {
      onPricesChanged();
      onSettingsChanged();
    }
    if (ptPricesChanged) {
      onPtStaffChanged();
    }
  }, [
    cataloguePricesChanged,
    ptPricesChanged,
    onPricesChanged,
    onSettingsChanged,
    onPtStaffChanged,
  ]);

  useEffect(() => {
    const formEl = formRef.current!;
    const reveal = (e: Event) => {
      flushSync(() => setView('edit'));
      (e.target as Element).closest('details')?.setAttribute('open', '');
    };
    formEl.addEventListener('invalid', reveal, true);
    return () => formEl.removeEventListener('invalid', reveal, true);
  }, []);

  useEffect(() => {
    const aside = asideRef.current!;
    const header = document.querySelector('header');
    const place = () => {
      const headerHeight = header?.getBoundingClientRect().height ?? (admin ? 104 : 60);
      const headerOffset = Math.ceil(headerHeight) + 12;
      // Keep aside anchored below the sticky header (never negative top on 1280x720 / 1366x768 laptops);
      // tall receipts scroll cleanly inside the right column beneath the pinned toolbar.
      aside.style.top = `${headerOffset}px`;
      aside.style.setProperty('--aside-top', `${headerOffset}px`);
    };
    const resized = new ResizeObserver(place);
    if (header) resized.observe(header);
    window.addEventListener('resize', place);
    place();
    return () => {
      resized.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [admin]);

  function applyMember(m: BillingMember | null) {
    setSelectedMember(m);
    if (!m) {
      setForm((f) => ({
        ...f,
        memberId: '',
        memberCode: '',
        memberName: '',
        memberPhone: '',
      }));
      return;
    }
    setForm((f) => formWithMember(f, m));
  }

  function addFixedPlan(planId: string) {
    if (!planId) return;
    const plan = fixedPlans.find((p) => p.id === planId);
    if (!plan || !byId.has(plan.catalogueItemId)) return;
    setForm((f) => ({
      ...f,
      membershipPlanId: f.membershipPlanId || plan.id,
      membershipStartDate: f.membershipStartDate || todayIst(),
      lines: [
        ...f.lines,
        {
          lineKey: `plan:${crypto.randomUUID()}`,
          catalogueItemId: plan.catalogueItemId,
          quantity: 1,
          quantityText: '1',
        },
      ],
    }));
    setError(undefined);
  }

  function removeFixedPlanLine(lineKey: string) {
    setForm((f) => {
      const nextLines = f.lines.filter((l) => l.lineKey !== lineKey);
      const firstRemaining = nextLines.find(
        (l) => l.catalogueItemId && fixedPlanByCatId.has(l.catalogueItemId),
      );
      return {
        ...f,
        membershipPlanId: firstRemaining?.catalogueItemId
          ? (fixedPlanByCatId.get(firstRemaining.catalogueItemId)?.id ?? '')
          : '',
        membershipStartDate: firstRemaining ? f.membershipStartDate : '',
        lines: nextLines,
      };
    });
    setError(undefined);
  }

  function togglePersonalTraining() {
    setForm((f) => {
      const exists = f.lines.some((l) => l.itemType === 'PERSONAL_TRAINING');
      if (exists) {
        return {
          ...f,
          lines: f.lines.filter((l) => l.itemType !== 'PERSONAL_TRAINING'),
        };
      }
      if (!ptAvailable) return f;
      return {
        ...f,
        lines: [
          ...f.lines,
          {
            lineKey: PT_LINE_KEY,
            itemType: 'PERSONAL_TRAINING',
            quantity: 1,
            ptStaffId: defaultPtStaffId,
            ptSections: 1,
            ptSectionsText: '1',
            ptDurationMonths: 1,
            ptStartDate: todayIst(),
          },
        ],
      };
    });
    setError(undefined);
  }

  function addProduct(id: string) {
    if (!id) return;
    setLines((ls) =>
      ls.some((l) => l.catalogueItemId === id)
        ? ls.map((l) => {
            if (l.catalogueItemId !== id) return l;
            const nextQty = Math.min(l.quantity + 1, 1000);
            return { ...l, quantity: nextQty, quantityText: String(nextQty) };
          })
        : [...ls, { lineKey: id, catalogueItemId: id, quantity: 1, quantityText: '1' }],
    );
  }

  function addCustomItem() {
    const desc = customDraftName.trim();
    if (!desc) {
      setCustomDraftError('Enter an item description.');
      return;
    }
    const amtCheck = validateDecimalInput(customDraftAmount, {
      label: 'Amount',
      allowZero: false,
    });
    if (amtCheck.error || !amtCheck.value) {
      setCustomDraftError(amtCheck.error ?? 'Enter a valid amount.');
      return;
    }
    const lineKey = `custom:${crypto.randomUUID()}`;
    setLines((ls) => [
      ...ls,
      {
        lineKey,
        customName: desc,
        customAmountText: amtCheck.value,
        quantity: 1,
        quantityText: '1',
      },
    ]);
    setCustomDraftName('');
    setCustomDraftAmount('');
    setCustomDraftError(undefined);
    setError(undefined);
  }

  async function reset() {
    const dirty = JSON.stringify(form) !== JSON.stringify(initial);
    if (!saved && dirty) {
      const ok = await askConfirm({
        title: 'Reset receipt?',
        description: 'Entered details and items will be cleared.',
        confirmLabel: 'Reset',
        tone: 'danger',
      });
      if (!ok) return;
      toast.info('Receipt reset.');
    }
    onReset();
  }

  useEffect(() => {
    if (confirm && !dialog.current?.open) dialog.current?.showModal();
    if (!confirm) dialog.current?.close();
  }, [confirm]);

  async function review(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current || busy || saved) return;
    setError(undefined);

    if (original && form.reason.trim().length < 3) {
      flushSync(() => setView('edit'));
      setError('Enter a correction reason (at least 3 characters).');
      return;
    }
    if (originalPtReissueBlock) {
      flushSync(() => setView('edit'));
      setError(originalPtReissueBlock);
      return;
    }
    if (!form.memberId && !isPtOnly) {
      flushSync(() => setView('edit'));
      setError('Please select a member before creating a receipt.');
      return;
    }
    if (!form.lines.length) {
      setProductsOpen(true);
      flushSync(() => setView('edit'));
      setError('Please add at least one plan or product to the receipt.');
      return;
    }
    if (membershipStartError) {
      setServicesOpen(true);
      flushSync(() => setView('edit'));
      setError(membershipStartError);
      return;
    }
    if (ptError) {
      setServicesOpen(true);
      flushSync(() => setView('edit'));
      setError(ptError);
      return;
    }
    if (firstCustomError) {
      setProductsOpen(true);
      flushSync(() => setView('edit'));
      setError(firstCustomError);
      return;
    }
    if (firstQuantityError) {
      if (selectedFixedPlanLines.some(({ line }) => quantityErrorsByKey.has(line.lineKey))) {
        setServicesOpen(true);
      } else {
        setProductsOpen(true);
      }
      flushSync(() => setView('edit'));
      setError(firstQuantityError);
      return;
    }
    if (phoneError) {
      flushSync(() => setView('edit'));
      setError(phoneError);
      return;
    }
    if (discountError) {
      flushSync(() => setView('edit'));
      setError(discountError);
      return;
    }
    if (cardMissing) {
      setPaymentOpen(true);
      flushSync(() => setView('edit'));
      setError(!form.cardType ? 'Select card type.' : 'Enter last 4 digits.');
      return;
    }
    if (upiMissing) {
      setPaymentOpen(true);
      flushSync(() => setView('edit'));
      setError(upiIdProblem(form.upiId) ?? 'Enter a valid UPI ID.');
      return;
    }

    submittingRef.current = true;
    setBusy(true);
    try {
      const q = await api.quote(quoteInput);
      if (Number(q.total) <= 0) {
        setProductsOpen(true);
        flushSync(() => setView('edit'));
        throw new Error('Please add at least one plan or product to the receipt.');
      }
      if (Number(q.amountReceived) < Number(q.total)) {
        setPaymentOpen(true);
        flushSync(() => setView('edit'));
        throw new Error('Amount is less than total.');
      }
      const changed = fresh && shown && shown.quoteHash !== q.quoteHash;
      setConfirm({
        quote: q,
        note: changed ? `Prices updated. New total: ${inr(q.total)}.` : undefined,
        receiptDateYmd: todayIst(),
      });
      if (changed) quote.reload();
    } catch (err) {
      if (err instanceof ApiError && (err.status === 400 || err.status === 403)) {
        onPtStaffChanged();
      }
      setError(errorMessage(err));
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  async function save() {
    if (!confirm || submittingRef.current || busy || saved) return;
    const paymentFields =
      form.paymentMethod === 'CARD'
        ? { cardType: form.cardType as CardType, cardLastFour: form.cardLastFour }
        : form.paymentMethod === 'UPI'
          ? { upiId: form.upiId.trim() }
          : {};
    const input: ReceiptInput = {
      ...(isPtOnly && !form.memberId
        ? {
            memberPhone: optional(form.memberPhone),
            membershipType: 'Personal Training',
          }
        : {
            memberId: optional(form.memberId),
            membershipPlanId: optional(derivedMembershipPlanId),
            memberName: optional(form.memberName),
            memberCode: optional(form.memberCode),
            membershipType: optional(derivedMembershipType),
            memberPhone: optional(form.memberPhone),
            ...(hasFixedPlans
              ? {
                  membershipStart: hasExistingSchedule
                    ? today
                    : form.membershipStartDate.trim(),
                  expectedMembershipStart:
                    confirm.resolvedSchedule?.start ?? derivedValidity?.start,
                }
              : {}),
          }),
      notes: original?.notes ?? undefined,
      ...quoteInput,
      paymentMethod: form.paymentMethod,
      ...paymentFields,
      showPaymentDetails: form.showPaymentDetails,
      quoteHash: confirm.quote.quoteHash,
    };
    const payload = JSON.stringify([input, original?.id, form.reason]);
    if (attempt.current?.payload !== payload) attempt.current = { payload, key: crypto.randomUUID() };

    submittingRef.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const receipt = original
        ? await api.reissueReceipt(original.id, { ...input, reason: form.reason.trim() }, attempt.current.key)
        : await api.createReceipt(input, attempt.current.key);
      setSaved(receipt);
      setConfirm(null);
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setView('preview');
      }
      toast.success(
        original
          ? `Receipt corrected (${receipt.receiptNumber}).`
          : `Receipt saved (${receipt.receiptNumber}).`,
      );
    } catch (err) {
      const conflictBody = err instanceof ApiError && err.status === 409 ? err.body : undefined;
      const changed = conflictBody?.quote as Quote | undefined;
      const scheduledStart =
        typeof conflictBody?.scheduledStart === 'string' ? conflictBody.scheduledStart : undefined;
      const scheduledEnd =
        typeof conflictBody?.scheduledEnd === 'string' ? conflictBody.scheduledEnd : undefined;
      if (scheduledStart && scheduledEnd) {
        setConfirm({
          quote: changed ?? confirm.quote,
          note: errorMessage(err),
          receiptDateYmd: todayIst(),
          resolvedSchedule: { start: scheduledStart, end: scheduledEnd },
        });
        if (changed) quote.reload();
      } else if (changed) {
        setConfirm({
          quote: changed,
          note: `Totals changed. New total: ${inr(changed.total)}.`,
          receiptDateYmd: todayIst(),
          resolvedSchedule: confirm.resolvedSchedule,
        });
        quote.reload();
        onPtStaffChanged();
      } else {
        if (err instanceof ApiError && (err.status === 400 || err.status === 403)) {
          onPtStaffChanged();
        }
        const msg = errorMessage(err);
        setError(msg);
        toast.error(msg);
      }
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  const draft: Receipt = {
    id: 'draft',
    receiptNumber: 'Assigned on save',
    financialYear: '',
    status: 'ISSUED',
    issuedAt: draftIssuedAt,
    memberId: optional(form.memberId) ?? null,
    membershipPlanId: isPtOnly ? null : optional(derivedMembershipPlanId) ?? null,
    paperWidthMm: settings.paperWidthMm ?? 100,
    memberName:
      isPtOnly && !form.memberId ? 'Walk-in Customer' : form.memberName.trim() || '-',
    memberCode: isPtOnly && !form.memberId ? null : optional(form.memberCode) ?? null,
    memberPhone: optional(form.memberPhone) ?? null,
    membershipType: optional(derivedMembershipType) ?? null,
    membershipStart: isPtOnly
      ? null
      : (confirm?.resolvedSchedule?.start ?? derivedValidity?.start ?? null),
    membershipEnd: isPtOnly
      ? null
      : (confirm?.resolvedSchedule?.end ?? derivedValidity?.end ?? null),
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

  const quotedLine = (lineKey: string) => {
    const idx = form.lines.findIndex((l) => l.lineKey === lineKey);
    return idx >= 0 ? shown?.lines[idx] : undefined;
  };
  const q = confirm?.quote;
  const short = !!q && Number(q.amountReceived) < Number(q.total);
  const methodLabel = PAYMENT_METHODS.find((m) => m.value === form.paymentMethod)?.label ?? '';
  const current = fresh ? shown : null;
  const canSubmitSave = !busy && !saved;
  const saveLabel = busy && !confirm ? 'Checking totals…' : 'Save Receipt';
  const quoteUpdating = !saved && quote.loading && form.lines.length > 0 && !ptError && !firstCustomError && !firstQuantityError;

  useEffect(() => {
    if (view !== 'preview') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
        setView('edit');
      }
    };
    const mq = window.matchMedia('(max-width: 1023px)');
    const prevHtml = document.documentElement.style.overflow;
    const prevBody = document.body.style.overflow;
    const syncScrollLock = () => {
      if (mq.matches) {
        document.documentElement.style.overflow = 'hidden';
        document.body.style.overflow = 'hidden';
      } else {
        document.documentElement.style.overflow = prevHtml;
        document.body.style.overflow = prevBody;
      }
    };
    syncScrollLock();
    mq.addEventListener('change', syncScrollLock);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      mq.removeEventListener('change', syncScrollLock);
      window.removeEventListener('keydown', onKeyDown);
      document.documentElement.style.overflow = prevHtml;
      document.body.style.overflow = prevBody;
    };
  }, [view]);

  const show = (v: typeof view) => {
    setView(v);
    if (v === 'edit') {
      window.scrollTo({ top: 0 });
    }
  };

  const resetButton = (
    <button
      type="button"
      className="btn min-h-10 shrink-0 whitespace-nowrap px-3 py-1.5 text-[11px] sm:text-xs xl:min-h-9 xl:px-2.5 xl:text-xs"
      disabled={busy}
      onClick={reset}
    >
      <Icon name="reset" className="size-3.5 shrink-0" />
      <span>{saved ? 'New Receipt' : original ? 'Cancel' : 'Reset'}</span>
    </button>
  );

  const saveButton = (
    <button
      form="receipt-form"
      className="btn-primary min-h-10 min-w-0 flex-1 whitespace-nowrap px-3 py-1.5 text-[11px] font-semibold sm:text-xs xl:min-h-9 xl:flex-none xl:shrink-0 xl:px-2.5 xl:text-xs"
      disabled={!canSubmitSave}
    >
      <Icon
        name={busy && !confirm ? 'spinner' : 'save'}
        className={busy && !confirm ? 'size-3.5 shrink-0 animate-spin' : 'size-3.5 shrink-0'}
      />
      <span className="truncate">{saveLabel}</span>
    </button>
  );

  const previewPanel = (
    <>
      <div className="card p-2.5 lg:sticky lg:top-0 lg:z-10">
        <ReceiptActions
          r={saved}
          oneRow
          primaryActions={
            <>
              {resetButton}
              {saveButton}
            </>
          }
        />
        {error && !confirm && <p className="alert mt-2" role="alert">{error}</p>}
      </div>

      {saved && (
        <div className="card space-y-1.5 border-[#B6A369] bg-[#E2DCC7]/45 p-3.5" role="status">
          <p className="font-semibold text-[#302B27]">
            Receipt saved ({saved.receiptNumber}).
          </p>
          <p className="text-xs text-[#51463F]">
            {receiptDate(saved.issuedAt)}, {receiptTime(saved.issuedAt)} IST ·{' '}
            {saved.createdByName || 'Staff'}
          </p>
          {(saved.membershipStart || saved.membershipEnd) && (
            <p className="text-xs text-[#51463F]">
              {saved.membershipStart && (
                <>
                  Membership Start: <strong className="text-[#302B27]">{receiptDay(saved.membershipStart)}</strong>
                </>
              )}
              {saved.membershipStart && saved.membershipEnd && ' · '}
              {saved.membershipEnd && (
                <>
                  Valid Thru: <strong className="text-[#302B27]">{receiptDay(saved.membershipEnd)}</strong>
                </>
              )}
            </p>
          )}
          {saved.items
            .filter((item) => item.ptSections && item.ptDurationMonths && item.ptRatePerSection)
            .map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-[#C9BD96] bg-white/80 px-2.5 py-2 text-xs text-[#302B27]"
              >
                <p className="font-semibold uppercase">{item.name}</p>
                {item.ptStaffName && <p>PT Staff: {item.ptStaffName}</p>}
                <p>Sessions: {item.ptSections}</p>
                <p>
                  Duration: {item.ptDurationMonths}{' '}
                  {item.ptDurationMonths === 1 ? 'Month' : 'Months'}
                </p>
                {item.ptStartDate && <p>PT Start Date: {receiptDay(item.ptStartDate)}</p>}
                {item.ptEndDate && <p>PT Valid Until: {receiptDay(item.ptEndDate)}</p>}
                <p>Rate per Session: {ptMoney(item.ptRatePerSection!)}</p>
                <p className="font-semibold">Total: {ptMoney(item.amount)}</p>
              </div>
            ))}
          <p className="text-xs">
            <Link className="font-medium text-[#51463F] underline" href={`/?reissue=${saved.id}`}>
              Edit &amp; Reissue
            </Link>
          </p>
        </div>
      )}

      <section
        aria-label="Receipt Preview"
        className="preview-stage overflow-x-auto rounded-2xl border border-[#DDD6C5] bg-stage px-2.5 py-4 sm:px-6 sm:py-6"
      >
        {quoteUpdating && (
          <p className="mb-3 flex items-center justify-center gap-1.5 text-center text-xs font-medium text-[#51463F]" role="status">
            <Icon name="spinner" className="size-3.5 animate-spin" />
            Updating totals…
          </p>
        )}
        {saved && (
          <p className="mb-4 flex items-center justify-center gap-2 text-center text-xs font-medium text-[#51463F]">
            <span className="size-2 shrink-0 rounded-full bg-emerald-600" aria-hidden="true" />
            {saved.receiptNumber}
          </p>
        )}
        <div
          data-width={(saved ?? draft).paperWidthMm ?? 100}
          className={`receipt-sheet mx-auto w-fit transition-opacity ${!saved && !fresh && form.lines.length ? 'opacity-60' : ''}`}
        >
          <BnbReceipt r={saved ?? draft} liveClock={!saved} />
        </div>
      </section>
    </>
  );

  const clientSummary = selectedMember
    ? `${selectedMember.memberCode} · ${selectedMember.name}`
    : isPtOnly
      ? 'Walk-in Customer'
      : form.memberName.trim() || '-';

  const serviceCount =
    selectedFixedPlanLines.reduce((sum, { line }) => sum + Math.max(1, line.quantity || 1), 0) +
    (ptLine ? 1 : 0);
  const ptComputedValidUntil =
    ptLine && !ptDateError && ptLine.ptStartDate && ptLine.ptDurationMonths
      ? (fresh && quotedLine(PT_LINE_KEY)?.ptEndDate) ||
        computePtValidUntil(ptLine.ptStartDate, ptLine.ptDurationMonths)
      : '';
  const servicesSummary = membershipStartError
    ? membershipStartError
    : ptSessionError
      ? ptSessionError
      : ptDateError
        ? ptDateError
        : ptStaffWarning
          ? 'Select PT Staff'
          : ptLine && selectedPtStaff
            ? `${derivedMembershipType} (${selectedPtStaff.fullName})`
            : derivedMembershipType
              ? `${derivedMembershipType}`
              : 'None selected';

  const productsSummary = shownProductLines.length
    ? `${shownProductLines.length} ${shownProductLines.length === 1 ? 'item' : 'items'}`
    : 'None added';

  return (
    <div className="grid items-start gap-6 pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] lg:gap-6 lg:pb-0">
      <div className="min-w-0 space-y-3">
        <form ref={formRef} id="receipt-form" onSubmit={review} className="space-y-3" noValidate>
          {original && !saved && (
            <div className="notice space-y-2">
              <p>Correcting <strong>{original.receiptNumber}</strong>.</p>
              {originalPtReissueBlock && !ptLine && (
                <p className="alert text-xs" role="alert">
                  {originalPtReissueBlock}
                </p>
              )}
              <label className="label" htmlFor="reason">Correction Reason *</label>
              <input id="reason" className="input" required minLength={3} maxLength={300} value={form.reason} onChange={set('reason')} />
            </div>
          )}

          <fieldset disabled={!!saved || busy} className="min-w-0 space-y-3">
            {/* 1. Client */}
            <Panel
              title="Client"
              summary={clientSummary}
              open
            >
              <MemberDetailsFields
                memberCode={form.memberCode}
                memberName={form.memberName}
                memberPhone={form.memberPhone}
                phoneError={phoneError}
                selectedMember={selectedMember}
                onFieldChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
                onSelectMember={applyMember}
                onCreateMemberClick={() => setCreateMemberOpen(true)}
              />
            </Panel>

            {/* 2. Membership & Services */}
            <Panel
              icon="plans"
              title="Membership & Services"
              summary={servicesSummary}
              open={servicesOpen}
              onToggle={setServicesOpen}
            >
              {fixedPlans.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DDD6C5] bg-[#F1F0E9]/60 px-3 py-2.5 text-sm text-[#6E654E] sm:col-span-2">
                  <span>No membership plans yet.</span>
                  {admin && (
                    <Link href="/plans" className="btn min-h-8 px-2.5 py-1 text-xs">
                      Add Membership Plan
                    </Link>
                  )}
                </div>
              ) : (
                <>
              <div className="sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="label mb-0" htmlFor="membershipPlanId">
                    Add Membership Plan
                  </label>
                  {selectedFixedPlanLines.length > 0 && (
                    <button
                      type="button"
                      className="text-xs font-medium text-[#51463F] underline underline-offset-2"
                      onClick={() => {
                        setForm((f) => ({
                          ...f,
                          membershipPlanId: '',
                          membershipStartDate: '',
                          lines: f.lines.filter(
                            (l) => !l.catalogueItemId || !fixedPlanByCatId.has(l.catalogueItemId),
                          ),
                        }));
                        setError(undefined);
                      }}
                    >
                      Clear plans
                    </button>
                  )}
                </div>
                <select
                  id="membershipPlanId"
                  className="input mt-1"
                  value=""
                  onChange={(e) => addFixedPlan(e.target.value)}
                >
                  <option value="">Select Membership Plan</option>
                  {fixedPlans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({inr(p.price)})
                    </option>
                  ))}
                </select>
              </div>

              {selectedFixedPlanLines.length > 0 && (
                <div className="space-y-2 sm:col-span-2">
                  <div className="rounded-lg border border-[#DDD6C5] bg-white p-3">
                    <label className="label" htmlFor="membershipStartDate">
                      Membership Start Date *
                    </label>
                    <input
                      id="membershipStartDate"
                      type="date"
                      className="input bg-white"
                      required
                      max={today}
                      disabled={hasExistingSchedule}
                      aria-invalid={!!membershipStartError}
                      value={hasExistingSchedule ? effectiveStartAnchor : form.membershipStartDate}
                      onChange={(e) => {
                        const membershipStartDate = e.target.value;
                        setForm((f) => ({ ...f, membershipStartDate }));
                        setError(undefined);
                      }}
                    />
                    {membershipStartError && (
                      <p className="mt-1 text-xs text-red-700" role="alert">
                        {membershipStartError}
                      </p>
                    )}
                    {hasExistingSchedule && (
                      <p className="mt-1.5 text-xs text-[#51463F]" role="note">
                        Existing active/upcoming membership runs through{' '}
                        <strong className="text-[#302B27]">{receiptDay(effectiveStartAnchor)}</strong>.
                        To prevent overlap, this plan is scheduled sequentially starting{' '}
                        <strong className="text-[#302B27]">{receiptDay(effectiveStartAnchor)}</strong>.
                      </p>
                    )}
                    {!hasExistingSchedule && originalQueuedFutureStart && (
                      <p className="mt-1.5 text-xs text-[#51463F]" role="note">
                        Original receipt was queued for{' '}
                        <strong className="text-[#302B27]">{receiptDay(originalQueuedFutureStart)}</strong>.
                        Any remaining active/upcoming plan takes precedence when saved.
                      </p>
                    )}
                    {isBackdatedStart && (
                      <p className="mt-1.5 text-xs text-[#6E654E]" role="note">
                        {scheduledFixedRows[0]?.status === 'EXPIRED'
                          ? 'Backdated period has already ended and will be recorded as EXPIRED. Receipt date remains today (IST).'
                          : 'Backdated start date selected. Receipt date remains today (IST).'}
                      </p>
                    )}
                  </div>
                  {selectedFixedPlanLines.map(({ line, plan }) => {
                    const sched = scheduledByKey.get(line.lineKey);
                    const qLine = fresh ? quotedLine(line.lineKey) : undefined;
                    return (
                      <div
                        key={line.lineKey}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#DDD6C5] bg-[#F1F0E9]/70 px-3 py-2.5"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-sm font-medium text-[#302B27]">
                            {plan.name}
                            {line.quantity > 1 ? ` × ${line.quantity}` : ''}
                          </p>
                          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6E654E]">
                            <span className="inline-flex items-center gap-1">
                              <Icon name="lock" className="size-3" />
                              {inr(plan.price)}
                            </span>
                            {sched && (
                              <span>
                                {receiptDay(sched.start)} → {receiptDay(sched.end)} ·{' '}
                                <span
                                  className={
                                    sched.status === 'ACTIVE'
                                      ? 'font-semibold text-emerald-800'
                                      : 'font-semibold text-[#51463F]'
                                  }
                                >
                                  {sched.status}
                                </span>
                              </span>
                            )}
                          </p>
                        </div>
                        <div className="ml-auto flex shrink-0 items-center gap-2">
                          <span className="min-w-16 text-right text-sm font-semibold tabular-nums text-[#302B27]">
                            {qLine ? inr(qLine.amount) : '…'}
                          </span>
                          <button
                            type="button"
                            className="btn min-h-9 px-2 py-1 text-xs text-red-700"
                            aria-label={`Remove ${plan.name}`}
                            onClick={() => removeFixedPlanLine(line.lineKey)}
                          >
                            <Icon name="remove" className="size-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {serviceCount > 1 && derivedValidity && (
                    <p className="text-xs text-[#6E654E]">
                      Scheduled consecutively through <strong className="text-[#302B27]">{receiptDay(derivedValidity.end)}</strong>.
                    </p>
                  )}
                </div>
              )}
                </>
              )}

              {/* Independent Personal Training Service (never requires a member or membership plan) */}
              <div className="space-y-2.5 border-t border-[#EEE9DC] pt-3 sm:col-span-2">
                <div
                  className={`rounded-lg border px-3 py-2.5 ${
                    ptLine ? 'border-[#C9BD96] bg-[#E2DCC7]/35' : 'border-[#DDD6C5] bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      className={`flex items-center gap-2 text-sm font-medium ${
                        ptAvailable || ptLine
                          ? 'cursor-pointer text-[#302B27]'
                          : 'cursor-not-allowed text-[#6E654E]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={!!ptLine}
                        disabled={!ptAvailable && !ptLine}
                        onChange={togglePersonalTraining}
                      />
                      <span>Add Personal Training</span>
                    </label>
                    {ptLine && (
                      <span className="text-sm font-semibold tabular-nums text-[#302B27]">
                        {fresh ? inr(quotedLine(PT_LINE_KEY)?.amount ?? '0') : '…'}
                      </span>
                    )}
                  </div>

                  {!ptAvailable && !ptLine && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6E654E]">
                      <span>No PT staff configured.</span>
                      {admin && (
                        <Link
                          href="/admin/staff"
                          className="font-medium text-[#51463F] underline underline-offset-2"
                        >
                          Manage Staff PT
                        </Link>
                      )}
                    </div>
                  )}

                  {ptLine && (
                    <div className="mt-2.5 space-y-2.5">
                      {ptStaffWarning && (
                        <p className="alert text-xs" role="alert">
                          {ptStaffWarning}
                        </p>
                      )}
                      {ptRateChangedNotice && (
                        <p className="notice text-xs" role="status">
                          {ptRateChangedNotice}
                        </p>
                      )}
                      {ptAvailable ? (
                        <>
                          <div>
                            <label className="label" htmlFor="pt-staff">
                              PT Staff *
                            </label>
                            {isLockedToSelf && !selectedPtStaff ? (
                              <div
                                id="pt-staff"
                                className="locked flex items-center gap-1.5 text-sm text-[#51463F]"
                                aria-disabled="true"
                              >
                                <Icon name="lock" className="size-3.5 shrink-0 text-[#887E63]" />
                                <span>
                                  {originalPtReissueBlock
                                    ? originalPtLine?.ptStaffId === null
                                      ? 'Legacy PT receipt — Admin reissue required'
                                      : 'Assigned to another PT Staff — Admin reissue required'
                                    : 'Turn Personal Training off and back on to use your profile'}
                                </span>
                              </div>
                            ) : (
                              <>
                                <select
                                  id="pt-staff"
                                  className="input bg-white disabled:cursor-not-allowed disabled:bg-[#F1F0E9]/80 disabled:text-[#302B27]"
                                  value={isLockedToSelf ? selfPtStaff!.id : (selectedPtStaff?.id ?? '')}
                                  disabled={isLockedToSelf}
                                  aria-readonly={isLockedToSelf || undefined}
                                  onChange={(e) => {
                                    if (isLockedToSelf) return;
                                    const ptStaffId = e.target.value;
                                    setLines((ls) =>
                                      ls.map((l) =>
                                        l.itemType === 'PERSONAL_TRAINING'
                                          ? { ...l, quantity: 1, ptStaffId }
                                          : l,
                                      ),
                                    );
                                    setError(undefined);
                                  }}
                                >
                                  {!isLockedToSelf && <option value="">Select PT Staff</option>}
                                  {visiblePtStaff.map((s) => (
                                    <option key={s.id} value={s.id}>
                                      {s.fullName} – {ptMoney(s.ptRatePerSession)}/session
                                    </option>
                                  ))}
                                </select>
                                {isLockedToSelf && (
                                  <p className="mt-1 flex items-center gap-1 text-xs text-[#6E654E]">
                                    <Icon name="lock" className="size-3 shrink-0 text-[#887E63]" />
                                    <span>Locked to your logged-in PT Staff account.</span>
                                  </p>
                                )}
                              </>
                            )}
                          </div>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                              <label className="label" htmlFor="pt-sessions">
                                Number of Sessions
                              </label>
                              <SectionCount
                                id="pt-sessions"
                                textValue={ptLine.ptSectionsText ?? String(ptLine.ptSections ?? 1)}
                                numericValue={ptLine.ptSections ?? 1}
                                error={ptSessionError}
                                onTextChange={(ptSectionsText) => {
                                  const parsed = validateIntegerInput(ptSectionsText, {
                                    label: 'Number of sessions',
                                    min: 1,
                                    max: 100,
                                  });
                                  setLines((ls) =>
                                    ls.map((l) =>
                                      l.itemType === 'PERSONAL_TRAINING'
                                        ? {
                                            ...l,
                                            quantity: 1,
                                            ptSectionsText,
                                            ...(parsed.value !== undefined
                                              ? { ptSections: parsed.value }
                                              : {}),
                                          }
                                        : l,
                                    ),
                                  );
                                  setError(undefined);
                                }}
                                onStep={(ptSections) => {
                                  setLines((ls) =>
                                    ls.map((l) =>
                                      l.itemType === 'PERSONAL_TRAINING'
                                        ? {
                                            ...l,
                                            quantity: 1,
                                            ptSections,
                                            ptSectionsText: String(ptSections),
                                          }
                                        : l,
                                    ),
                                  );
                                  setError(undefined);
                                }}
                              />
                            </div>
                            <div>
                              <label className="label" htmlFor="pt-months">
                                Duration
                              </label>
                              <select
                                id="pt-months"
                                className="input"
                                value={ptLine.ptDurationMonths ?? 1}
                                onChange={(e) => {
                                  const ptDurationMonths = Number(e.target.value);
                                  setLines((ls) =>
                                    ls.map((l) =>
                                      l.itemType === 'PERSONAL_TRAINING'
                                        ? { ...l, quantity: 1, ptDurationMonths }
                                        : l,
                                    ),
                                  );
                                  setError(undefined);
                                }}
                              >
                                {PT_MONTH_OPTIONS.map((m) => (
                                  <option key={m} value={m}>
                                    {m} {m === 1 ? 'Month' : 'Months'}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="label" htmlFor="pt-start-date">
                                PT Start Date *
                              </label>
                              <input
                                id="pt-start-date"
                                type="date"
                                className="input bg-white"
                                required
                                max={today}
                                aria-invalid={!!ptDateError}
                                value={ptLine.ptStartDate ?? ''}
                                onChange={(e) => {
                                  const ptStartDate = e.target.value;
                                  setLines((ls) =>
                                    ls.map((l) =>
                                      l.itemType === 'PERSONAL_TRAINING'
                                        ? { ...l, quantity: 1, ptStartDate }
                                        : l,
                                    ),
                                  );
                                  setError(undefined);
                                }}
                              />
                              {ptDateError && (
                                <p className="mt-1 text-xs text-red-700" role="alert">
                                  {ptDateError}
                                </p>
                              )}
                            </div>
                            <div>
                              <span className="label">PT Valid Until</span>
                              <output
                                htmlFor="pt-start-date pt-months"
                                className="locked flex items-center gap-1 font-medium tabular-nums"
                              >
                                <Icon name="lock" className="size-3 shrink-0 text-[#887E63]" />
                                <span>{ptComputedValidUntil ? receiptDay(ptComputedValidUntil) : '-'}</span>
                              </output>
                            </div>
                            <div>
                              <span className="label">Price per Session</span>
                              <div className="locked flex items-center gap-1 font-medium tabular-nums">
                                <Icon name="lock" className="size-3 shrink-0 text-[#887E63]" />
                                <span>{selectedPtStaff ? ptMoney(ptRate) : '-'}</span>
                              </div>
                            </div>
                            <div>
                              <span className="label">Total</span>
                              <output className="locked block font-semibold text-[#302B27] tabular-nums">
                                {selectedPtStaff
                                  ? fresh && quotedLine(PT_LINE_KEY)?.amount
                                    ? ptMoney(quotedLine(PT_LINE_KEY)!.amount)
                                    : ptMoney(String(Number(ptRate) * (ptLine.ptSections ?? 1)))
                                  : '-'}
                              </output>
                            </div>
                          </div>
                          {selectedPtStaff ? (
                            <p className="rounded-md bg-white/80 px-2.5 py-1.5 text-xs text-[#51463F] tabular-nums">
                              {ptLine.ptSections ?? 1}{' '}
                              {(ptLine.ptSections ?? 1) === 1 ? 'session' : 'sessions'} &times;{' '}
                              {ptMoney(ptRate)} ={' '}
                              <strong className="text-[#302B27]">
                                {fresh && quotedLine(PT_LINE_KEY)?.amount
                                  ? ptMoney(quotedLine(PT_LINE_KEY)!.amount)
                                  : ptMoney(String(Number(ptRate) * (ptLine.ptSections ?? 1)))}
                              </strong>
                            </p>
                          ) : (
                            !ptStaffWarning && (
                              <p className="text-xs text-[#6E654E]">
                                Select a PT staff member to load their current rate.
                              </p>
                            )
                          )}
                        </>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6E654E]">
                          <span>No active PT staff available.</span>
                          {admin && (
                            <Link
                              href="/admin/staff"
                              className="font-medium text-[#51463F] underline underline-offset-2"
                            >
                              Manage Staff PT
                            </Link>
                          )}
                        </div>
                      )}
                      {ptSessionError && ptAvailable && (
                        <p className="text-xs text-red-700" role="alert">
                          {ptSessionError}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {derivedValidity && (
                <div className="locked space-y-1 text-xs sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-[#6E654E]">
                      {hasExistingSchedule ? 'Actual Scheduled Start' : 'Membership Start Date'}
                    </span>
                    <span className="font-semibold text-[#302B27] tabular-nums">
                      {receiptDay(derivedValidity.start)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-[#6E654E]">Calculated Validity</span>
                    <span className="font-semibold text-[#302B27] tabular-nums">
                      {receiptDay(derivedValidity.start)} – {receiptDay(derivedValidity.end)}
                    </span>
                  </div>
                </div>
              )}
            </Panel>

            {/* 3. Products & Custom Items */}
            <Panel
              icon="products"
              title="Products & Items"
              summary={productsSummary}
              open={productsOpen}
              onToggle={setProductsOpen}
            >
              <div className="space-y-3 sm:col-span-2">
                {standaloneProducts.length > 0 ? (
                  <div>
                    <label className="label" htmlFor="selectProduct">Select Product</label>
                    <select
                      id="selectProduct"
                      className="input"
                      value=""
                      onChange={(e) => addProduct(e.target.value)}
                    >
                      <option value="">Select Product</option>
                      {standaloneProducts.map((i) => (
                        <option key={i.id} value={i.id}>
                          {displayCatalogueName(i.name)} ({inr(i.price)})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DDD6C5] bg-[#F1F0E9]/60 px-3 py-2 text-xs text-[#6E654E]">
                    <span>No products yet.</span>
                    {admin && (
                      <Link href="/products" className="font-medium text-[#51463F] underline underline-offset-2">
                        Add Product
                      </Link>
                    )}
                  </div>
                )}

                <div className="space-y-2 rounded-lg border border-[#DDD6C5] bg-[#F1F0E9]/45 p-3">
                  <p className="text-xs font-semibold text-[#51463F]">Custom Item</p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_auto] sm:items-end">
                    <div>
                      <label className="label" htmlFor="customItemName">Item Description</label>
                      <input
                        id="customItemName"
                        className="input bg-white"
                        maxLength={120}
                        value={customDraftName}
                        onChange={(e) => {
                          setCustomDraftName(e.target.value);
                          if (customDraftError) setCustomDraftError(undefined);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addCustomItem();
                          }
                        }}
                      />
                    </div>
                    <div>
                      <label className="label" htmlFor="customItemAmount">Amount (₹)</label>
                      <NumericInput
                        id="customItemAmount"
                        mode="decimal"
                        className="input bg-white"
                        value={customDraftAmount}
                        onValueChange={(val) => {
                          setCustomDraftAmount(val);
                          if (customDraftError) setCustomDraftError(undefined);
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      className="btn min-h-10 border-[#B6A369] bg-[#E2DCC7]/70 px-3 text-xs font-semibold text-[#302B27] hover:bg-[#E2DCC7]"
                      onClick={addCustomItem}
                    >
                      <Icon name="plus" className="size-3.5" />
                      Add Item
                    </button>
                  </div>
                  {customDraftError && (
                    <p className="text-xs text-red-700" role="alert">
                      {customDraftError}
                    </p>
                  )}
                </div>

                {shownProductLines.length > 0 && (
                  <ul className="divide-y divide-[#EEE9DC] rounded-lg border border-[#DDD6C5]">
                    {shownProductLines.map((line) => {
                      const isCustom = !line.catalogueItemId;
                      const item = line.catalogueItemId ? byId.get(line.catalogueItemId) : undefined;
                      const name = isCustom ? (line.customName ?? 'Custom Item') : (item?.name ?? 'Product');
                      const amount = fresh ? quotedLine(line.lineKey)?.amount : undefined;
                      const unitPrice = quotedLine(line.lineKey)?.unitPrice ?? item?.price;
                      const cErr = isCustom ? customErrorsByKey.get(line.lineKey) : undefined;
                      return (
                        <li key={line.lineKey} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
                          {isCustom ? (
                            <div className="grid min-w-0 basis-full gap-2 sm:flex-1 sm:basis-0 sm:grid-cols-[minmax(0,1fr)_7.5rem]">
                              <div>
                                <label className="sr-only" htmlFor={`cname-${line.lineKey}`}>
                                  Item description
                                </label>
                                <input
                                  id={`cname-${line.lineKey}`}
                                  className="input min-h-9 py-1 text-sm"
                                  maxLength={120}
                                  aria-invalid={!!cErr?.name}
                                  value={line.customName ?? ''}
                                  onChange={(e) => {
                                    const customName = e.target.value;
                                    setLines((ls) =>
                                      ls.map((l) =>
                                        l.lineKey === line.lineKey ? { ...l, customName } : l,
                                      ),
                                    );
                                    setError(undefined);
                                  }}
                                />
                                {cErr?.name && (
                                  <p className="mt-0.5 text-xs text-red-700" role="alert">
                                    {cErr.name}
                                  </p>
                                )}
                              </div>
                              <div>
                                <label className="sr-only" htmlFor={`camt-${line.lineKey}`}>
                                  Item amount
                                </label>
                                <NumericInput
                                  id={`camt-${line.lineKey}`}
                                  mode="decimal"
                                  className="input min-h-9 py-1 text-sm"
                                  error={cErr?.amount}
                                  value={line.customAmountText ?? ''}
                                  onValueChange={(customAmountText) => {
                                    setLines((ls) =>
                                      ls.map((l) =>
                                        l.lineKey === line.lineKey ? { ...l, customAmountText } : l,
                                      ),
                                    );
                                    setError(undefined);
                                  }}
                                />
                                {cErr?.amount && (
                                  <p className="mt-0.5 text-xs text-red-700" role="alert">
                                    {cErr.amount}
                                  </p>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                              <p className="text-sm font-medium break-words text-[#302B27]">
                                {item ? displayCatalogueName(item.name) : <span className="text-red-700">Unavailable</span>}
                              </p>
                              {unitPrice && (
                                <p className="flex items-center gap-1 text-xs text-[#6E654E]">
                                  <Icon name="lock" className="size-3" />
                                  {inr(unitPrice)}
                                </p>
                              )}
                            </div>
                          )}
                          <Quantity
                            textValue={line.quantityText ?? String(line.quantity)}
                            numericValue={line.quantity}
                            name={name}
                            error={quantityErrorsByKey.get(line.lineKey)}
                            onTextChange={(quantityText) => {
                              const parsed = validateIntegerInput(quantityText, {
                                label: 'Quantity',
                                min: 1,
                                max: 1000,
                              });
                              setLines((ls) =>
                                ls.map((l) =>
                                  l.lineKey === line.lineKey
                                    ? {
                                        ...l,
                                        quantityText,
                                        ...(parsed.value !== undefined
                                          ? { quantity: parsed.value }
                                          : {}),
                                      }
                                    : l,
                                ),
                              );
                              setError(undefined);
                            }}
                            onStep={(quantity) => {
                              setLines((ls) =>
                                ls.map((l) =>
                                  l.lineKey === line.lineKey
                                    ? { ...l, quantity, quantityText: String(quantity) }
                                    : l,
                                ),
                              );
                              setError(undefined);
                            }}
                          />
                          <div className="ml-auto flex shrink-0 items-center gap-1">
                            <span className="min-w-14 text-right text-sm font-medium tabular-nums text-[#302B27] sm:min-w-20">
                              {amount ? inr(amount) : '…'}
                            </span>
                            <button
                              type="button"
                              className="grid size-9 place-items-center rounded-md text-[#887E63] hover:bg-red-50 hover:text-red-700"
                              aria-label={`Remove ${name}`}
                              onClick={() =>
                                setLines((ls) => ls.filter((l) => l.lineKey !== line.lineKey))
                              }
                            >
                              <Icon name="remove" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {itemsError && <p className="alert" role="alert">{itemsError}</p>}

                {admin && (
                  <div className="border-t border-[#EEE9DC] pt-3">
                    <button
                      type="button"
                      className="btn text-xs"
                      onClick={() => setManageProducts((v) => !v)}
                    >
                      {manageProducts ? 'Hide products manager' : 'Manage products'}
                    </button>
                    {manageProducts && (
                      <div className="mt-3">
                        <CatalogueManager
                          gstEnabled={gstEnabled}
                          productsOnly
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

            {/* 4. Discount */}
            <Panel
              icon="discount"
              title="Discount"
              summary={discountError ? 'Invalid amount' : current && Number(current.discount) ? `${inr(current.discount)} off` : 'None'}
            >
              <Field label="Amount" id="discount" error={discountError}>
                <NumericInput
                  id="discount"
                  mode="decimal"
                  value={form.discount}
                  error={discountError}
                  onValueChange={(discount) => setForm((f) => ({ ...f, discount }))}
                />
              </Field>
            </Panel>

            {/* 5. Payment */}
            <Panel
              icon="payment"
              title="Payment"
              open={paymentOpen}
              onToggle={setPaymentOpen}
              summary={
                receivedError
                  ? 'Check amount'
                  : cardMissing
                    ? 'Enter card details'
                    : upiMissing
                      ? 'Enter UPI ID'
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
                <legend className="label">Payment Method</legend>
                <div className="grid grid-cols-3 gap-2">
                  {PAYMENT_METHODS.map((m) => (
                    <label
                      key={m.value}
                      className="flex min-h-10 cursor-pointer items-center justify-center rounded-lg border border-[#DDD6C5] bg-white px-2 py-2 text-sm font-medium text-[#51463F] hover:bg-[#F7F5EE] has-checked:border-[#51463F] has-checked:bg-[#51463F] has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-[#B6A369] sm:px-3"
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
                  <Field label="Amount" id="amountReceived" error={receivedError}>
                    <NumericInput
                      id="amountReceived"
                      mode="decimal"
                      value={form.amountReceived}
                      error={receivedError}
                      onValueChange={(amountReceived) =>
                        setForm((f) => ({ ...f, amountReceived }))
                      }
                    />
                  </Field>
                  <Field label="Change" id="change">
                    <output id="change" className="locked flex items-center gap-1 tabular-nums">
                      <Icon name="lock" className="size-3 text-[#887E63]" />
                      {current ? inr(current.changeDue) : '…'}
                    </output>
                  </Field>
                </>
              )}
              {card && (
                <>
                  <Field label="Card Type *" id="cardType">
                    <select
                      id="cardType"
                      className="input"
                      required
                      value={form.cardType}
                      onChange={set('cardType')}
                    >
                      <option value="">Select Card Type</option>
                      {CARD_TYPES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Card Last 4 Digits *" id="cardLastFour" error={cardLastFourError}>
                    <input
                      id="cardLastFour"
                      className="input tabular-nums"
                      inputMode="numeric"
                      maxLength={4}
                      pattern="\d{4}"
                      required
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
                      autoComplete="off"
                      value={form.upiId}
                      onChange={set('upiId')}
                      aria-invalid={!!upiError}
                    />
                  </Field>
                </div>
              )}
              <div className="sm:col-span-2 border-t border-[#EEE9DC] pt-2">
                <label className="flex cursor-pointer items-center gap-2 text-sm text-[#51463F]">
                  <input
                    type="checkbox"
                    checked={form.showPaymentDetails}
                    onChange={(e) => setForm((f) => ({ ...f, showPaymentDetails: e.target.checked }))}
                  />
                  Show payment details
                </label>
              </div>
            </Panel>
          </fieldset>
          {error && !confirm && view === 'edit' && (
            <p className="alert lg:hidden" role="alert">{error}</p>
          )}
        </form>

        <Panel
          icon="receipt"
          title="Receipt Information"
          summary={saved ? saved.receiptNumber : `${settings.receiptPrefix} · Auto`}
          badge={admin ? 'Admin' : 'Auto'}
        >
          <dl className="contents">
            <Locked label="Receipt Number">{saved?.receiptNumber ?? 'Assigned on save'}</Locked>
            <Locked label="Date & Time (IST)">
              {saved ? (
                `${receiptDate(saved.issuedAt)}, ${receiptTime(saved.issuedAt)}`
              ) : (
                <LiveIstDateTime initialIso={draftIssuedAt} />
              )}
            </Locked>
          </dl>
        </Panel>

        <Panel
          icon="business"
          title="Business Details"
          summary={issuer.businessName}
          badge={admin ? 'Admin' : 'Locked'}
          open={businessOpen}
          onToggle={setBusinessOpen}
        >
          {admin ? (
            businessOpen && (
              <div className="sm:col-span-2">
                <BusinessDetailsForm
                  settings={settings}
                  onSaved={() => {
                    onSettingsChanged();
                    quote.reload();
                  }}
                />
              </div>
            )
          ) : (
            <dl className="contents">
              <Locked label="Business Name">{issuer.businessName}</Locked>
              <Locked label="Phone">{issuer.phone ?? '-'}</Locked>
              <Locked label="Address" wide>{issuer.address}</Locked>
              {(issuer.city || issuer.state || issuer.pinCode) && (
                <Locked label="Location" wide>
                  {[[issuer.city, issuer.state].filter(Boolean).join(', '), issuer.pinCode].filter(Boolean).join(' - ')}
                </Locked>
              )}
              {issuer.email && <Locked label="Email">{issuer.email}</Locked>}
              <Locked label="Footer" wide>{issuer.receiptFooter ?? '-'}</Locked>
              <Locked label="GST" wide>
                {gstEnabled ? `GSTIN ${issuer.gstin}` : 'Off'}
              </Locked>
            </dl>
          )}
        </Panel>

        <Panel
          icon="design"
          title="Receipt Design"
          summary={`${(saved ?? draft).paperWidthMm ?? 100} mm thermal`}
          badge={admin ? 'Admin' : 'Fixed'}
          open={designOpen}
          onToggle={setDesignOpen}
        >
          {admin ? (
            designOpen && (
              <div className="space-y-6 sm:col-span-2">
                <PaperSettingsForm
                  settings={settings}
                  onSaved={() => {
                    onSettingsChanged();
                    quote.reload();
                  }}
                />
                <div className="border-t border-[#EEE9DC] pt-4">
                  <ReceiptDesignForm
                    settings={settings}
                    onSaved={() => {
                      onSettingsChanged();
                      quote.reload();
                    }}
                  />
                </div>
              </div>
            )
          ) : (
            <dl className="contents">
              <Locked label="Template">BAR N BOX</Locked>
              <Locked label="Paper">{settings.paperWidthMm ?? 100} mm thermal</Locked>
              <Locked label="Font">{fontLabel}</Locked>
              <Locked label="Colours">
                <span className="mr-1.5 inline-block size-3 rounded-sm border border-[#DDD6C5] bg-[#d8ccb4] align-middle" />
                Beige paper, dark ink
              </Locked>
            </dl>
          )}
        </Panel>

        {admin && <RecentReceipts refresh={saved?.id} />}
      </div>

      {/* Desktop side-by-side Receipt Preview & Actions */}
      <aside
        ref={asideRef}
        className="hidden min-w-0 flex-col gap-3 lg:sticky lg:flex lg:max-h-[calc(100dvh-var(--aside-top,7rem)-1rem)] lg:overflow-y-auto lg:overscroll-contain lg:pr-0.5"
      >
        {previewPanel}
      </aside>

      {/* Mobile full-screen Receipt Preview modal */}
      {view === 'preview' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Receipt Preview"
          className="fixed inset-0 z-40 flex flex-col overscroll-contain bg-[#F1F0E9] lg:hidden print:static print:block"
        >
          <div className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b border-[#DDD6C5] bg-[#E2DCC7] pt-[max(0.5rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-2 pl-[max(0.75rem,env(safe-area-inset-left))] print:hidden">
            <button
              type="button"
              className="btn min-h-9 border-[#C9BD96] bg-white px-2.5 py-1 text-xs font-medium text-[#302B27]"
              onClick={() => show('edit')}
            >
              &larr; Back to Edit
            </button>
            <span className="truncate text-sm font-semibold text-[#302B27]">
              {saved ? saved.receiptNumber : 'Receipt Preview'}
            </span>
            <button
              type="button"
              className="grid size-10 shrink-0 place-items-center rounded-lg text-[#51463F] hover:bg-white/60"
              aria-label="Close preview"
              onClick={() => show('edit')}
            >
              <Icon name="remove" />
            </button>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain pt-3 pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(2rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))]">
            {previewPanel}
          </div>
        </div>
      )}

      {/* Mobile fixed bottom bar: compact total, Save Receipt, and Preview Receipt */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[#DDD6C5] bg-white/95 pt-2.5 pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.625rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] shadow-[0_-4px_12px_rgb(0_0_0/0.06)] backdrop-blur lg:hidden print:hidden">
        <div className="mx-auto flex max-w-lg items-center gap-2">
          <div className="min-w-0 flex-1 leading-tight">
            <span className="block text-[10px] font-medium tracking-wide text-[#6E654E] uppercase">
              {saved ? 'Saved' : 'Total'}
            </span>
            <span className="block truncate text-sm font-bold tabular-nums text-[#302B27]">
              {saved ? inr(saved.total) : current ? inr(current.total) : '₹0.00'}
            </span>
          </div>
          <button
            type="button"
            className="btn min-h-11 shrink-0 px-3 py-2 text-xs font-semibold text-[#302B27]"
            onClick={() => show('preview')}
          >
            <Icon name="preview" className="size-4" />
            <span>Preview</span>
          </button>
          <button
            form="receipt-form"
            className="btn-primary min-h-11 shrink-0 px-3.5 py-2 text-xs font-semibold"
            disabled={!canSubmitSave}
          >
            <Icon
              name={busy && !confirm ? 'spinner' : 'save'}
              className={busy && !confirm ? 'size-4 animate-spin' : 'size-4'}
            />
            <span>{saved ? 'Saved' : busy && !confirm ? 'Checking…' : 'Save'}</span>
          </button>
        </div>
      </div>

      {/* Save confirmation modal */}
      <dialog ref={dialog} className="modal" onClose={() => setConfirm(null)} onCancel={(e) => busy && e.preventDefault()}>
        {q && (
          <div className="space-y-3 text-sm">
            <h2 className="text-lg font-semibold text-[#302B27]">
              {original ? 'Save corrected receipt?' : 'Save Receipt?'}
            </h2>
            {confirm.note && <p className="notice">{confirm.note}</p>}
            <dl className="space-y-0.5">
              <Pair
                k="Client"
                v={
                  isPtOnly && !form.memberId
                    ? 'Walk-in Customer'
                    : [form.memberName.trim(), form.memberCode.trim()].filter(Boolean).join(' · ') ||
                      '-'
                }
              />
              {derivedMembershipType && <Pair k="Membership & Services" v={derivedMembershipType} />}
              <Pair
                k="Receipt Date"
                v={
                  original
                    ? `${receiptDay(confirm.receiptDateYmd)} (IST · reissue)`
                    : `${receiptDay(confirm.receiptDateYmd)} (IST)`
                }
              />
              {!isPtOnly && (confirm.resolvedSchedule ?? derivedValidity) && (
                <>
                  <Pair
                    k={
                      hasExistingSchedule || confirm.resolvedSchedule
                        ? 'Scheduled Start Date'
                        : 'Membership Start Date'
                    }
                    v={receiptDay((confirm.resolvedSchedule ?? derivedValidity)!.start)}
                  />
                  <Pair
                    k="Valid Thru"
                    v={receiptDay((confirm.resolvedSchedule ?? derivedValidity)!.end)}
                  />
                </>
              )}
            </dl>
            <dl className="space-y-0.5 border-t border-[#DDD6C5] pt-2">
              {q.lines.map((l, idx) => {
                const isVar =
                  l.itemType === 'PERSONAL_TRAINING' ||
                  (l.catalogueItemId
                    ? byId.get(l.catalogueItemId)?.membershipPlan?.pricingType === 'VARIABLE'
                    : false) ||
                  isPersonalTraining(l.name);
                const ptDetail = ptBreakdownLabel(
                  l.ptSections,
                  l.ptDurationMonths,
                  l.ptRatePerSection,
                  l.ptStaffName,
                  l.ptStartDate,
                  l.ptEndDate,
                );
                return (
                  <Pair
                    key={`${l.itemType ?? l.catalogueItemId ?? 'custom'}-${idx}`}
                    k={ptDetail ? `${l.name} (${ptDetail})` : isVar ? l.name : `${l.name} × ${l.quantity}`}
                    v={inr(l.amount)}
                  />
                );
              })}
            </dl>
            <dl className="space-y-0.5 border-t border-[#DDD6C5] pt-2">
              <Pair k="Subtotal" v={inr(q.subtotal)} />
              <Pair k="Discount" v={`- ${inr(q.discount)}`} />
              <Pair k="Total" v={inr(q.total)} strong />
              <Pair k="Payment" v={methodLabel} />
              {cash && (
                <>
                  <Pair k="Amount" v={inr(q.amountReceived)} />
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
              {!form.showPaymentDetails && <Pair k="Receipt" v="Payment details hidden" />}
            </dl>
            <p className="notice">
              {original
                ? `This replaces ${original.receiptNumber} and saves a new receipt.`
                : 'This assigns an official receipt number and saves the receipt.'}
            </p>
            {short && <p className="alert">Amount is less than total.</p>}
            {error && <p className="alert" role="alert">{error}</p>}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="btn w-full sm:w-auto" disabled={busy} onClick={() => setConfirm(null)}>
                Cancel
              </button>
              <button type="button" className="btn-primary w-full sm:w-auto" disabled={busy || short} onClick={save} autoFocus>
                {busy && <Icon name="spinner" className="size-4 animate-spin" />}
                {busy ? 'Saving…' : 'Confirm and Save'}
              </button>
            </div>
          </div>
        )}
      </dialog>

      <BillingMemberModal
        open={createMemberOpen}
        onCreated={(created) => {
          setCreateMemberOpen(false);
          applyMember(created);
        }}
        onClose={() => setCreateMemberOpen(false)}
      />
    </div>
  );
}

function Panel({
  icon,
  title,
  summary,
  badge,
  open,
  onToggle,
  children,
}: {
  icon?: IconName;
  title: string;
  summary: string;
  badge?: string;
  open?: boolean;
  onToggle?: (open: boolean) => void;
  children: React.ReactNode;
}) {
  const [internalOpen, setInternalOpen] = useState(!!open);
  const controlled = onToggle !== undefined;
  const isOpen = controlled ? !!open : internalOpen;

  return (
    <details
      className="panel group"
      open={isOpen}
      onToggle={(e) => {
        const next = e.currentTarget.open;
        if (controlled) {
          onToggle(next);
        } else {
          setInternalOpen(next);
        }
      }}
    >
      <summary>
        {icon && (
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#E2DCC7]/75 text-[#51463F] transition-colors group-open:bg-[#51463F] group-open:text-white">
            <Icon name={icon} />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-[#302B27]">{title}</span>
          <span className="block truncate text-sm text-[#6E654E]">{summary}</span>
        </span>
        {badge && (
          <span className="chip shrink-0 bg-[#E2DCC7]/75 text-[#51463F]">
            <Icon name="lock" className="size-3" />
            {badge}
          </span>
        )}
        <Icon name="chevron" className="size-5 shrink-0 text-[#887E63] transition-transform group-open:rotate-180" />
      </summary>
      <div className="panel-body">{children}</div>
    </details>
  );
}

function RecentReceipts({ refresh }: { refresh?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Panel icon="history" title="Recent Receipts" summary="Latest 20" open={open} onToggle={setOpen}>
      {open && <RecentList refresh={refresh} />}
    </Panel>
  );
}

function RecentList({ refresh }: { refresh?: string }) {
  const list = useApi((signal) => api.listReceipts(20, { signal }), `recent:${refresh}`);
  if (list.error) {
    return (
      <div className="alert space-y-2 sm:col-span-2" role="alert">
        <p>{list.error}</p>
        <button type="button" className="btn" onClick={list.reload}>Try again</button>
      </div>
    );
  }
  if (!list.data) return <PanelRowSkeleton rows={4} />;
  const { data, total } = list.data;
  if (!data.length) return <p className="text-sm text-[#6E654E] sm:col-span-2">No receipts yet.</p>;
  return (
    <div className="min-w-0 space-y-2 sm:col-span-2">
      <ul className="divide-y divide-[#EEE9DC] rounded-lg border border-[#DDD6C5]">
        {data.map((r) => (
          <RecentRow key={r.id} r={r} />
        ))}
      </ul>
      {total > data.length && (
        <p className="text-xs text-[#6E654E]">Showing latest {data.length} of {total}.</p>
      )}
    </div>
  );
}

function RecentRow({ r }: { r: ReceiptSummary }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <details className="group/row" onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-2.5 hover:bg-[#F7F5EE] focus-visible:outline-2 focus-visible:outline-[#B6A369] [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-[#302B27]">
              {r.receiptNumber}
            </span>
            <span className="block truncate text-xs text-[#6E654E]">
              {r.memberName && r.memberName !== 'Walk-in' ? r.memberName : '-'} · {receiptDate(r.issuedAt)}, {receiptTime(r.issuedAt)}
            </span>
          </span>
          <span className="text-sm font-semibold tabular-nums text-[#302B27]">{inr(r.total)}</span>
          <Icon name="chevron" className="size-4 text-[#887E63] transition-transform group-open/row:rotate-180" />
        </summary>
        {open && <RecentDetail id={r.id} />}
      </details>
    </li>
  );
}

function RecentDetail({ id }: { id: string }) {
  const { user, isAdmin } = useAuth();
  const receipt = useApi((signal) => api.getReceipt(id, { signal }), `recent-receipt:${id}`);
  if (receipt.error) return <p className="alert mx-3 mb-3" role="alert">{receipt.error}</p>;
  const r = receipt.data;
  if (!r) {
    return (
      <div className="space-y-2 border-t border-[#EEE9DC] bg-[#F1F0E9]/50 px-3 py-3" role="status" aria-label="Loading receipt">
        <div className="flex flex-wrap gap-2">
          <div className="skeleton h-9 w-28 rounded-lg" />
          <div className="skeleton h-9 w-20 rounded-lg" />
          <div className="skeleton h-9 w-24 rounded-lg" />
        </div>
        <div className="skeleton h-4 w-32" />
      </div>
    );
  }
  const canEdit = isAdmin || (!!user && r.createdByAdminId === user.id);
  return (
    <div className="space-y-2 border-t border-[#EEE9DC] bg-[#F1F0E9]/50 px-3 py-3">
      <ReceiptActions r={r} />
      {r.reissuedAs ? (
        <p className="text-sm">Corrected: replaced by {r.reissuedAs.receiptNumber}.</p>
      ) : (
        canEdit && (
          <p className="text-sm">
            <Link className="text-[#51463F] underline" href={`/?reissue=${r.id}`}>
              Edit &amp; Reissue
            </Link>
          </p>
        )
      )}
    </div>
  );
}

function Field({
  label,
  id,
  error,
  children,
}: {
  label: string;
  id: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      {children}
      {error && <p className="mt-1 text-xs text-red-700" role="alert">{error}</p>}
    </div>
  );
}

function Locked({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={`locked ${wide ? 'sm:col-span-2' : ''}`}>
      <dt className="flex items-center gap-1 text-xs font-medium text-[#6E654E]">
        <Icon name="lock" className="size-3" />
        {label}
      </dt>
      <dd className="mt-0.5 break-words whitespace-pre-line">{children}</dd>
    </div>
  );
}

function SectionCount({
  id,
  textValue,
  numericValue,
  error,
  onTextChange,
  onStep,
}: {
  id: string;
  textValue: string;
  numericValue: number;
  error?: string;
  onTextChange: (value: string) => void;
  onStep: (n: number) => void;
}) {
  const step = 'grid size-10 shrink-0 place-items-center text-[#51463F] hover:bg-[#F7F5EE] disabled:opacity-40';
  const cur = /^\d+$/.test(textValue.trim()) ? Number(textValue.trim()) : numericValue;
  return (
    <div className="inline-flex w-full items-center overflow-hidden rounded-lg border border-[#DDD6C5] bg-white focus-within:border-[#B6A369] focus-within:ring-2 focus-within:ring-[#E2DCC7]">
      <button
        type="button"
        className={step}
        aria-label="Decrease number of sessions"
        disabled={cur <= 1}
        onClick={() => onStep(Math.max(1, Math.min(100, cur - 1)))}
      >
        <Icon name="minus" />
      </button>
      <NumericInput
        id={id}
        mode="integer"
        min={1}
        max={100}
        required
        error={error}
        className="min-w-0 flex-1 border-x border-[#DDD6C5] bg-white px-2 py-2 text-center text-sm text-[#302B27] tabular-nums outline-none"
        value={textValue}
        onValueChange={onTextChange}
      />
      <button
        type="button"
        className={step}
        aria-label="Increase number of sessions"
        disabled={cur >= 100}
        onClick={() => onStep(Math.max(1, Math.min(100, cur + 1)))}
      >
        <Icon name="plus" />
      </button>
    </div>
  );
}

function Quantity({
  textValue,
  numericValue,
  name,
  error,
  onTextChange,
  onStep,
}: {
  textValue: string;
  numericValue: number;
  name: string;
  error?: string;
  onTextChange: (value: string) => void;
  onStep: (n: number) => void;
}) {
  const cur = /^\d+$/.test(textValue.trim()) ? Number(textValue.trim()) : numericValue;
  const step = 'grid size-10 shrink-0 place-items-center text-[#51463F] hover:bg-[#F7F5EE] disabled:opacity-40 lg:size-9';
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="inline-flex items-center overflow-hidden rounded-lg border border-[#DDD6C5] bg-white focus-within:border-[#B6A369] focus-within:ring-2 focus-within:ring-[#E2DCC7]">
        <button
          type="button"
          className={step}
          aria-label={`One less ${name}`}
          disabled={cur <= 1}
          onClick={() => onStep(Math.max(1, Math.min(1000, cur - 1)))}
        >
          <Icon name="minus" />
        </button>
        <NumericInput
          mode="integer"
          min={1}
          max={1000}
          required
          error={error}
          className="w-14 border-x border-[#DDD6C5] bg-white px-1 py-1.5 text-center text-sm text-[#302B27] tabular-nums outline-none lg:w-12"
          aria-label={`Quantity of ${name}`}
          value={textValue}
          onValueChange={onTextChange}
        />
        <button
          type="button"
          className={step}
          aria-label={`One more ${name}`}
          disabled={cur >= 1000}
          onClick={() => onStep(Math.max(1, Math.min(1000, cur + 1)))}
        >
          <Icon name="plus" />
        </button>
      </div>
      {error && (
        <p className="text-right text-[11px] text-red-700" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function Pair({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? 'text-base font-semibold text-[#302B27]' : ''}`}>
      <dt className="min-w-0 break-words">{k}</dt>
      <dd className="text-right tabular-nums">{v}</dd>
    </div>
  );
}

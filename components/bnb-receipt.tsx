'use client';

import { useEffect, useState } from 'react';
import { API_URL, api } from '@/lib/api/client';
import type { Receipt } from '@/lib/api/types';
import { itemLabel, itemMoney, ptDetailLines, receiptDate, receiptDay, receiptMoney as money, receiptTime } from '@/lib/format';
import { Logo } from '@/lib/logo';
import {
  RECEIPT_DESIGN_SPEC,
  normalizeBrandLabel,
  normalizeGstRateDisplay,
  resolveLogoSizePercent,
  resolvePaperWidthMm,
} from '@/lib/receipt-design-spec';
import { useApi } from '@/lib/use-api';

const PAYMENT = { CASH: 'CASH', UPI: 'UPI', CARD: 'CARD', BANK_TRANSFER: 'BANK TRANSFER' } as const;
const CARD_LABELS = {
  VISA: 'VISA',
  MASTERCARD: 'MASTERCARD',
  RUPAY: 'RUPAY',
  AMEX: 'AMERICAN EXPRESS',
  OTHER: 'OTHER',
} as const;

/** The receipt fonts, served by the API (the same files the PDF embeds). */
function fontCss(enableMixcase: boolean) {
  const face = (family: string, key: string, range = '') =>
    `@font-face{font-family:'${family}';src:url('${API_URL}/fonts/${key}');font-weight:400;font-style:normal;font-display:swap;${range && `unicode-range:${range}`}}`;
  return [
    enableMixcase && face('BNB Mixcase', 'mixcase'),
    face('BNB Noto Sans', 'noto-sans'),
    // With the joiners (ZWNJ, ZWJ), which must come from the same font as the letters they join.
    face('BNB Noto Sans Tamil', 'noto-sans-tamil', 'U+0B80-0BFF,U+200C-200D'),
    face('BNB Noto Sans Malayalam', 'noto-sans-malayalam', 'U+0D00-0D7F,U+200C-200D'),
  ]
    .filter(Boolean)
    .join('');
}

/** Font installation and webfont-licence status from the backend (undefined while loading). */
export function useReceiptFontInfo() {
  return useApi((signal) => api.fonts({ signal }), 'fonts').data;
}

/** Whether the licensed Mixcase file is installed on the server (undefined while loading). */
export function useMixcase() {
  return useReceiptFontInfo()?.mixcaseInstalled;
}

/** Isolated ticking clock so live preview updates never re-render the entire Receipt Maker form. */
export function LiveIstDateTime({ initialIso }: { initialIso: string }) {
  const [iso, setIso] = useState(initialIso);
  useEffect(() => {
    const t = setInterval(() => setIso(new Date().toISOString()), 1_000);
    return () => clearInterval(t);
  }, []);
  return <>{`${receiptDate(iso)}, ${receiptTime(iso)}`}</>;
}

function LiveReceiptTimestampRow({ initialIso }: { initialIso: string }) {
  const [iso, setIso] = useState(initialIso);
  useEffect(() => {
    const t = setInterval(() => setIso(new Date().toISOString()), 1_000);
    return () => clearInterval(t);
  }, []);
  return <Row left={`DATE: ${receiptDate(iso)}`} right={`TIME: ${receiptTime(iso)}`} />;
}

export function BnbReceipt({ r, liveClock = false }: { r: Receipt; liveClock?: boolean }) {
  const fontInfo = useReceiptFontInfo();
  const enableMixcase = Boolean(
    fontInfo?.mixcaseInstalled && fontInfo?.mixcaseWebfontEnabled,
  );
  const [fontsReady, setFontsReady] = useState(false);

  useEffect(() => {
    let active = true;
    if (typeof document === 'undefined' || !document.fonts?.ready) {
      return;
    }
    void document.fonts.ready.then(() => {
      if (active) setFontsReady(true);
    });
    return () => {
      active = false;
    };
  }, [enableMixcase]);

  const { issuer } = r;
  const widthMm = resolvePaperWidthMm(r.paperWidthMm);
  const paperSpec = RECEIPT_DESIGN_SPEC.papers[widthMm];
  const hasLogo = issuer.showLogo !== false && Boolean(issuer.logoUrl || issuer.logoSha256);
  const logoScale = resolveLogoSizePercent(issuer.logoSizePercent) / 100;
  const logoStyle: React.CSSProperties = {
    maxWidth: `${Math.min(100, RECEIPT_DESIGN_SPEC.logoMaxWidthRatio * 100 * logoScale)}%`,
    maxHeight: `${(paperSpec.logoMaxHeightMm * logoScale).toFixed(2)}mm`,
    marginBottom: `${RECEIPT_DESIGN_SPEC.logoBottomGapEm}em`,
  };
  const assetStyle: React.CSSProperties = {
    maxWidth: `${RECEIPT_DESIGN_SPEC.logoMaxWidthRatio * 100}%`,
    maxHeight: `${paperSpec.logoMaxHeightMm}mm`,
    marginBottom: `${RECEIPT_DESIGN_SPEC.logoBottomGapEm}em`,
  };
  const trimmedHeading = issuer.receiptHeading?.trim() ?? '';
  const trimmedBusiness = issuer.businessName.trim();
  const headingMatchesBrand =
    !trimmedHeading ||
    normalizeBrandLabel(trimmedHeading) === normalizeBrandLabel(trimmedBusiness);
  const lines = (text: string | null, rel?: number) =>
    (text ?? '')
      .split('\n')
      .filter((l) => l.trim())
      .map((l, i) => (
        <p key={i} className="c" style={rel ? { fontSize: `${rel}em` } : undefined}>
          {l}
        </p>
      ));

  return (
    <>
      {/* Always register bundled SIL OFL Noto receipt fonts immediately so preview never waits on /fonts metadata. */}
      <style href={`bnb-receipt-fonts-${enableMixcase}`} precedence="default">
        {fontCss(enableMixcase)}
      </style>
      <article className="bnb-receipt" data-width={widthMm} data-fonts-ready={fontsReady ? 'true' : 'false'}>
        {hasLogo && (
          <Logo sha256={issuer.logoSha256} src={issuer.logoUrl} className="logo" style={logoStyle} />
        )}
        {issuer.headerImageUrl && (
          <Logo src={issuer.headerImageUrl} className="logo" style={assetStyle} />
        )}
        {!hasLogo ? (
          <>
            <p className="c b" style={{ fontSize: `${RECEIPT_DESIGN_SPEC.titleScale}em` }}>
              — {trimmedHeading || trimmedBusiness} —
            </p>
            {trimmedHeading && !headingMatchesBrand && (
              <p className="c">{trimmedBusiness}</p>
            )}
          </>
        ) : (
          trimmedHeading &&
          !headingMatchesBrand && (
            <p className="c b" style={{ fontSize: `${RECEIPT_DESIGN_SPEC.titleScale}em` }}>
              — {trimmedHeading} —
            </p>
          )
        )}
        {lines(issuer.address)}
        {(issuer.city || issuer.state || issuer.pinCode) && (
          <p className="c">
            {[[issuer.city, issuer.state].filter(Boolean).join(', '), issuer.pinCode].filter(Boolean).join(' - ')}
          </p>
        )}
        {lines(issuer.phone)}
        {issuer.email && <p className="c">{issuer.email}</p>}
        {lines(issuer.headerText ?? null, RECEIPT_DESIGN_SPEC.messageScale)}
        {r.gstApplied && (
          <>
            <p className="c">
              {issuer.gstLegalName} | GSTIN {issuer.gstin}
            </p>
            <p className="c" style={{ fontSize: `${RECEIPT_DESIGN_SPEC.headingScale}em` }}>
              TAX INVOICE
            </p>
          </>
        )}
        {r.status === 'VOID' && (
          <p className="c" style={{ fontSize: `${RECEIPT_DESIGN_SPEC.headingScale}em` }}>
            {`*** VOID *** ${r.voidReason ?? ''}`.trim()}
          </p>
        )}
        <Rule />
        {/* As on the reference receipt, the receipt number is not printed (see receipt-pdf.ts). */}
        {liveClock ? (
          <LiveReceiptTimestampRow initialIso={r.issuedAt} />
        ) : (
          <Row left={`DATE: ${receiptDate(r.issuedAt)}`} right={`TIME: ${receiptTime(r.issuedAt)}`} />
        )}
        <Rule />
        {!r.memberName?.trim() || r.memberName === '-' || r.memberName === 'Walk-in' ? (
          <p>Customer: -</p>
        ) : r.memberName.trim() === 'Walk-in Customer' ? (
          <p>Customer: Walk-in Customer</p>
        ) : (
          <p>MEMBER: {breakable(r.memberName)}</p>
        )}
        {r.memberName?.trim() !== 'Walk-in Customer' && (
          <p>MEMBER ID: {breakable(r.memberCode ?? '-')}</p>
        )}
        <p>MEMBERSHIP: {breakable(r.membershipType ?? '-')}</p>
        <Rule />
        {r.items.map((item) => {
          const ptLines = ptDetailLines(
            item.ptSections,
            item.ptDurationMonths,
            item.ptRatePerSection,
            item.amount,
            item.ptStaffName,
            item.ptStartDate,
            item.ptEndDate,
          );
          return (
            <div key={item.id} className="item keep">
              <Row left={itemLabel(item.name, item.quantity, item.unitPrice)} right={itemMoney(item.amount)} keep="right" />
              {ptLines &&
                ptLines.map((line) => (
                  <p key={line} style={{ fontSize: `${RECEIPT_DESIGN_SPEC.sublineScale}em` }}>
                    {line}
                  </p>
                ))}
              {r.gstApplied && (
                <p style={{ fontSize: `${RECEIPT_DESIGN_SPEC.sublineScale}em` }}>
                  GST {normalizeGstRateDisplay(item.gstRate)}%
                </p>
              )}
            </div>
          );
        })}
        <Rule />
        {/* Like the PDF: the totals and the payment rows each stay on one printed page. */}
        <div className="keep">
          <Row left="Subtotal" right={money(r.subtotal)} />
          <Row left="Discount" right={`-${money(r.discount)}`} />
          {r.gstApplied && (
            <>
              <Row left="Taxable value" right={money(r.taxableAmount)} />
              <Row left="CGST" right={money(r.cgstAmount)} />
              <Row left="SGST" right={money(r.sgstAmount)} />
            </>
          )}
          <Rule solid />
          <Row left="TOTAL" right={money(r.total)} bold />
        </div>
        {r.showPaymentDetails !== false && (
          <div className="gap keep">
            <Row left="PAYMENT" right={PAYMENT[r.paymentMethod]} />
            {r.paymentMethod === 'CASH' ? (
              <>
                <Row left="CASH" right={money(r.amountReceived)} />
                <Row left="CHANGE" right={money(r.changeDue)} />
              </>
            ) : r.paymentMethod === 'CARD' ? (
              <>
                {r.cardType && <Row left="CARD TYPE" right={CARD_LABELS[r.cardType]} />}
                {r.cardLastFour && <Row left="CARD" right={`**** ${r.cardLastFour}`} />}
                {!r.cardType && !r.cardLastFour && <Row left="AMOUNT PAID" right={money(r.amountReceived)} />}
              </>
            ) : r.paymentMethod === 'UPI' ? (
              r.upiId ? (
                <Row left="UPI ID" right={r.upiId} />
              ) : (
                <Row left="AMOUNT PAID" right={money(r.amountReceived)} />
              )
            ) : (
              <Row left="AMOUNT PAID" right={money(r.amountReceived)} />
            )}
          </div>
        )}
        {!(
          r.items.length > 0 &&
          r.items.every((item) =>
            Boolean(item.ptSections && item.ptDurationMonths && item.ptRatePerSection),
          ) &&
          !r.membershipStart &&
          !r.membershipEnd
        ) && (
          <div className="gap keep">
            {r.membershipStart && (
              <p className="c">
                MEMBERSHIP START: {receiptDay(r.membershipStart)}
              </p>
            )}
            <p className="c">
              {issuer.validityLabel?.trim() || RECEIPT_DESIGN_SPEC.defaultValidityLabel}: {r.membershipEnd ? receiptDay(r.membershipEnd) : '-'}
            </p>
          </div>
        )}
        <div className="gap" style={{ display: 'flow-root' }}>
          {r.reissuedFrom && (
            <p className="c" style={{ fontSize: `${RECEIPT_DESIGN_SPEC.sublineScale}em` }}>
              Replaces {r.reissuedFrom.receiptNumber}
            </p>
          )}
          {r.notes && (
            <p style={{ fontSize: `${RECEIPT_DESIGN_SPEC.sublineScale}em` }}>
              Note: {r.notes}
            </p>
          )}
          {lines(issuer.thankYouMessage ?? null, RECEIPT_DESIGN_SPEC.messageScale)}
          {lines(issuer.receiptFooter)}
          {issuer.receiptAssetUrl && (
            <Logo
              src={issuer.receiptAssetUrl}
              className="logo"
              style={{
                ...assetStyle,
                marginTop: `${RECEIPT_DESIGN_SPEC.itemGapEm}em`,
              }}
            />
          )}
        </div>
      </article>
    </>
  );
}

/**
 * Label left, value right. As in the PDF, the short side (the label, or an item's amount)
 * stays whole, up to half the width, and the long side wraps: the two never overlap.
 */
function Row({ left, right, bold, keep = 'left' }: { left: string; right: string; bold?: boolean; keep?: 'left' | 'right' }) {
  return (
    <div className={`row${bold ? ' b' : ''}`}>
      <span className={keep === 'left' ? 'whole' : undefined}>{breakable(left)}</span>
      <span className={keep === 'right' ? 'whole' : undefined}>{breakable(right)}</span>
    </div>
  );
}

/** A long word (a member ID) may wrap after - / or _, where the PDF wraps it (receipt-pdf.ts BREAK_AFTER). */
const breakable = (text: string) =>
  text.split(/(?<=[-/_])/).flatMap((part, i) => (i ? [<wbr key={i} />, part] : [part]));

/** A divider: dashed, or the solid line over TOTAL. Stroked like the PDF's (globals.css). */
const Rule = ({ solid }: { solid?: boolean }) => (
  <svg className={solid ? 'solid' : 'rule'} role="separator">
    <line x1="0" y1="50%" x2="100%" y2="50%" />
  </svg>
);

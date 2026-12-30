/**
 * Pure Receipt Design draft helpers.
 * Zero runtime imports so they are directly testable under `node --test`.
 */

export interface ReceiptDesignDraft {
  receiptHeading: string;
  validityLabel: string;
  thankYouMessage: string;
  receiptFooter: string;
  showLogo: boolean;
  logoSizePercent: number;
}

export interface ReceiptDesignDraftSource {
  receiptHeading?: string | null;
  validityLabel?: string | null;
  thankYouMessage?: string | null;
  receiptFooter?: string | null;
  showLogo?: boolean | null;
  logoSizePercent?: number | null;
}

export function toReceiptDesignDraft(source: ReceiptDesignDraftSource): ReceiptDesignDraft {
  return {
    receiptHeading: source.receiptHeading ?? '',
    validityLabel: source.validityLabel ?? 'MEMBERSHIP VALID THRU',
    thankYouMessage: source.thankYouMessage ?? '',
    receiptFooter: source.receiptFooter ?? '',
    showLogo: source.showLogo !== false,
    logoSizePercent: source.logoSizePercent ?? 100,
  };
}

export function isSameReceiptDesignDraft(
  a: ReceiptDesignDraft,
  b: ReceiptDesignDraft,
): boolean {
  return (
    a.receiptHeading === b.receiptHeading &&
    a.validityLabel === b.validityLabel &&
    a.thankYouMessage === b.thankYouMessage &&
    a.receiptFooter === b.receiptFooter &&
    a.showLogo === b.showLogo &&
    a.logoSizePercent === b.logoSizePercent
  );
}

export function isReceiptDesignDirty(
  current: ReceiptDesignDraft,
  saved: ReceiptDesignDraft,
): boolean {
  return !isSameReceiptDesignDraft(current, saved);
}

/**
 * A phone number as wa.me wants it: country code and number, digits only (E.164 without "+").
 * Numbers without "+" are Indian: "98765 43210", "098765 43210" and "+91 98765 43210"
 * all give "919876543210".
 */
export function whatsAppNumber(input: string): { digits: string } | { error: string } {
  const compact = input.replace(/[\s().-]/g, '');
  if (!/^\+?\d+$/.test(compact)) return { error: 'Use digits only, e.g. +91 98765 43210.' };
  let digits = compact.startsWith('+') ? compact.slice(1) : `91${compact.replace(/^0/, '')}`;
  if (digits.startsWith('910')) digits = `91${digits.slice(3)}`; // "+91 098765 43210"
  if (digits.startsWith('91')) {
    return /^91[6-9]\d{9}$/.test(digits)
      ? { digits }
      : { error: 'An Indian mobile number has 10 digits and starts with 6, 7, 8 or 9.' };
  }
  return /^[1-9]\d{7,14}$/.test(digits)
    ? { digits }
    : { error: 'Enter the number with its country code, e.g. +44 7700 900123.' };
}

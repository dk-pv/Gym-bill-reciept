import { Capacitor, registerPlugin } from '@capacitor/core';

export interface ReceiptNativePlugin {
  savePdf(options: { base64: string; filename: string }): Promise<{
    ok: boolean;
    filename: string;
    location: string;
  }>;
  sharePdf(options: {
    base64: string;
    filename: string;
    text?: string;
    preferWhatsApp?: boolean;
  }): Promise<{ ok: boolean; target: string }>;
  printPdf(options: { base64: string; jobName: string }): Promise<{ ok: boolean }>;
}

const ReceiptNative = registerPlugin<ReceiptNativePlugin>('ReceiptNative');

const MAX_PDF_BYTES = 10 * 1024 * 1024;

export function sanitizePdfFilename(raw: string): string {
  const cleaned = raw
    .trim()
    .replaceAll('/', '-')
    .replaceAll('\\', '-')
    .replace(/[^A-Za-z0-9._-]/g, '-')
    .replace(/^\.+/, '');
  if (!cleaned) return 'receipt.pdf';
  const withExt = cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
  return withExt.length > 80 ? `${withExt.slice(0, 76)}.pdf` : withExt;
}

export function isNativeReceiptAvailable(): boolean {
  return (
    Capacitor.isNativePlatform() &&
    Capacitor.getPlatform() === 'android' &&
    Capacitor.isPluginAvailable('ReceiptNative')
  );
}

export async function blobToBase64(blob: Blob): Promise<string> {
  if (blob.size <= 0 || blob.size > MAX_PDF_BYTES) {
    throw new Error('PDF exceeds the 10 MB size limit.');
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function saveReceiptPdfNative(
  blob: Blob,
  filename: string,
): Promise<{ ok: true; filename: string; location: string } | null> {
  if (!isNativeReceiptAvailable()) return null;
  const base64 = await blobToBase64(blob);
  const res = await ReceiptNative.savePdf({
    base64,
    filename: sanitizePdfFilename(filename),
  });
  return { ok: true, filename: res.filename, location: res.location };
}

export async function shareReceiptPdfNative(
  blob: Blob,
  filename: string,
  text: string,
  preferWhatsApp = true,
): Promise<{ ok: true; target: string } | null> {
  if (!isNativeReceiptAvailable()) return null;
  const base64 = await blobToBase64(blob);
  const res = await ReceiptNative.sharePdf({
    base64,
    filename: sanitizePdfFilename(filename),
    text,
    preferWhatsApp,
  });
  return { ok: true, target: res.target };
}

export async function printReceiptPdfNative(blob: Blob, jobName: string): Promise<boolean> {
  if (!isNativeReceiptAvailable()) return false;
  const base64 = await blobToBase64(blob);
  await ReceiptNative.printPdf({
    base64,
    jobName: sanitizePdfFilename(jobName),
  });
  return true;
}

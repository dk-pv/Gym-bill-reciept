'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { api, errorMessage } from '@/lib/api/client';
import type { PdfFormat, Receipt } from '@/lib/api/types';
import { receiptMoney } from '@/lib/format';
import { whatsAppNumber } from '@/lib/whatsapp';
import { BnbReceipt } from './bnb-receipt';
import { Icon } from './icon';

/** How far right to move 80 mm printouts, for printers that cannot print the paper's edge. */
const OFFSET_KEY = 'bnb.thermalOffsetMm';
const offsetMm = () => Number(localStorage.getItem(OFFSET_KEY)) || 0;

const fileName = (r: Receipt, f: PdfFormat) => `${r.receiptNumber.replaceAll('/', '-')}${f === 'a4' ? '-A4' : ''}.pdf`;

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Download PDF, Print and WhatsApp for a saved receipt, as a toolbar: `children` (the editor's
 * Reset and Save) lead the row. Until a receipt is saved the actions are disabled, and hidden on
 * phones, where they cannot be used yet.
 */
export function ReceiptActions({ r, children }: { r: Receipt | null; children?: React.ReactNode }) {
  const [paper, setPaper] = useState<PdfFormat>('thermal');
  const [printing, setPrinting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function downloadPdf() {
    if (!r) return;
    setBusy(true);
    setError(undefined);
    try {
      download(await api.receiptPdf(r.id, paper), fileName(r, paper));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function print() {
    flushSync(() => setPrinting(true)); // the printout must be in the page before the dialog opens
    await document.fonts.ready;
    window.addEventListener('afterprint', () => setPrinting(false), { once: true });
    window.print();
  }

  const later = r ? '' : 'max-lg:hidden';
  const hint = r ? undefined : 'Save the receipt first';
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {children}
        <button type="button" className={`btn ${later}`} aria-label="Download PDF" title={hint} disabled={!r || busy} onClick={downloadPdf}>
          <Icon name="download" />
          PDF
        </button>
        <button type="button" className={`btn ${later}`} title={hint} disabled={!r} onClick={print}>
          <Icon name="print" />
          Print
        </button>
        <button type="button" className={`btn ${later}`} title={hint} disabled={!r} onClick={() => setSharing(true)}>
          <Icon name="chat" />
          WhatsApp
        </button>
      </div>
      <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 ${later}`}>
        <span className="inline-flex items-center gap-2">
          Paper
          <span role="group" aria-label="Paper size" className="inline-flex rounded-md border border-slate-300 bg-white p-0.5">
            {(['thermal', 'a4'] as const).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={paper === f}
                className={`rounded px-2 py-0.5 ${paper === f ? 'bg-ink text-white' : 'text-slate-700 hover:bg-slate-50'}`}
                onClick={() => setPaper(f)}
              >
                {f === 'thermal' ? '80 mm' : 'A4'}
              </button>
            ))}
          </span>
        </span>
        {paper === 'thermal' && (
          <details>
            <summary className="cursor-pointer">80 mm printer adjustment</summary>
            <label className="mt-1 flex items-center gap-2">
              Move the printout right by
              <input
                type="number"
                step={0.5}
                min={-4}
                max={10}
                className="input w-20 py-1"
                ref={(el) => {
                  if (el) el.value = String(offsetMm());
                }}
                onChange={(e) => localStorage.setItem(OFFSET_KEY, e.target.value)}
              />
              mm
            </label>
          </details>
        )}
        {!r && <span className="text-slate-500">Save first to download, print or share.</span>}
      </div>
      {error && <p className="alert" role="alert">{error}</p>}

      {printing &&
        r &&
        createPortal(
          <div className={`print-root print-${paper}`} style={{ '--thermal-offset': `${offsetMm()}mm` } as React.CSSProperties}>
            {/* No page margin, so the browser has no room for its own header and footer. */}
            <style>{paper === 'a4' ? '@page { size: A4; margin: 0 }' : '@page { margin: 0 }'}</style>
            <BnbReceipt r={r} />
          </div>,
          document.body,
        )}
      {sharing && r && <WhatsAppDialog r={r} paper={paper} onClose={() => setSharing(false)} />}
    </div>
  );
}

/**
 * Asks for the number (+91 by default), then shares the PDF: through the device's share sheet
 * where it can carry files, otherwise by saving the PDF and opening the WhatsApp chat to attach it.
 * Nothing here can tell whether WhatsApp actually sent the file, so it never says so.
 */
function WhatsAppDialog({ r, paper, onClose }: { r: Receipt; paper: PdfFormat; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [phone, setPhone] = useState(r.memberPhone ?? '+91 ');
  // Fetched as the dialog opens: Safari only allows sharing straight from a tap, not after a download.
  const [file, setFile] = useState<File>();
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<React.ReactNode>();

  useEffect(() => {
    dialog.current?.showModal();
    api.receiptPdf(r.id, paper).then(
      (pdf) => setFile(new File([pdf], fileName(r, paper), { type: 'application/pdf' })),
      (e: unknown) => setError(errorMessage(e)),
    );
  }, [r, paper]);

  const nativeShare = !!file && !!navigator.canShare?.({ files: [file] });
  const text = `Hi ${r.memberName}, here is your ${r.issuer.businessName} receipt ${r.receiptNumber} for ${receiptMoney(r.total)}.`;

  function number() {
    const n = whatsAppNumber(phone);
    if ('error' in n) setError(n.error);
    return 'digits' in n ? n.digits : null;
  }

  function openChat() {
    const digits = number();
    if (!digits || !file) return;
    download(file, file.name);
    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    setDone(
      <>
        Saved <strong>{file.name}</strong> to Downloads and opened a WhatsApp chat with +{digits}. Attach the PDF in that
        chat and press send: a WhatsApp link cannot attach files.
      </>,
    );
  }

  function share(e: React.FormEvent) {
    e.preventDefault();
    setError(undefined);
    if (!nativeShare) return openChat();
    if (!number() || !file) return;
    navigator.share({ files: [file], text }).then(
      () => setDone('The share sheet finished. Check in WhatsApp that the PDF reached the right chat.'),
      (err: Error) => (err.name === 'AbortError' ? setDone('Sharing was cancelled. Nothing was shared.') : setError(errorMessage(err))),
    );
  }

  return (
    <dialog ref={dialog} className="modal" onClose={onClose}>
      <form className="space-y-3" onSubmit={share}>
        <h2 className="text-lg font-semibold">Share {r.receiptNumber} on WhatsApp</h2>
        <div>
          <label className="label" htmlFor="wa-phone">Member&apos;s WhatsApp number</label>
          <input
            id="wa-phone"
            className="input"
            inputMode="tel"
            autoComplete="off"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              setError(undefined);
            }}
          />
          <p className="mt-1 text-xs text-slate-500">Starts with +91. Change the country code for numbers outside India.</p>
        </div>
        {nativeShare && (
          <p className="text-sm text-slate-600">
            Your device&apos;s share sheet opens next: choose WhatsApp, then this member&apos;s chat.
          </p>
        )}
        {error && <p className="alert" role="alert">{error}</p>}
        {done && <p className="notice" role="status">{done}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {nativeShare && (
            <button type="button" className="btn mr-auto" onClick={openChat}>
              Download &amp; open chat instead
            </button>
          )}
          <button type="button" className="btn" onClick={() => dialog.current?.close()}>
            {done ? 'Close' : 'Cancel'}
          </button>
          <button className="btn-primary" disabled={!file}>
            {file ? 'Continue' : 'Preparing PDF…'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

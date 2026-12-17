'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { api, errorMessage } from '@/lib/api/client';
import type { DraftPdfInput, Receipt } from '@/lib/api/types';
import { receiptMoney } from '@/lib/format';
import { whatsAppNumber } from '@/lib/whatsapp';
import { BnbReceipt } from './bnb-receipt';
import { Icon } from './icon';

/**
 * How far right to move printouts, in mm, for a printer that cannot print the paper's left edge.
 * Not shown in the app: set it on the counter computer if the real 80 mm printer needs it (README).
 */
const offsetMm = () => Number(localStorage.getItem('bnb.thermalOffsetMm')) || 0;

const DRAFT_PDF_NAME = 'BAR-N-BOX-Draft-Receipt.pdf';

const fileName = (r: Receipt, isDraft: boolean) =>
  isDraft ? DRAFT_PDF_NAME : `${r.receiptNumber.replaceAll('/', '-')}.pdf`;

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Download PDF, Print and WhatsApp for a saved or unsaved receipt (always 80 mm thermal):
 * `children` (the editor's Reset and Save) lead the row. Unsaved actions generate output
 * directly from the current form values without consuming an official receipt number.
 */
export function ReceiptActions({
  r,
  draftInput,
  canUseDraft = false,
  draftHint,
  children,
}: {
  r: Receipt | null;
  draftInput?: DraftPdfInput;
  canUseDraft?: boolean;
  draftHint?: string;
  children?: React.ReactNode;
}) {
  const [printing, setPrinting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<string>();

  const isDraft = !!r && r.id === 'draft';
  const isSaved = !!r && r.id !== 'draft';
  const ready = isSaved || (isDraft && canUseDraft && !!draftInput);
  const pdfName = r ? fileName(r, isDraft) : DRAFT_PDF_NAME;

  async function downloadPdf() {
    if (!r || !ready) return;
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const pdf = isSaved ? await api.receiptPdf(r.id) : await api.draftPdf(draftInput!);
      download(pdf, pdfName);
      setNotice('PDF downloaded.');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function print() {
    if (!r || !ready) return;
    setNotice(undefined);
    flushSync(() => setPrinting(true)); // the printout must be in the page before the dialog opens
    await document.fonts.ready;
    window.addEventListener('afterprint', () => setPrinting(false), { once: true });
    window.print();
  }

  const hint = ready ? undefined : (draftHint ?? 'Add at least one item.');
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {children}
        <button type="button" className="btn" aria-label="Download PDF" title={hint} disabled={!ready || busy} onClick={downloadPdf}>
          <Icon name="download" />
          PDF
        </button>
        <button type="button" className="btn" title={hint} disabled={!ready || busy} onClick={print}>
          <Icon name="print" />
          Print
        </button>
        <button
          type="button"
          className="btn"
          title={hint}
          disabled={!ready || busy}
          onClick={() => {
            setNotice(undefined);
            setSharing(true);
          }}
        >
          <Icon name="chat" />
          WhatsApp
        </button>
      </div>
      {notice && <p className="text-xs text-slate-600" role="status">{notice}</p>}
      {error && <p className="alert" role="alert">{error}</p>}

      {printing &&
        r &&
        ready &&
        createPortal(
          <div className="print-root" style={{ '--thermal-offset': `${offsetMm()}mm` } as React.CSSProperties}>
            {/* No page margin, so the browser has no room for its own header and footer. */}
            <style>{'@page { margin: 0 }'}</style>
            <BnbReceipt r={r} />
          </div>,
          document.body,
        )}
      {sharing && r && ready && (
        <WhatsAppDialog
          r={r}
          isDraft={isDraft}
          pdfName={pdfName}
          draftInput={isDraft ? draftInput : undefined}
          onClose={() => setSharing(false)}
        />
      )}
    </div>
  );
}

/**
 * Asks for the number (+91 by default), then shares the PDF: through the device's share sheet
 * where it can carry files, otherwise by saving the PDF and opening the WhatsApp chat to attach it.
 * Nothing here can tell whether WhatsApp actually sent the file, so it never says so.
 */
function WhatsAppDialog({
  r,
  isDraft,
  pdfName,
  draftInput,
  onClose,
}: {
  r: Receipt;
  isDraft: boolean;
  pdfName: string;
  draftInput?: DraftPdfInput;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [phone, setPhone] = useState(r.memberPhone ?? '+91 ');
  // Fetched as the dialog opens: Safari only allows sharing straight from a tap, not after a download.
  const [file, setFile] = useState<File>();
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<React.ReactNode>();

  const draftPayload = draftInput ? JSON.stringify(draftInput) : '';

  useEffect(() => {
    dialog.current?.showModal();
    const request = isDraft ? api.draftPdf(JSON.parse(draftPayload) as DraftPdfInput) : api.receiptPdf(r.id);
    request.then(
      (pdf) => setFile(new File([pdf], pdfName, { type: 'application/pdf' })),
      (e: unknown) => setError(errorMessage(e)),
    );
  }, [r.id, isDraft, draftPayload, pdfName]);

  const nativeShare = !!file && !!navigator.canShare?.({ files: [file] });
  const recipient = r.memberName && r.memberName !== '-' ? r.memberName : 'there';
  const text = isDraft
    ? `Hi ${recipient}, here is your ${r.issuer.businessName} receipt for ${receiptMoney(r.total)}.`
    : `Hi ${recipient}, here is your ${r.issuer.businessName} receipt ${r.receiptNumber} for ${receiptMoney(r.total)}.`;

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
        Downloaded <strong>{file.name}</strong>. Attach it in WhatsApp (+{digits}).
      </>,
    );
  }

  function share(e: React.FormEvent) {
    e.preventDefault();
    setError(undefined);
    if (!nativeShare) return openChat();
    if (!number() || !file) return;
    navigator.share({ files: [file], text }).then(
      () => setDone('Share sheet closed. Confirm delivery in WhatsApp.'),
      (err: Error) => (err.name === 'AbortError' ? setDone('Sharing cancelled.') : setError(errorMessage(err))),
    );
  }

  return (
    <dialog ref={dialog} className="modal" onClose={onClose}>
      <form className="space-y-3" onSubmit={share}>
        <h2 className="text-lg font-semibold">
          {isDraft ? 'Share on WhatsApp' : `Share ${r.receiptNumber}`}
        </h2>
        <div>
          <label className="label" htmlFor="wa-phone">WhatsApp number</label>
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
          <p className="mt-1 text-xs text-slate-500">Include country code (default +91).</p>
        </div>
        {nativeShare && <p className="text-sm text-slate-600">Select WhatsApp in the share sheet.</p>}
        {error && <p className="alert" role="alert">{error}</p>}
        {done && <p className="notice" role="status">{done}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {nativeShare && (
            <button type="button" className="btn mr-auto" onClick={openChat}>
              Download &amp; open chat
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

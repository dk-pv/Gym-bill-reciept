'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { api, errorMessage } from '@/lib/api/client';
import type { Receipt } from '@/lib/api/types';
import { receiptMoney } from '@/lib/format';
import { whatsAppNumber } from '@/lib/whatsapp';
import { BnbReceipt } from './bnb-receipt';
import { CountryCodePhoneInput } from './country-code-phone-input';
import { Icon } from './icon';
import { useToast } from './toast-provider';

const offsetMm = () => Number(localStorage.getItem('bnb.thermalOffsetMm')) || 0;
const fileName = (r: Receipt) => `${r.receiptNumber.replaceAll('/', '-')}.pdf`;

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Single-row receipt actions in required order:
 * Reset -> Save Receipt -> Download PDF -> Print -> WhatsApp.
 * Export actions remain disabled until the receipt is saved.
 */
export function ReceiptActions({
  r,
  oneRow = false,
  children,
}: {
  r: Receipt | null;
  oneRow?: boolean;
  children?: React.ReactNode;
}) {
  const toast = useToast();
  const [printing, setPrinting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<string>();

  const isSaved = !!r && r.id !== 'draft' && r.id !== 'preview';
  const paperWidthMm =
    r?.paperWidthMm === 80 || r?.paperWidthMm === 100 || r?.paperWidthMm === 120 ? r.paperWidthMm : 100;
  const pdfName = isSaved ? fileName(r) : 'receipt.pdf';

  async function downloadPdf() {
    if (!isSaved) return;
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const pdf = await api.receiptPdf(r.id);
      download(pdf, pdfName);
      setNotice('PDF downloaded.');
      toast.success('PDF downloaded.');
    } catch (e) {
      const msg = errorMessage(e);
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function print() {
    if (!isSaved) return;
    setNotice(undefined);
    flushSync(() => setPrinting(true));
    await document.fonts.ready;
    window.addEventListener('afterprint', () => setPrinting(false), { once: true });
    window.print();
  }

  const hint = isSaved ? undefined : 'Save the receipt first to enable these actions.';
  const btnCls = oneRow ? 'btn min-h-9 shrink-0 whitespace-nowrap px-2.5 py-1.5 text-xs' : 'btn';

  return (
    <div className="space-y-1.5">
      <div
        className={
          oneRow
            ? 'flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5'
            : 'flex flex-wrap items-center gap-2'
        }
      >
        {children}
        <button
          type="button"
          className={btnCls}
          aria-label="Download PDF"
          title={hint}
          disabled={!isSaved || busy}
          onClick={downloadPdf}
        >
          <Icon name="download" className={oneRow ? 'size-3.5' : 'size-4'} />
          <span>Download PDF</span>
        </button>
        <button
          type="button"
          className={btnCls}
          title={hint}
          disabled={!isSaved || busy}
          onClick={print}
        >
          <Icon name="print" className={oneRow ? 'size-3.5' : 'size-4'} />
          <span>Print</span>
        </button>
        <button
          type="button"
          className={btnCls}
          title={hint}
          disabled={!isSaved || busy}
          onClick={() => {
            setNotice(undefined);
            setSharing(true);
          }}
        >
          <Icon name="chat" className={oneRow ? 'size-3.5' : 'size-4'} />
          <span>WhatsApp</span>
        </button>
      </div>

      {!isSaved && (
        <p className="text-xs font-medium text-[#6E654E]" role="note">
          Save the receipt first to enable these actions.
        </p>
      )}
      {notice && (
        <p className="text-xs text-[#51463F]" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      {printing &&
        isSaved &&
        createPortal(
          <div className="print-root" style={{ '--thermal-offset': `${offsetMm()}mm` } as React.CSSProperties}>
            <style>{`@page { size: ${paperWidthMm}mm auto; margin: 0; }`}</style>
            <BnbReceipt r={r} />
          </div>,
          document.body,
        )}

      {sharing && isSaved && (
        <WhatsAppDialog r={r} pdfName={pdfName} onClose={() => setSharing(false)} />
      )}
    </div>
  );
}

function WhatsAppDialog({
  r,
  pdfName,
  onClose,
}: {
  r: Receipt;
  pdfName: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [phone, setPhone] = useState(r.memberPhone ?? '');
  const [file, setFile] = useState<File>();
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<React.ReactNode>();

  useEffect(() => {
    dialog.current?.showModal();
    api.receiptPdf(r.id).then(
      (pdf) => setFile(new File([pdf], pdfName, { type: 'application/pdf' })),
      (e: unknown) => setError(errorMessage(e)),
    );
  }, [r.id, pdfName]);

  const nativeShare = !!file && !!navigator.canShare?.({ files: [file] });
  const recipient = r.memberName && r.memberName !== '-' && r.memberName !== 'Walk-in' ? r.memberName : 'there';
  const text = `Hi ${recipient}, here is your ${r.issuer.businessName} receipt ${r.receiptNumber} for ${receiptMoney(r.total)}.`;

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
        <h2 className="text-lg font-semibold text-[#302B27]">Share {r.receiptNumber}</h2>
        <div>
          <label className="label" htmlFor="wa-phone">WhatsApp Number</label>
          <CountryCodePhoneInput
            id="wa-phone"
            value={phone}
            error={error}
            onChange={(next) => {
              setPhone(next);
              setError(undefined);
            }}
          />
        </div>
        {nativeShare && <p className="text-sm text-[#51463F]">Select WhatsApp in the share sheet.</p>}
        {error && <p className="alert" role="alert">{error}</p>}
        {done && <p className="notice" role="status">{done}</p>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
          {nativeShare && (
            <button type="button" className="btn w-full sm:mr-auto sm:w-auto" onClick={openChat}>
              Download &amp; open chat
            </button>
          )}
          <button type="button" className="btn w-full sm:w-auto" onClick={() => dialog.current?.close()}>
            {done ? 'Close' : 'Cancel'}
          </button>
          <button className="btn-primary w-full sm:w-auto" disabled={!file}>
            {file ? 'Continue' : 'Preparing PDF…'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

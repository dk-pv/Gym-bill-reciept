'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { api, errorMessage } from '@/lib/api/client';
import type { Receipt } from '@/lib/api/types';
import { receiptMoney } from '@/lib/format';
import {
  isNativeReceiptAvailable,
  printReceiptPdfNative,
  saveReceiptPdfNative,
  shareReceiptPdfNative,
} from '@/lib/native-receipt';
import { whatsAppNumber } from '@/lib/whatsapp';
import { BnbReceipt } from './bnb-receipt';
import { CountryCodePhoneInput } from './country-code-phone-input';
import { Icon } from './icon';
import { useToast } from './toast-provider';

const offsetMm = () => {
  try {
    return Number(localStorage.getItem('bnb.thermalOffsetMm')) || 0;
  } catch {
    return 0;
  }
};
const fileName = (r: Receipt) => `${r.receiptNumber.replaceAll('/', '-')}.pdf`;

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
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
  primaryActions,
  children,
}: {
  r: Receipt | null;
  oneRow?: boolean;
  /** Optional Reset / Save controls rendered first on desktop row and as a prominent top row on mobile. */
  primaryActions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const toast = useToast();
  const [printing, setPrinting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [printBusy, setPrintBusy] = useState(false);
  const pdfLockRef = useRef(false);
  const printLockRef = useRef(false);
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<string>();

  const isSaved = !!r && r.id !== 'draft' && r.id !== 'preview';
  const paperWidthMm =
    r?.paperWidthMm === 80 || r?.paperWidthMm === 100 || r?.paperWidthMm === 120 ? r.paperWidthMm : 100;
  const pdfName = isSaved ? fileName(r) : 'receipt.pdf';

  async function downloadPdf() {
    if (!isSaved || pdfLockRef.current || pdfBusy) return;
    pdfLockRef.current = true;
    setPdfBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const pdf = await api.receiptPdfCached(r);
      const nativeSaved = await saveReceiptPdfNative(pdf, pdfName);
      if (!nativeSaved) {
        download(pdf, pdfName);
      }
      void api.logReceiptAction(r.id, 'RECEIPT_DOWNLOADED').catch(() => undefined);
      const msg = nativeSaved ? `Saved to ${nativeSaved.location}.` : 'PDF downloaded.';
      setNotice(msg);
      toast.success(msg);
    } catch (e) {
      const msg = errorMessage(e);
      if (msg) {
        setError(msg);
        toast.error(msg);
      }
    } finally {
      pdfLockRef.current = false;
      setPdfBusy(false);
    }
  }

  async function print() {
    if (!isSaved || printLockRef.current || printBusy) return;
    printLockRef.current = true;
    setError(undefined);
    setNotice(undefined);
    setPrintBusy(true);
    try {
      if (isNativeReceiptAvailable()) {
        const pdf = await api.receiptPdfCached(r);
        const printed = await printReceiptPdfNative(pdf, pdfName);
        if (printed) {
          void api.logReceiptAction(r.id, 'RECEIPT_PRINTED').catch(() => undefined);
          return;
        }
      }
      flushSync(() => setPrinting(true));
      await document.fonts.ready;
      window.addEventListener('afterprint', () => setPrinting(false), { once: true });
      void api.logReceiptAction(r.id, 'RECEIPT_PRINTED').catch(() => undefined);
      window.print();
    } catch (e) {
      const msg = errorMessage(e);
      if (msg) {
        setError(msg);
        toast.error(msg);
      }
    } finally {
      printLockRef.current = false;
      setPrintBusy(false);
    }
  }

  const hint = isSaved ? undefined : 'Save the receipt first to enable these actions.';
  const btnCls = oneRow
    ? 'btn min-h-10 min-w-0 justify-center gap-1 px-1 py-1.5 text-[11px] whitespace-nowrap sm:gap-1.5 sm:px-2.5 sm:text-xs xl:min-h-9 xl:shrink-0 xl:px-2.5'
    : 'btn';

  return (
    <div className="space-y-1.5">
      {oneRow ? (
        <div className="flex flex-col gap-1.5 overflow-hidden xl:flex-row xl:flex-nowrap xl:items-center xl:gap-1.5 xl:overflow-visible">
          {primaryActions && (
            <div className="flex min-w-0 items-center gap-1.5 xl:contents">{primaryActions}</div>
          )}
          <div className="grid min-w-0 grid-cols-3 gap-1.5 xl:contents">
            {children}
            <button
              type="button"
              className={btnCls}
              aria-label="Download PDF"
              title={hint}
              disabled={!isSaved || pdfBusy}
              onClick={downloadPdf}
            >
              <Icon
                name={pdfBusy ? 'spinner' : 'download'}
                className={pdfBusy ? 'size-3.5 shrink-0 animate-spin' : 'size-3.5 shrink-0'}
              />
              <span className="truncate">
                {pdfBusy ? (
                  <>
                    <span className="sm:hidden">PDF…</span>
                    <span className="hidden sm:inline">Downloading…</span>
                  </>
                ) : (
                  <>
                    <span className="sm:hidden">PDF</span>
                    <span className="hidden sm:inline">Download PDF</span>
                  </>
                )}
              </span>
            </button>
            <button
              type="button"
              className={btnCls}
              title={hint}
              disabled={!isSaved || printBusy}
              onClick={print}
            >
              <Icon
                name={printBusy ? 'spinner' : 'print'}
                className={printBusy ? 'size-3.5 shrink-0 animate-spin' : 'size-3.5 shrink-0'}
              />
              <span className="truncate">{printBusy ? 'Preparing…' : 'Print'}</span>
            </button>
            <button
              type="button"
              className={btnCls}
              title={hint}
              disabled={!isSaved}
              onClick={() => {
                setNotice(undefined);
                setSharing(true);
              }}
            >
              <Icon name="chat" className="size-3.5 shrink-0" />
              <span className="truncate">WhatsApp</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {primaryActions}
          {children}
          <button
            type="button"
            className={btnCls}
            aria-label="Download PDF"
            title={hint}
            disabled={!isSaved || pdfBusy}
            onClick={downloadPdf}
          >
            <Icon name={pdfBusy ? 'spinner' : 'download'} className={pdfBusy ? 'size-4 animate-spin' : 'size-4'} />
            <span>{pdfBusy ? 'Downloading…' : 'Download PDF'}</span>
          </button>
          <button
            type="button"
            className={btnCls}
            title={hint}
            disabled={!isSaved || printBusy}
            onClick={print}
          >
            <Icon name={printBusy ? 'spinner' : 'print'} className={printBusy ? 'size-4 animate-spin' : 'size-4'} />
            <span>{printBusy ? 'Preparing…' : 'Print'}</span>
          </button>
          <button
            type="button"
            className={btnCls}
            title={hint}
            disabled={!isSaved}
            onClick={() => {
              setNotice(undefined);
              setSharing(true);
            }}
          >
            <Icon name="chat" className="size-4" />
            <span>WhatsApp</span>
          </button>
        </div>
      )}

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
  const [fileState, setFileState] = useState<{ key: string; file: File } | null>(null);
  const [sharingBusy, setSharingBusy] = useState(false);
  const shareLockRef = useRef(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<React.ReactNode>();

  const [pdfAttempt, setPdfAttempt] = useState(0);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const receiptVersionKey = `${r.id}|${r.status}|${r.voidedAt ?? ''}|${r.voidReason ?? ''}|${r.reissuedFrom?.id ?? ''}|${r.reissuedAs?.id ?? ''}`;
  const file = fileState?.key === receiptVersionKey ? fileState.file : undefined;

  useEffect(() => {
    let active = true;
    api.receiptPdfCached(r).then(
      (pdf) => {
        if (!active) return;
        setFileState({
          key: receiptVersionKey,
          file: new File([pdf], pdfName, { type: 'application/pdf' }),
        });
      },
      (e: unknown) => {
        if (!active) return;
        setError(errorMessage(e));
      },
    );
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receiptVersionKey, pdfName, pdfAttempt]);

  const nativeAndroid = isNativeReceiptAvailable();
  const nativeShare = !nativeAndroid && !!file && !!navigator.canShare?.({ files: [file] });
  const recipient =
    r.memberName &&
    r.memberName !== '-' &&
    r.memberName !== 'Walk-in' &&
    r.memberName !== 'Walk-in Customer'
      ? r.memberName
      : 'there';
  const text = `Hi ${recipient}, here is your ${r.issuer.businessName} receipt ${r.receiptNumber} for ${receiptMoney(r.total)}.`;

  function number() {
    const n = whatsAppNumber(phone);
    if ('error' in n) setError(n.error);
    return 'digits' in n ? n.digits : null;
  }

  async function openChat() {
    if (shareLockRef.current || sharingBusy) return;
    const digits = number();
    if (!digits || !file) return;
    if (nativeAndroid) {
      shareLockRef.current = true;
      setSharingBusy(true);
      try {
        const res = await shareReceiptPdfNative(file, file.name, text, false);
        if (res) {
          setDone('Share sheet opened. Confirm delivery in WhatsApp.');
          return;
        }
      } catch (err) {
        setError(errorMessage(err));
        return;
      } finally {
        shareLockRef.current = false;
        setSharingBusy(false);
      }
    }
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
    if (shareLockRef.current || sharingBusy) return;
    setError(undefined);
    if (nativeAndroid) {
      if (!number() || !file) return;
      shareLockRef.current = true;
      setSharingBusy(true);
      shareReceiptPdfNative(file, file.name, text, true)
        .then(
          (res) => {
            if (res) {
              setDone('Opened WhatsApp share. Confirm delivery in WhatsApp.');
            } else {
              void openChat();
            }
          },
          (err: Error) => setError(errorMessage(err)),
        )
        .finally(() => {
          shareLockRef.current = false;
          setSharingBusy(false);
        });
      return;
    }
    if (!nativeShare) {
      void openChat();
      return;
    }
    if (!number() || !file) return;
    shareLockRef.current = true;
    setSharingBusy(true);
    navigator
      .share({ files: [file], text })
      .then(
        () => setDone('Share sheet closed. Confirm delivery in WhatsApp.'),
        (err: Error) =>
          err.name === 'AbortError' ? setDone('Sharing cancelled.') : setError(errorMessage(err)),
      )
      .finally(() => {
        shareLockRef.current = false;
        setSharingBusy(false);
      });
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
        {error && (
          <div className="alert flex flex-wrap items-center justify-between gap-2" role="alert">
            <span>{error}</span>
            {!file && (
              <button
                type="button"
                className="btn min-h-8 px-2.5 py-1 text-xs"
                onClick={() => {
                  setError(undefined);
                  setPdfAttempt((n) => n + 1);
                }}
              >
                Retry PDF
              </button>
            )}
          </div>
        )}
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
          <button className="btn-primary w-full sm:w-auto" disabled={!file || sharingBusy}>
            {(!file || sharingBusy) && <Icon name="spinner" className="size-4 animate-spin" />}
            {file ? (sharingBusy ? 'Opening…' : 'Continue') : 'Preparing PDF…'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

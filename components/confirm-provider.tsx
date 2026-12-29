'use client';

import { createContext, use, useCallback, useEffect, useId, useRef, useState } from 'react';
import { errorMessage } from '@/lib/api/client';
import { Icon } from './icon';
import { useToast } from './toast-provider';

export interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger';
  successMessage?: string;
  onConfirm?: () => Promise<void> | void;
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (confirmed: boolean) => void;
}

const ConfirmContext = createContext<((options: ConfirmOptions) => Promise<boolean>) | null>(null);

export function useConfirm() {
  const ctx = use(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used inside ConfirmProvider');
  return ctx;
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const toast = useToast();
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const [busy, setBusy] = useState(false);
  const acceptLockRef = useRef(false);
  const [error, setError] = useState<string>();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (pending && !el.open) el.showModal();
    if (!pending && el.open) el.close();
  }, [pending]);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setBusy(false);
      setError(undefined);
      setPending({ ...options, resolve });
    });
  }, []);

  function cancel() {
    if (busy || !pending) return;
    const { resolve } = pending;
    setPending(null);
    setError(undefined);
    resolve(false);
  }

  async function accept() {
    if (acceptLockRef.current || busy || !pending) return;
    if (!pending.onConfirm) {
      const { resolve } = pending;
      setPending(null);
      resolve(true);
      return;
    }
    acceptLockRef.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await pending.onConfirm();
      const { resolve, successMessage } = pending;
      setPending(null);
      if (successMessage) toast.success(successMessage);
      resolve(true);
    } catch (err) {
      const msg = errorMessage(err);
      setError(msg);
      toast.error(msg);
    } finally {
      acceptLockRef.current = false;
      setBusy(false);
    }
  }

  return (
    <ConfirmContext value={confirm}>
      {children}
      <dialog
        ref={dialog}
        className="modal max-w-md"
        aria-labelledby={titleId}
        aria-describedby={descId}
        onCancel={(e) => {
          e.preventDefault();
          cancel();
        }}
        onClose={() => {
          if (pending && !busy) cancel();
        }}
      >
        {pending && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <h2 id={titleId} className="text-lg font-semibold text-slate-900">
                {pending.title}
              </h2>
              <p id={descId} className="text-sm leading-relaxed text-slate-600">
                {pending.description}
              </p>
            </div>
            {error && (
              <p className="alert" role="alert">
                {error}
              </p>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="btn w-full sm:w-auto" disabled={busy} onClick={cancel}>
                {pending.cancelLabel ?? 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void accept()}
                className={
                  pending.tone === 'danger'
                    ? 'btn-primary w-full border-red-700 bg-red-700 hover:bg-red-800 sm:w-auto'
                    : 'btn-primary w-full sm:w-auto'
                }
              >
                {busy && <Icon name="spinner" className="size-4 animate-spin" />}
                {busy ? 'Please wait…' : (pending.confirmLabel ?? 'Confirm')}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </ConfirmContext>
  );
}

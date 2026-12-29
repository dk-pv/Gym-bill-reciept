'use client';

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from './icon';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info' | 'loading';

export interface ToastInput {
  variant?: ToastVariant;
  title?: string;
  message: string;
  durationMs?: number;
}

interface ToastItem extends Required<Pick<ToastInput, 'variant' | 'message'>> {
  id: string;
  title?: string;
  durationMs: number;
}

interface ToastContextValue {
  toast: (input: ToastInput) => string;
  success: (message: string, opts?: Omit<ToastInput, 'variant' | 'message'>) => string;
  error: (message: string, opts?: Omit<ToastInput, 'variant' | 'message'>) => string;
  warning: (message: string, opts?: Omit<ToastInput, 'variant' | 'message'>) => string;
  info: (message: string, opts?: Omit<ToastInput, 'variant' | 'message'>) => string;
  loading: (message: string, opts?: Omit<ToastInput, 'variant' | 'message'>) => string;
  update: (id: string, patch: Partial<ToastInput>) => void;
  dismiss: (id: string) => void;
}

const DEFAULT_DURATION: Record<ToastVariant, number> = {
  success: 4_000,
  info: 4_500,
  warning: 5_500,
  error: 6_500,
  loading: 0,
};

const STYLES: Record<ToastVariant, { box: string; icon: IconName; iconTone: string }> = {
  success: {
    box: 'border-emerald-200 bg-white text-slate-900',
    icon: 'check',
    iconTone: 'bg-emerald-100 text-emerald-700',
  },
  error: {
    box: 'border-red-200 bg-white text-slate-900',
    icon: 'alert',
    iconTone: 'bg-red-100 text-red-700',
  },
  warning: {
    box: 'border-amber-200 bg-white text-slate-900',
    icon: 'warning',
    iconTone: 'bg-amber-100 text-amber-800',
  },
  info: {
    box: 'border-slate-200 bg-white text-slate-900',
    icon: 'info',
    iconTone: 'bg-slate-100 text-slate-700',
  },
  loading: {
    box: 'border-slate-200 bg-white text-slate-900',
    icon: 'spinner',
    iconTone: 'bg-slate-100 text-slate-700',
  },
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast() {
  const ctx = use(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const clearTimer = useCallback((id: string) => {
    const t = timers.current.get(id);
    if (t) {
      clearTimeout(t);
      timers.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id: string) => {
      clearTimer(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
    },
    [clearTimer],
  );

  const schedule = useCallback(
    (id: string, durationMs: number) => {
      clearTimer(id);
      if (durationMs > 0) {
        const t = setTimeout(() => dismiss(id), durationMs);
        timers.current.set(id, t);
      }
    },
    [clearTimer, dismiss],
  );

  useEffect(() => {
    const map = timers.current;
    return () => {
      for (const t of map.values()) clearTimeout(t);
      map.clear();
    };
  }, []);

  const toast = useCallback(
    ({ variant = 'info', title, message, durationMs }: ToastInput) => {
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const ms = durationMs ?? DEFAULT_DURATION[variant];
      setItems((prev) => [...prev.slice(-4), { id, variant, title, message, durationMs: ms }]);
      schedule(id, ms);
      return id;
    },
    [schedule],
  );

  const update = useCallback(
    (id: string, patch: Partial<ToastInput>) => {
      setItems((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          const variant = patch.variant ?? item.variant;
          const durationMs = patch.durationMs ?? DEFAULT_DURATION[variant];
          schedule(id, durationMs);
          return {
            ...item,
            ...patch,
            variant,
            durationMs,
          };
        }),
      );
    },
    [schedule],
  );

  const value = useMemo<ToastContextValue>(
    () => ({
      toast,
      success: (message, opts) => toast({ ...opts, variant: 'success', message }),
      error: (message, opts) => toast({ ...opts, variant: 'error', message }),
      warning: (message, opts) => toast({ ...opts, variant: 'warning', message }),
      info: (message, opts) => toast({ ...opts, variant: 'info', message }),
      loading: (message, opts) => toast({ ...opts, variant: 'loading', message }),
      update,
      dismiss,
    }),
    [toast, update, dismiss],
  );

  return (
    <ToastContext value={value}>
      {children}
      <div
        className="pointer-events-none fixed top-[max(0.75rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] left-[max(0.75rem,env(safe-area-inset-left))] z-50 flex flex-col gap-2 sm:top-[max(1rem,env(safe-area-inset-top))] sm:right-[max(1rem,env(safe-area-inset-right))] sm:left-auto sm:w-full sm:max-w-sm print:hidden"
        aria-label="Notifications"
      >
        {items.map((item) => {
          const s = STYLES[item.variant];
          const assertive = item.variant === 'error' || item.variant === 'warning';
          return (
            <div
              key={item.id}
              role={assertive ? 'alert' : 'status'}
              aria-live={assertive ? 'assertive' : 'polite'}
              onMouseEnter={() => clearTimer(item.id)}
              onMouseLeave={() => schedule(item.id, item.durationMs)}
              className={`toast-enter pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5 shadow-lg ${s.box}`}
            >
              <span className={`grid size-7 shrink-0 place-items-center rounded-full ${s.iconTone}`}>
                <Icon
                  name={s.icon}
                  className={item.variant === 'loading' ? 'size-4 animate-spin' : 'size-4'}
                />
              </span>
              <div className="min-w-0 flex-1 text-sm">
                {item.title && <p className="font-semibold text-slate-900">{item.title}</p>}
                <p className="break-words text-slate-700">{item.message}</p>
              </div>
              <button
                type="button"
                className="grid size-8 shrink-0 place-items-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                aria-label="Dismiss notification"
                onClick={() => dismiss(item.id)}
              >
                <Icon name="remove" className="size-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext>
  );
}

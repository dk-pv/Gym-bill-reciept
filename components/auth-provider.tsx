'use client';

import { createContext, use, useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '@/lib/api/client';
import type { AdminUser } from '@/lib/api/types';
import { Icon } from './icon';
import { useToast } from './toast-provider';

interface AuthContextValue {
  admin: AdminUser | null;
  loading: boolean;
  openLogin: () => void;
  signOut: () => Promise<void>;
  refreshAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = use(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const toast = useToast();
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [loginOpen, setLoginOpen] = useState(false);

  const refreshAuth = useCallback(async () => {
    try {
      setAdmin(await api.me());
    } catch (e) {
      // Only clear session state when unauthenticated (401/null), never on temporary 503/network outages.
      if (e instanceof Error && 'status' in e && ((e as { status: number }).status === 503 || (e as { status: number }).status === 0)) {
        return;
      }
      setAdmin(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api.me().then(
      (user) => {
        if (!active) return;
        setAdmin(user);
        setLoading(false);
      },
      (e: unknown) => {
        if (!active) return;
        const status = e && typeof e === 'object' && 'status' in e ? (e as { status: number }).status : undefined;
        if (status !== 503 && status !== 0) {
          setAdmin(null);
        }
        setLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api.logout();
      toast.info('Signed out.');
    } finally {
      setAdmin(null);
    }
  }, [toast]);

  return (
    <AuthContext value={{ admin, loading, openLogin: () => setLoginOpen(true), signOut, refreshAuth }}>
      {children}
      {loginOpen && (
        <LoginDialog
          onSuccess={(user) => {
            setAdmin(user);
            setLoginOpen(false);
            toast.success(`Signed in as ${user.username}.`);
          }}
          onClose={() => setLoginOpen(false)}
        />
      )}
    </AuthContext>
  );
}

function LoginDialog({
  onSuccess,
  onClose,
}: {
  onSuccess: (user: AdminUser) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const id = identifier.trim();
    if (!id) return setError('Username or email is required.');
    if (!password) return setError('Password is required.');
    setBusy(true);
    setError(undefined);
    try {
      const user = await api.login(id, password);
      onSuccess(user);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="modal modal-login"
      aria-labelledby="admin-login-title"
      onClose={onClose}
      onCancel={(e) => busy && e.preventDefault()}
    >
      <form className="space-y-3.5" onSubmit={submit}>
        <div className="flex items-center justify-between gap-2 border-b border-[#EEE9DC] pb-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#51463F] text-xs font-bold tracking-wider text-[#F1F0E9]">
              BNB
            </span>
            <div className="min-w-0">
              <h2 id="admin-login-title" className="truncate text-base font-semibold text-[#302B27] sm:text-lg">
                Admin Login
              </h2>
              <p className="text-[11px] font-medium text-[#6E654E]">BAR N BOX</p>
            </div>
          </div>
          <button
            type="button"
            className="grid size-9 shrink-0 place-items-center rounded-lg text-[#6E654E] hover:bg-[#F7F5EE] hover:text-[#302B27]"
            aria-label="Close"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            <Icon name="remove" />
          </button>
        </div>

        <div>
          <label className="label" htmlFor="admin-identifier">Username or email</label>
          <input
            id="admin-identifier"
            className="input min-h-11"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            autoFocus
            value={identifier}
            onChange={(e) => {
              setIdentifier(e.target.value);
              setError(undefined);
            }}
          />
        </div>

        <div>
          <label className="label" htmlFor="admin-password">Password</label>
          <div className="relative">
            <input
              id="admin-password"
              type={showPassword ? 'text' : 'password'}
              className="input min-h-11 pr-11"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(undefined);
              }}
            />
            <button
              type="button"
              className="absolute inset-y-0 right-0 grid w-11 place-items-center text-[#6E654E] hover:text-[#302B27]"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((s) => !s)}
            >
              <Icon name={showPassword ? 'eyeOff' : 'preview'} />
            </button>
          </div>
        </div>

        {error && <p className="alert text-xs sm:text-sm" role="alert">{error}</p>}

        <div className="grid grid-cols-2 gap-2 pt-1 sm:flex sm:justify-end">
          <button
            type="button"
            className="btn min-h-11 w-full sm:w-auto"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            Cancel
          </button>
          <button type="submit" className="btn-primary min-h-11 w-full sm:w-auto" disabled={busy}>
            <Icon name="login" />
            {busy ? 'Signing in…' : 'Login'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

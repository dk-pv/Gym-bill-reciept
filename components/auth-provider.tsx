'use client';

import { createContext, use, useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '@/lib/api/client';
import type { AdminUser } from '@/lib/api/types';
import { Icon } from './icon';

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
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [loginOpen, setLoginOpen] = useState(false);

  const refreshAuth = useCallback(async () => {
    try {
      setAdmin(await api.me());
    } catch {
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
      () => {
        if (!active) return;
        setAdmin(null);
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
    } finally {
      setAdmin(null);
    }
  }, []);

  return (
    <AuthContext value={{ admin, loading, openLogin: () => setLoginOpen(true), signOut, refreshAuth }}>
      {children}
      {loginOpen && (
        <LoginDialog
          onSuccess={(user) => {
            setAdmin(user);
            setLoginOpen(false);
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
    <dialog ref={dialog} className="modal" onClose={onClose} onCancel={(e) => busy && e.preventDefault()}>
      <form className="space-y-4" onSubmit={submit}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Admin Login</h2>
          <button
            type="button"
            className="grid size-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100"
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
            className="input"
            autoComplete="username"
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
              className="input pr-10"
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
              className="absolute inset-y-0 right-0 grid w-10 place-items-center text-slate-500 hover:text-slate-800"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((s) => !s)}
            >
              <Icon name={showPassword ? 'eyeOff' : 'preview'} />
            </button>
          </div>
        </div>

        {error && <p className="alert" role="alert">{error}</p>}

        <div className="flex justify-end gap-2">
          <button type="button" className="btn" disabled={busy} onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={busy}>
            <Icon name="login" />
            {busy ? 'Signing in…' : 'Login'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import { Icon } from '@/components/icon';
import { useToast } from '@/components/toast-provider';
import { ApiError, api } from '@/lib/api/client';

function LoginReasonNotice() {
  const searchParams = useSearchParams();
  if (searchParams.get('reason') !== 'expired') return null;
  return (
    <p className="notice text-xs sm:text-sm" role="status">
      Session expired. Please sign in again.
    </p>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const toast = useToast();
  const { user, loading: authLoading, setUser } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!authLoading && user) {
      router.replace(user.role === 'ADMIN' ? '/dashboard' : '/');
    }
  }, [authLoading, user, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current || busy) return;
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) return setError('Email address is required.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return setError('Please enter a valid email address.');
    }
    if (!password) return setError('Password is required.');

    submittingRef.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await api.login(normalizedEmail, password);
      // Confirm the browser stored and sent the HttpOnly cookie before navigating,
      // preventing redirect/401 storms when strict privacy modes block cross-site cookies.
      const verified = await api.verifySession();
      if (!verified) {
        setError(
          'Your browser blocked session cookies. Allow cookies for this site or try a standard browser window.',
        );
        return;
      }
      setUser(verified);
      toast.success('Login successful.');
      router.replace(verified.role === 'ADMIN' ? '/dashboard' : '/');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          setError('Too many login attempts. Please wait and try again.');
        } else if (err.status === 0 || err.status === 503 || err.status >= 500) {
          setError('Unable to connect. Please try again.');
        } else {
          setError(err.message);
        }
      } else {
        setError('Unable to connect. Please try again.');
      }
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh w-full flex-col items-center justify-center bg-[#F1F0E9] pt-[max(2rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(2rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))]">
      <div className="w-full max-w-[24rem] space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="grid size-14 place-items-center rounded-2xl bg-[#51463F] text-lg font-bold tracking-widest text-[#F1F0E9] shadow-sm">
            BNB
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-wider text-[#302B27]">
            BAR N BOX
          </h1>
          <p className="mt-1 text-xs font-medium tracking-wide text-[#6E654E] uppercase">
            Gym Billing System
          </p>
        </div>

        <form
          className="card space-y-4 border-[#DDD6C5] p-5 shadow-sm sm:p-6"
          onSubmit={submit}
          noValidate
        >
          <div className="border-b border-[#EEE9DC] pb-3">
            <h2 className="text-lg font-semibold text-[#302B27]">Sign in</h2>
            <p className="mt-0.5 text-xs text-[#6E654E]">
              Authorized Admin and Staff accounts only.
            </p>
          </div>

          <Suspense fallback={null}>
            <LoginReasonNotice />
          </Suspense>

          <div>
            <label className="label" htmlFor="login-email">
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              className="input min-h-11"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              autoFocus
              disabled={busy}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setError(undefined);
              }}
            />
          </div>

          <div>
            <label className="label" htmlFor="login-password">
              Password
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                className="input min-h-11 pr-11"
                autoComplete="current-password"
                required
                disabled={busy}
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
                disabled={busy}
                onClick={() => setShowPassword((prev) => !prev)}
              >
                <Icon name={showPassword ? 'eyeOff' : 'preview'} />
              </button>
            </div>
          </div>

          {error && (
            <p className="alert text-xs sm:text-sm" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="btn-primary min-h-11 w-full text-sm font-semibold"
            disabled={busy || authLoading}
          >
            {busy ? (
              <>
                <Icon name="spinner" className="size-4 animate-spin" />
                <span>Signing in…</span>
              </>
            ) : (
              <>
                <Icon name="login" />
                <span>Login</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}

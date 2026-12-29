'use client';

import { useRouter } from 'next/navigation';
import { createContext, use, useCallback, useEffect, useRef, useState } from 'react';
import {
  api,
  clearClientApiState,
  consumeJustLoggedIn,
  resetAuthRefreshState,
  setUnauthorizedHandler,
} from '@/lib/api/client';
import type { AdminUser } from '@/lib/api/types';
import { perfMark, perfMeasure } from '@/lib/perf';
import { useToast } from './toast-provider';

const AUTH_CHANNEL_NAME = 'bnb-auth';

export interface AuthErrorState {
  status: number;
  message: string;
}

interface AuthContextValue {
  /** Currently signed-in user (ADMIN or STAFF), or null when unauthenticated. */
  user: AdminUser | null;
  /** Convenience reference set ONLY when the signed-in user has role === 'ADMIN'. */
  admin: AdminUser | null;
  isAdmin: boolean;
  isStaff: boolean;
  loading: boolean;
  signingOut: boolean;
  /** Non-null when initial session check failed due to 503/network outage (never 401). */
  authError: AuthErrorState | null;
  setUser: (user: AdminUser | null) => void;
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

function authOutageOf(e: unknown): AuthErrorState | null {
  if (!e || typeof e !== 'object' || !('status' in e)) return null;
  const status = (e as { status: number }).status;
  if (status !== 503 && status !== 0) return null;
  const msg =
    e instanceof Error && e.message.trim()
      ? e.message.trim()
      : 'Service temporarily unavailable. Please try again.';
  return { status, message: msg };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const toast = useToast();
  const router = useRouter();
  const [user, setUserState] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [authError, setAuthError] = useState<AuthErrorState | null>(null);
  const authEpochRef = useRef(0);
  const handlingUnauthorizedRef = useRef(false);
  const signingOutRef = useRef(false);
  const channelRef = useRef<BroadcastChannel | null>(null);

  const setUser = useCallback((next: AdminUser | null) => {
    authEpochRef.current += 1;
    if (next) {
      resetAuthRefreshState();
      handlingUnauthorizedRef.current = false;
      signingOutRef.current = false;
      setSigningOut(false);
      setAuthError(null);
    }
    setLoading(false);
    setUserState(next);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      // Collapse simultaneous 401 responses into a single session-clear and redirect.
      if (handlingUnauthorizedRef.current || signingOutRef.current) return;
      handlingUnauthorizedRef.current = true;
      authEpochRef.current += 1;
      const cookieBlocked = consumeJustLoggedIn();
      clearClientApiState();
      setAuthError(null);
      setLoading(false);
      setUserState(null);
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        router.replace(cookieBlocked ? '/login?reason=cookies' : '/login?reason=expired');
      }
    });
    return () => setUnauthorizedHandler(null);
  }, [router]);

  // Propagate logout immediately across open tabs without sharing tokens or user data.
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
    channelRef.current = channel;
    channel.onmessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.data?.type !== 'logout') return;
      authEpochRef.current += 1;
      handlingUnauthorizedRef.current = false;
      signingOutRef.current = false;
      clearClientApiState();
      setAuthError(null);
      setLoading(false);
      setSigningOut(true);
      setUserState(null);
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        toast.info('Signed out.');
        router.replace('/login');
      }
    };
    return () => {
      channelRef.current = null;
      channel.close();
    };
  }, [router, toast]);

  const refreshAuth = useCallback(async () => {
    const epoch = ++authEpochRef.current;
    setLoading(true);
    setAuthError(null);
    perfMark('auth-check-start');
    try {
      const me = await api.me();
      if (epoch !== authEpochRef.current) return;
      perfMark('auth-check-end');
      perfMeasure('session-validation', 'auth-check-start', 'auth-check-end');
      setUser(me);
    } catch (e) {
      if (epoch !== authEpochRef.current) return;
      const outage = authOutageOf(e);
      if (outage) {
        setAuthError(outage);
        setLoading(false);
        return;
      }
      setAuthError(null);
      setUserState(null);
      setLoading(false);
    }
  }, [setUser]);

  useEffect(() => {
    const epoch = ++authEpochRef.current;
    perfMark('app-init');
    perfMark('auth-check-start');
    api.me().then(
      (me) => {
        if (epoch !== authEpochRef.current) return;
        perfMark('auth-check-end');
        perfMeasure('session-validation', 'auth-check-start', 'auth-check-end');
        if (me) {
          resetAuthRefreshState();
          handlingUnauthorizedRef.current = false;
        }
        setAuthError(null);
        setUserState(me);
        setLoading(false);
      },
      (e: unknown) => {
        if (epoch !== authEpochRef.current) return;
        perfMark('auth-check-end');
        perfMeasure('session-validation', 'auth-check-start', 'auth-check-end');
        const outage = authOutageOf(e);
        if (outage) {
          setAuthError(outage);
        } else {
          setAuthError(null);
          setUserState(null);
        }
        setLoading(false);
      },
    );
  }, []);

  const openLogin = useCallback(() => {
    router.push('/login');
  }, [router]);

  const signOut = useCallback(async () => {
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    perfMark('logout-click');

    // Invalidate pending auth/data requests, clear private caches, and leave the authenticated UI immediately.
    authEpochRef.current += 1;
    handlingUnauthorizedRef.current = false;
    setAuthError(null);
    setLoading(false);
    setSigningOut(true);
    setUserState(null);

    const logoutTask = api.logout();
    try {
      channelRef.current?.postMessage({ type: 'logout' });
    } catch {
      // Ignore BroadcastChannel errors in restricted WebViews.
    }
    toast.info('Signed out.');
    router.replace('/login');
    perfMark('logout-ui-cleared');
    perfMeasure('logout-click-to-redirect', 'logout-click', 'logout-ui-cleared');

    // Complete server-side revocation in the background without ever restoring authenticated UI on failure.
    void logoutTask.then(
      () => {
        perfMark('logout-api-done');
        perfMeasure('logout-click-to-api-done', 'logout-click', 'logout-api-done');
      },
      () => {
        perfMark('logout-api-done');
      },
    ).finally(() => {
      signingOutRef.current = false;
    });
  }, [toast, router]);

  const isAdmin = user?.role === 'ADMIN';
  const isStaff = user?.role === 'STAFF';
  const admin = isAdmin ? user : null;

  return (
    <AuthContext
      value={{
        user,
        admin,
        isAdmin,
        isStaff,
        loading,
        signingOut,
        authError,
        setUser,
        openLogin,
        signOut,
        refreshAuth,
      }}
    >
      {children}
    </AuthContext>
  );
}

'use client';

import { useRouter } from 'next/navigation';
import { createContext, use, useCallback, useEffect, useRef, useState } from 'react';
import { api, resetAuthRefreshState, setUnauthorizedHandler } from '@/lib/api/client';
import type { AdminUser } from '@/lib/api/types';
import { useToast } from './toast-provider';

interface AuthContextValue {
  /** Currently signed-in user (ADMIN or STAFF), or null when unauthenticated. */
  user: AdminUser | null;
  /** Convenience reference set ONLY when the signed-in user has role === 'ADMIN'. */
  admin: AdminUser | null;
  isAdmin: boolean;
  isStaff: boolean;
  loading: boolean;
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

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const toast = useToast();
  const router = useRouter();
  const [user, setUserState] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);
  const handlingUnauthorizedRef = useRef(false);
  const signingOutRef = useRef(false);

  const setUser = useCallback((next: AdminUser | null) => {
    if (next) {
      resetAuthRefreshState();
      handlingUnauthorizedRef.current = false;
    }
    setUserState(next);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      // Collapse simultaneous 401 responses into a single session-clear and redirect.
      if (handlingUnauthorizedRef.current) return;
      handlingUnauthorizedRef.current = true;
      setUserState(null);
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        router.replace('/login?reason=expired');
      }
    });
    return () => setUnauthorizedHandler(null);
  }, [router]);

  const refreshAuth = useCallback(async () => {
    try {
      setUser(await api.me());
    } catch (e) {
      // Only clear session state when unauthenticated (401/null), never on temporary 503/network outages.
      if (
        e instanceof Error &&
        'status' in e &&
        ((e as { status: number }).status === 503 || (e as { status: number }).status === 0)
      ) {
        return;
      }
      setUserState(null);
    } finally {
      setLoading(false);
    }
  }, [setUser]);

  useEffect(() => {
    let active = true;
    api.me().then(
      (me) => {
        if (!active) return;
        setUser(me);
        setLoading(false);
      },
      (e: unknown) => {
        if (!active) return;
        const status =
          e && typeof e === 'object' && 'status' in e
            ? (e as { status: number }).status
            : undefined;
        if (status !== 503 && status !== 0) {
          setUserState(null);
        }
        setLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, [setUser]);

  const openLogin = useCallback(() => {
    router.push('/login');
  }, [router]);

  const signOut = useCallback(async () => {
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    try {
      await api.logout();
      toast.info('Signed out.');
    } catch {
      toast.info('Signed out.');
    } finally {
      handlingUnauthorizedRef.current = false;
      signingOutRef.current = false;
      setUserState(null);
      router.replace('/login');
    }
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

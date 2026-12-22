'use client';

import { useRouter } from 'next/navigation';
import { createContext, use, useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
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
  const [user, setUser] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);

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
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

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
          setUser(null);
        }
        setLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const openLogin = useCallback(() => {
    router.push('/login');
  }, [router]);

  const signOut = useCallback(async () => {
    try {
      await api.logout();
      toast.info('Signed out.');
    } finally {
      setUser(null);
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

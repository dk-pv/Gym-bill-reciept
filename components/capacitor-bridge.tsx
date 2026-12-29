'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useToast } from './toast-provider';

type CapacitorGlobal = {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
};

/**
 * Integrates native Android controls (hardware back navigation, status bar, splash screen,
 * and network connectivity alerts) when running inside Capacitor.
 * Dynamically imports @capacitor/* plugins only inside native WebViews so web browsers
 * never download native plugin bundles.
 */
export function CapacitorBridge() {
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const pathRef = useRef(pathname);

  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    const capGlobal = (window as Window & { Capacitor?: CapacitorGlobal }).Capacitor;
    if (!capGlobal?.isNativePlatform?.()) return;

    let disposed = false;
    let backHandle: { remove: () => Promise<void> } | undefined;
    let netHandle: { remove: () => Promise<void> } | undefined;

    void (async () => {
      const [{ Capacitor }, { App }, { Network }, { SplashScreen }, { StatusBar, Style }] =
        await Promise.all([
          import('@capacitor/core'),
          import('@capacitor/app'),
          import('@capacitor/network'),
          import('@capacitor/splash-screen'),
          import('@capacitor/status-bar'),
        ]);
      if (disposed || !Capacitor.isNativePlatform()) return;

      void SplashScreen.hide().catch(() => {});
      if (Capacitor.getPlatform() === 'android') {
        void StatusBar.setStyle({ style: Style.Light }).catch(() => {});
        void StatusBar.setBackgroundColor({ color: '#1e1a15' }).catch(() => {});
      }

      let wasConnected = true;

      const bh = await App.addListener('backButton', ({ canGoBack }) => {
        const openDialog = document.querySelector('dialog[open]') as HTMLDialogElement | null;
        if (openDialog) {
          openDialog.close();
          return;
        }
        if (pathRef.current !== '/' && (canGoBack || window.history.length > 1)) {
          router.back();
          return;
        }
        if (pathRef.current !== '/') {
          router.replace('/');
          return;
        }
        void App.minimizeApp().catch(() => App.exitApp());
      });
      if (disposed) {
        void bh.remove();
        return;
      }
      backHandle = bh;

      void Network.getStatus()
        .then((s) => {
          if (disposed) return;
          wasConnected = s.connected;
          if (!s.connected) {
            toast.warning('Offline. Check your internet connection.');
          }
        })
        .catch(() => {});

      const nh = await Network.addListener('networkStatusChange', (status) => {
        if (status.connected === wasConnected) return;
        wasConnected = status.connected;
        if (status.connected) {
          toast.success('Connection restored.');
        } else {
          toast.warning('Offline. Check your internet connection.');
        }
      });
      if (disposed) {
        void nh.remove();
        return;
      }
      netHandle = nh;
    })();

    return () => {
      disposed = true;
      void backHandle?.remove();
      void netHandle?.remove();
    };
  }, [router, toast]);

  return null;
}

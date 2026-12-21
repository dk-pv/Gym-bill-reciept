'use client';

import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Network } from '@capacitor/network';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useToast } from './toast-provider';

/**
 * Integrates native Android controls (hardware back navigation, status bar, splash screen,
 * and network connectivity alerts) when running inside Capacitor. Safe no-op on web.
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
    if (!Capacitor.isNativePlatform()) return;

    void SplashScreen.hide().catch(() => {});
    if (Capacitor.getPlatform() === 'android') {
      void StatusBar.setStyle({ style: Style.Light }).catch(() => {});
      void StatusBar.setBackgroundColor({ color: '#1e1a15' }).catch(() => {});
    }

    let backHandle: { remove: () => Promise<void> } | undefined;
    let netHandle: { remove: () => Promise<void> } | undefined;
    let wasConnected = true;

    void App.addListener('backButton', ({ canGoBack }) => {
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
    }).then((h) => {
      backHandle = h;
    });

    void Network.getStatus()
      .then((s) => {
        wasConnected = s.connected;
        if (!s.connected) {
          toast.warning('Offline. Check your internet connection.');
        }
      })
      .catch(() => {});

    void Network.addListener('networkStatusChange', (status) => {
      if (status.connected === wasConnected) return;
      wasConnected = status.connected;
      if (status.connected) {
        toast.success('Connection restored.');
      } else {
        toast.warning('Offline. Check your internet connection.');
      }
    }).then((h) => {
      netHandle = h;
    });

    return () => {
      void backHandle?.remove();
      void netHandle?.remove();
    };
  }, [router, toast]);

  return null;
}

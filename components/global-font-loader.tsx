'use client';

import { useEffect } from 'react';
import { API_URL, api } from '@/lib/api/client';

const MIXCASE_STYLE_ID = 'bnb-mixcase-font-face';

/**
 * Activates the licensed Mixcase webfont globally ONLY when the backend explicitly
 * confirms both file installation AND webfont licence opt-in (`ALLOW_MIXCASE_WEBFONT=true`).
 * Never loads unofficial copies or unverified OS-local fonts; safely falls back to Noto Sans.
 */
export function GlobalFontLoader() {
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    api
      .fonts({ signal: controller.signal })
      .then((info) => {
        if (!active) return;
        const enabled = info.mixcaseInstalled && info.mixcaseWebfontEnabled;
        if (!enabled) {
          delete document.documentElement.dataset.bnbMixcase;
          return;
        }
        if (!document.getElementById(MIXCASE_STYLE_ID)) {
          const style = document.createElement('style');
          style.id = MIXCASE_STYLE_ID;
          style.textContent = `@font-face{font-family:'BNB Mixcase';src:url('${API_URL}/fonts/mixcase');font-weight:400;font-style:normal;font-display:swap;}`;
          document.head.appendChild(style);
        }
        document.documentElement.dataset.bnbMixcase = '1';
      })
      .catch(() => {
        // Leave bundled SIL OFL Noto Sans stack active when offline or API is unavailable.
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  return null;
}

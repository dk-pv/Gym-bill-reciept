import type { CapacitorConfig } from '@capacitor/cli';

const PRODUCTION_APP_URL = 'https://gym-bill-reciept.vercel.app';
const rawServerUrl = process.env.CAPACITOR_SERVER_URL?.trim() || PRODUCTION_APP_URL;
const parsedUrl = new URL(rawServerUrl);
const isLocalHttp =
  parsedUrl.protocol === 'http:' &&
  /^(localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.\d+\.\d+)$/i.test(parsedUrl.hostname);

const config: CapacitorConfig = {
  appId: 'com.barnbox.billing',
  appName: 'BAR N BOX',
  webDir: 'mobile-shell',
  server: {
    url: parsedUrl.toString().replace(/\/$/, ''),
    cleartext: isLocalHttp,
    errorPath: 'offline.html',
    allowNavigation: [parsedUrl.hostname],
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 1200,
      backgroundColor: '#d8ccb4',
      showSpinner: false,
      androidScaleType: 'CENTER_CROP',
    },
    StatusBar: {
      overlaysWebView: false,
      style: 'LIGHT',
      backgroundColor: '#1e1a15',
    },
  },
};

export default config;

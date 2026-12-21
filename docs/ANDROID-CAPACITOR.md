# BAR N BOX — Android APK (Capacitor) Guide

## Architecture

The Android application packages the BAR N BOX Next.js application (`https://gym-bill-reciept.vercel.app`) inside a native Capacitor WebView shell (`com.barnbox.billing`):

- **Why hosted HTTPS rather than static export (`output: 'export'`):** The Next.js frontend uses App Router features and relies on the live NestJS API on Render (`https://gym-bill-reciept-backend.onrender.com`) + Neon PostgreSQL database. Hosting on Vercel lets staff and admins immediately receive deployed frontend updates, while the Android APK adds native launcher branding, splash screen, status bar styling, third-party WebView cookie persistence (`HttpOnly` admin sessions), hardware back-button navigation, and offline connection recovery (`mobile-shell/offline.html`).
- **Configuration files:**
  - `capacitor.config.ts` — reads `CAPACITOR_SERVER_URL` (defaults to `https://gym-bill-reciept.vercel.app`, `cleartext: false` in production)
  - `components/capacitor-bridge.tsx` — back button handling, status bar, splash screen, and network status toasts
  - `android/app/src/main/java/com/barnbox/billing/MainActivity.java` — enables `CookieManager` third-party cookies for Vercel <-> Render session auth
  - `mobile-shell/offline.html` — branded retry page displayed when offline

---

## Prerequisites Missing on Current Build Machine

As verified in this environment, **JDK and Android SDK tooling are not installed yet** (`JAVA_HOME`, `ANDROID_HOME`, `java`, `adb`, `gradle` are absent). Before compiling an APK locally on Windows, install:

1. **Java Development Kit (JDK 21 or JDK 17 — Eclipse Temurin):**
   - Set `JAVA_HOME` (e.g. `C:\Program Files\Eclipse Adoptium\jdk-21...`) and add `%JAVA_HOME%\bin` to `PATH`.
2. **Android Studio (or Android SDK Command-line Tools):**
   - Install **Android SDK Platform 35** (or compileSdk matching Capacitor), **Android SDK Build-Tools**, and **Android SDK Platform-Tools**.
   - Set `ANDROID_HOME` (e.g. `C:\Users\<user>\AppData\Local\Android\Sdk`) and add `%ANDROID_HOME%\platform-tools` to `PATH`.

---

## Syncing Capacitor Web Shell

From `gym-billing-system/`:

```bash
npm run cap:sync
```

To point a local **debug** build at a development server temporarily (e.g., Android emulator forwarding to host `10.0.2.2:3000`):

```powershell
$env:CAPACITOR_SERVER_URL="http://10.0.2.2:3000"
npm run cap:sync
Remove-Item Env:CAPACITOR_SERVER_URL
```

Always leave `CAPACITOR_SERVER_URL` unset (or set to your production HTTPS URL) before building any production APK so `localhost` is never baked into the release app.

---

## Building the Debug APK

Once JDK 17/21 and Android SDK are installed:

```powershell
cd gym-billing-system\android
.\gradlew.bat assembleDebug
```

Output path:

`gym-billing-system/android/app/build/outputs/apk/debug/app-debug.apk`

Install onto a USB-connected Android device / emulator with debugging enabled:

```powershell
adb install -r app\build\outputs\apk\debug\app-debug.apk
```

---

## Signing & Building the Release APK

**Never commit keystore files or keystore passwords into Git.**

1. Generate a private upload/release keystore outside the repository (keep backups securely):

   ```bash
   keytool -genkeypair -v -keystore barnbox-release.jks -alias barnbox -keyalg RSA -keysize 2048 -validity 10000
   ```

2. Supply signing credentials ONLY via environment variables during the build:

   ```powershell
   $env:KEYSTORE_FILE="C:\secure-keys\barnbox-release.jks"
   $env:KEY_ALIAS="barnbox"
   $env:KEYSTORE_PASSWORD="<prompted-secure-password>"
   $env:KEY_PASSWORD="<prompted-secure-password>"

   cd gym-billing-system\android
   .\gradlew.bat assembleRelease
   ```

   (`android/app/build.gradle` automatically wires `signingConfigs.release` when `KEYSTORE_FILE` is provided.)

   Signed release APK output:

   `gym-billing-system/android/app/build/outputs/apk/release/app-release.apk`

---

## Verification Checklist After Installing APK

1. App opens with BAR N BOX icon & splash screen and loads the hosted Vercel app cleanly.
2. Admin Login works and session persists across navigation (`Receipt Maker` -> `Members` -> `Saved Receipts` -> `Admin Settings`).
3. Receipt Maker previews 100 mm / 80 mm / 120 mm receipts without horizontal overflow; PDF download and WhatsApp share sheet trigger properly.
4. Hardware Back button closes open dialogs first, navigates back across pages (`Members` -> `Receipt Maker`), and minimizes on root `/`.
5. Turning off Wi-Fi/mobile data triggers offline alert and `offline.html` retry screen cleanly; reconnecting reloads automatically.

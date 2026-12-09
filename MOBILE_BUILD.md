# Mobile Installation Guide (Android APK, iOS & Offline PWA)

ShelfCare is built from one codebase that runs everywhere offline:

---

## Option 1 — Instant Offline Install on iPhone, iPad, Android & Desktop (PWA)

Once ShelfCare is hosted over HTTPS (for example on Render, Railway, Fly.io, or your own VPS):

- **iPhone / iPad (Safari)**: Open your ShelfCare URL in Safari, tap **Share** -> **Add to Home Screen** -> **Add**. It installs with its own icon, opens full-screen without browser bars, supports camera barcode scanning, and works offline.
- **Android (Chrome)**: Open your ShelfCare URL in Chrome, tap the menu -> **Install app** (or tap the install banner).
- **Windows / macOS (Chrome / Edge)**: Click the **Install** icon in the address bar.

---

## Option 2 — Build a Native Android APK (Capacitor)

### Prerequisites
- Android Studio (with Android SDK & Java 17+) installed on your machine.
- Your ShelfCare API deployed to an HTTPS URL (e.g. `https://api.yourdomain.com`).

### Steps

1. Create `client/.env.production` pointing to your live server:
   ```env
   VITE_API_URL=https://api.yourdomain.com
   ```

2. Build the web bundle and generate the native Android project:
   ```bash
   cd client
   npm run build
   npm run cap:android
   ```

3. Open in Android Studio to build or sign the `.apk`:
   ```bash
   npm run cap:open:android
   ```
   In Android Studio, select **Build -> Build Bundle(s) / APK(s) -> Build APK(s)** (or **Generate Signed Bundle / APK** for release).
   You can also build directly from the terminal inside `client/android`:
   ```bash
   ./gradlew assembleDebug
   # APK output: client/android/app/build/outputs/apk/debug/app-debug.apk
   ```

4. After future code edits, sync changes into the Android project with:
   ```bash
   npm run mobile:sync
   ```

---

## Option 3 — Build Native iOS App (Apple iPhone / iPad)

Building a native `.ipa` requires macOS with Xcode installed:

```bash
cd client
npm run build
npm run cap:ios
npm run cap:open:ios
```

In Xcode, select your Apple Developer team under **Signing & Capabilities**, add `NSCameraUsageDescription` in `Info.plist` for barcode scanning, and archive/install onto iOS devices or TestFlight.

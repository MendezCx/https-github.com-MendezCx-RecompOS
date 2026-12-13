# RecompOS v1.1 — Hybrid Android APK & PWA Project

This bundle contains the updated **Vite + React + Tailwind + Capacitor** project for **RecompOS** (`com.recompos.tracker`), now equipped with the **Quick Paste Estimate** smart parser so you can snap food photos in Gemini chat and paste the macro summary straight into the app.

---

## Option A: Build the `.apk` in the Cloud (Zero Local Android Studio Required)

1. Push `RecompOS_Android_Project_Hybrid` to a private GitHub repository (`main` branch).
2. Open the **Actions** tab on GitHub → select **Build RecompOS Android APK**.
3. Download **`RecompOS-debug-apk`** directly from the workflow artifacts onto your Android phone.

---

## Option B: Build the Android `.apk` Locally

1. Extract this ZIP and open a terminal inside `RecompOS_Android_Project_Hybrid/`:
   ```bash
   npm install
   npm run android:init
   cd android && ./gradlew assembleDebug
   ```
2. Transfer `android/app/build/outputs/apk/debug/app-debug.apk` to your Android phone and tap to install.

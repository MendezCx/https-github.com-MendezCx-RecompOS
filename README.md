# RecompOS v2.0 — personal recomp tracker (Android APK + PWA)

Vite + React + Tailwind + Capacitor. Local-first: all data lives on your phone. No accounts, ads, or subscriptions.
`com.recompos.tracker`

## What's inside

**Nutrition** — frequent foods (learned from what you log), saved meals, recipe builder, copy yesterday, protein-gap
assistant, AI photo scan, describe-a-meal (Gemini), barcode lookup (Open Food Facts), paste parser. Every AI/barcode
result goes through an editable review step, and your corrections are remembered.

**Workout** — templates (Push/Pull/Legs, editable), "last time" numbers, double-progression suggestions, rest timer
with vibration, plate calculator, PR detection against your own history, per-lift strength chart, edit any set.

**Progress** — daily check-in (weight, waist, sleep, soreness), smoothed trend weight, weekly report (optional Gemini
write-up of summary stats only), optional Recomp Score, adaptive calorie estimate (asks before changing anything),
muscle recovery guide, weekly sets per muscle group, protein calendar, private progress photos.

**Home-screen widgets (Phase 1, read-only)** — 2×2 protein and 4×2 calorie/protein dashboard, local-first, refreshed after
every successful save, deep-linked into the app. See `docs/WIDGETS.md` for how it works, its Android limits, and the device checklist.

**Export** — Google Sheet rows, CSV, full JSON backup + restore. (Photos stay on the phone and are not in backups.)

## Build the APK in the cloud (no Android Studio)
Push to a private GitHub repo → **Actions** → *Build RecompOS Android APK* → download **RecompOS-debug-apk**.

## Build locally
```
npm install
npm run android:sync
cd android && ./gradlew assembleDebug
```
`android/` is committed, so use `android:sync` (not `android:init`, which errors when the folder exists).
Install over the old APK to keep your data.

## Tests
```
npm test
```
132 JS tests + 98 plain-Java widget-core tests (`npm run test:widget-core`): logic (parser, trend, adaptive calories, progression, plates, recovery, score, food memory, backup validation, storage migration) and
the UI flows. They run in CI too, but never block the APK build.

## Gemini key
Paste your key in Nutrition (🔑). It is stored on the phone and sent only to Google in a request header.
Model ID lives in `src/gemini.js`.

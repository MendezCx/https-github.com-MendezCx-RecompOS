# RecompOS v2.0 — personal recomp tracker (Android APK + PWA)

Vite + React + Tailwind + Capacitor. Local-first: all data lives on your phone. No accounts, ads, or subscriptions.
`com.recompos.tracker`

## What's inside

**Nutrition** — frequent foods (learned from what you log), saved meals, recipe builder, copy yesterday, protein-gap
assistant, AI photo scan, describe-a-meal (Gemini), barcode lookup (Open Food Facts), paste parser. Every AI/barcode
result goes through an editable review step, and your corrections are remembered.

**Workout** — templates (Push/Pull/Legs, editable), "last time" numbers, double-progression suggestions, rest timer
with vibration, plate calculator, PR detection against your own history, per-lift strength chart, edit any set.

**Steps** — optional, off by default: counts with the phone's built-in step sensor (asks Android's Physical activity permission), saved per day, shown on the Dashboard and the 4×2 widget.

**Progress** — daily check-in (weight, waist, sleep, soreness), smoothed trend weight, weekly report (optional Gemini
write-up of summary stats only), optional Recomp Score, adaptive calorie estimate (asks before changing anything),
muscle recovery guide, weekly sets per muscle group, protein calendar, private progress photos.

**Home-screen widgets** — five widgets: 2×2 protein+calories, 4×2 dashboard (with steps, trend weight, last meal), workout companion (next template with last performance), progress/trend weight, and quick food logging with Undo that works with the app closed. Local-first, deep-linked, privacy switch. See `docs/WIDGETS.md` for how it works, the duplicate-protection design, Android limits and the device checklist.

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
631 JS tests + 504 plain-Java widget-core tests (`npm run test:widget-core`) + a 257-check native simulation (`npm run test:widget-sim`): logic (parser, trend, adaptive calories, progression, plates, recovery, score, food memory, backup validation, storage migration) and
the UI flows. They run in CI too, but never block the APK build.

## Gemini key
Paste your key in Nutrition (🔑). It is stored on the phone and sent only to Google in a request header.
Model ID lives in `src/gemini.js`.

## v2.5
Snap a meal with a note that steers Gemini (dark in-app chooser), a four-section Progress tab (Body, Training, Review, Intake), body measurements, lift records and progression, direct/indirect weekly muscle sets, a weekly recomposition review, protein check-in notifications and a backup reminder. See `docs/V2.5.md`.

## v2.6
Built to sit next to your Google Sheet: rows paste in your sheet's exact column layout (including Steps, per-exercise set numbers and the Total row), a catch-up copy for every day your sheet is missing, benchmark rows, a note on each set, your exercises in the library, and lifetime stats with an editable starting point. See `docs/V2.6.md`.

## v2.7
Import a workout from your notes app: paste text or upload screenshots, PDFs or text files, check the words, review every set, and save. Recognises your shorthand (bar weights, right/left hand, two-a-days), remembers the exercise spellings you confirm, and keeps your lifetime totals correct when you import older days. See `docs/V2.7.md`.

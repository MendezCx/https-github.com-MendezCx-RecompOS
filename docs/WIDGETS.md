# RecompOS home-screen widgets: Phase 1 (read-only)

Two widgets, both read-only: **2x2 Protein** (tap opens Nutrition) and **4x2 Dashboard** with calories and protein
(tap opens the Dashboard). Interactive logging, the workout widget and the progress widget are NOT built yet
(Phases 2 and 3).

## How it works
```
React store (the ONLY source of truth, localStorage "recompos_v3")
   | after every SUCCESSFUL save (and on startup, resume, local-date change)
   v   src/logic/widgetSnapshot.js  -> tiny snapshot {date, protein, calories, targets...}
src/widgetPublisher.js  (one send at a time, latest wins, {sessionId, seq})
   v   Capacitor plugin "WidgetBridge" (android/.../widget/WidgetBridgePlugin.java)
SharedPreferences "recompos_widget_snapshot_v1"   (disposable copy, excluded from backups)
   v   every redraw: snapshot + the PHONE'S CLOCK RIGHT NOW  -> ViewModelBuilder (plain Java, tested)
RemoteViews on the home screen
```
* The snapshot is one-way and disposable. It is rebuilt on every app launch and never written back into your data.
* It always describes the phone's real **today**, even while you browse an older day in the app.
* It is not published when a save failed, so a widget never shows data that was not stored.
* Widgets never include meal names, weight, photos or API keys. Settings > "Hide nutrition numbers on home-screen
  widgets" removes even the nutrition numbers (nothing is stored natively; widgets show "Nutrition hidden").
* Existing days, meals, sets, foods, templates and backups are untouched. The only new stored field is the setting
  `widgetHideSensitive` (additive; older backups load fine).

## Midnight, honestly
When the app is closed, a widget shows an empty new day once it redraws after midnight, using your last known targets.
Redraws are triggered by ONE inexact, non-waking alarm for the next midnight (plus system time/time-zone changes and
reboot). Android may deliver an inexact alarm up to **about an hour late**, and later under Doze or Battery Saver, so
a widget can briefly show yesterday's totals after midnight. The 4x2 widget always shows the date. Opening the app
refreshes immediately. After **Force stop** (Settings > Apps) Android cancels alarms and blocks broadcasts until you
open RecompOS again; some phone makers' battery managers behave similarly. That is platform behaviour, not a bug.
The alarm is cancelled when you remove the last RecompOS widget. `ACTION_DATE_CHANGED` and `ACTION_TIME_TICK` are not
used (not available to a closed app). No periodic polling, no exact-alarm permission.

## Tests
* `npm test`: 147 JS tests (snapshot, publisher ordering/latest-wins/retry, deep links, privacy, midnight with the app
  open, save-failure, browser no-op, crashing native bridge), time frozen so a run cannot straddle midnight.
* `npm run test:widget-core`: 98 plain-Java tests (publication gate, validation, DST/time-zone midnight maths, stale
  snapshots, view-model numbers, deep-link allowlist, alarm policy). Needs only a JDK.
* Both are blocking in GitHub Actions; the APK uploads only after they pass and Gradle compiles.

## Troubleshooting: widgets say "Open RecompOS to set up this widget"
Open the app > Dashboard > scroll to **Home-screen widgets**. Tap **Send now**, then **Check**, then **Copy**.
What the card says tells you where the chain breaks:

| Card says | Meaning | Fix |
|---|---|---|
| No "Home-screen widgets" card at all | The installed app has old web code (only the Android files were applied) | Re-extract the whole zip over the repo, rebuild |
| `ERROR: ... plugin is not implemented on android` | The native plugin is not registered (MainActivity not applied/compiled) | Check `MainActivity.java` registers `WidgetBridgePlugin` |
| `rejected by native (reason)` | Native refused the snapshot; the reason says which field | Send the text to the developer |
| `accepted, 0 widget(s) on screen` | Data arrived but native does not recognise the widgets as ours | Remove and re-add the widgets; check manifest receiver names |
| `accepted, 2 widget(s)` and `Native snapshot` is present but the widget text is unchanged | Drawing failed | Read `Native last error` |
| `Skipped: last save failed` | Storage is full or blocked, so nothing is published by design | Free space, back up from Export |
| `Last widget tap: ERROR ...` | Deep-link channel is broken (same cause as the plugin row) | As above |

## UNVERIFIED (never run on a real phone or compiled against the real Android SDK)
The Android classes in `android/app/src/main/java/com/recompos/tracker/widget/` (plugin, store, renderer, updater,
alarm scheduler, receivers, providers), the layouts and the manifest changes were type-checked only against my own
stubs of the Android/Capacitor APIs. The first real compile is your GitHub Action. Specifically unverified:
1. That Gradle compiles and the APK installs.
2. How the layouts look on a real launcher (sizes, clipping, fonts, rounded corners) and that every attribute is
   accepted inside RemoteViews (e.g. ProgressBar `progressDrawable`).
3. That `getActivity().getIntent()` is available inside the plugin's `load()` on a cold start, and the behaviour of
   `notifyListeners(..., retainUntilConsumed)` on a warm start.
4. Whether reboot needs `BOOT_COMPLETED` (added defensively, normal permission, no prompt).
5. After Android restores the app following process death, the original widget intent could navigate once more.

## Device checklist (do these on your phone)
1. Install the APK built by the Action over your current app (your data is kept). Long-press the home screen > Widgets
   > RecompOS: add both widgets. Before opening the app they should say "Open RecompOS to set up this widget".
2. Open the app. Within a second both widgets show today's protein and calories matching the Dashboard.
3. Log a meal in the app, go Home: widgets updated. Edit and delete a meal: widgets follow.
4. Browse yesterday in the app, then Home: widgets still show TODAY.
5. Tap the 2x2: the app opens on Nutrition. Tap the 4x2: Dashboard. Try with the app closed AND already open in the
   background (both must navigate).
6. Settings > "Hide nutrition numbers on home-screen widgets": widgets show "Nutrition hidden"; untick: numbers return.
7. Resize each widget; rotate the phone; turn on TalkBack and confirm each widget is read as one description.
8. Swipe the app away from recents (normal termination): widgets keep their numbers.
9. **Force stop** the app separately (Settings > Apps > RecompOS > Force stop): widgets stay as they were; note that
   they will not update at midnight until you open the app (expected).
10. Midnight: set the phone clock to 23:58, wait or set it past 00:00. The widget should switch to an empty new day
    (within about an hour in the worst case, see above) and show the new date.
11. Change the time zone in Settings: widgets redraw with the new local date.
12. Reboot: widgets still show data and the next midnight still rolls over.
13. Remove both widgets, then confirm in `adb shell dumpsys alarm | grep recompos` that no RecompOS alarm remains.
14. Settings > Apps > RecompOS > storage: "Clear data", reopen: widgets return to the uninitialized state, no crash.
15. Restore a backup in the app: widgets update to the restored day.

## Phase 3 (NOT built; design notes so nothing here blocks it)
Outbox in SharedPreferences, drained by React; each tap gets a unique action id and captures the food's values at tap
time; the meal and its applied action id are written in the SAME store write; meal id derived from the action id;
applied ids kept after a meal is deleted and pruned only after native confirms they left the outbox; backup restore
clears the outbox atomically and records a restore time; undo references the exact action and meal ids.

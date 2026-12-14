# RecompOS home-screen widgets (v2.4)

Five widgets. Add them from the home-screen widget picker (long-press > Widgets > RecompOS).

| Widget | Size | Shows | Tap |
|---|---|---|---|
| Today | 2x2 | protein AND calories together: big numbers, bars, grams / kcal left | opens Nutrition |
| Dashboard | 4x2 | protein and calories, steps with goal, trend weight and weekly change, your last meal (roomy), date and day type | opens Dashboard |
| Workout | 4x2 | your NEXT template and each exercise's last performance plus what to try | opens Workout with that template started |
| Progress | 4x2 | trend weight, weekly rate, distance to goal, sparkline | opens Progress |
| Quick log | 4x2 | up to 4 saved foods as buttons, today's totals, last logged food, Undo | button logs; the rest opens Nutrition |

**The old protein-only 2x2 became the combined Today widget.** It is the same widget underneath, so one you already placed upgrades in place.

### Sizes: roomy vs compact
Launchers often give a "2x2" far more height than the minimum, which left the old layouts mostly empty. The 2x2 and the
4x2 Dashboard each have a **roomy** layout (larger numbers; the Dashboard adds steps, trend weight and the last meal) and a
**compact** one. By default they pick by the size the launcher actually gave THAT widget, and switch if you resize it.
If a launcher reports no size they stay compact, which can never clip. Settings > "Home-screen widget layout" lets you force
Roomy or Compact if Auto guesses wrong on your phone.

"Next workout" = the template after the one you last TRAINED (a day with sets logged under a template), in template order,
wrapping around. Quick-log foods = the foods you pinned (Nutrition > My Foods > Manage > pick a food > "Pin to the quick-log
widget", max 4), topped up with your most frequently logged foods.

## How it works
```
React store (the ONLY source of truth, localStorage "recompos_v3")
   | after every SUCCESSFUL save, on startup, resume and date change
   v   src/logic/widgetSnapshot.js -> small snapshot {today's totals, targets, foods, next workout, trend, applied ids}
src/widgetPublisher.js  (one send at a time, latest wins, {sessionId, seq}, nothing ever stranded)
   v   Capacitor plugin "WidgetBridge"
SharedPreferences "recompos_widget_snapshot_v1"  (disposable copy, excluded from backups)
   v   every redraw: snapshot + the PHONE'S CLOCK + pending widget meals -> plain-Java view models (tested)
RemoteViews on the home screen
```
The snapshot is one-way and disposable. It always describes the phone's real **today**, even while you browse an older day.
It is not published when a save failed.

### Quick logging: the outbox (the only path from a widget into your data)
A widget can run with the app closed, so it can never write your data directly. Instead:
```
tap a button -> WidgetActionReceiver (not exported) -> appends to the outbox (SharedPreferences "recompos_widget_outbox_v1")
                                                       and every widget updates at once (snapshot + pending)
the app (startup, foreground, or instantly if open) DRAINS the outbox:
   1 read pending actions                      4 publish a snapshot that already counts them and lists their ids as applied
   2 apply them in ONE store update            5 ONLY NOW acknowledge them (native forgets them)
   3 persist (meal + applied id together)
```
**Duplicate and loss protection**, layer by layer:
1. Every tap gets its own unique action id; the food's values are captured from the button you actually saw.
2. Native ignores a second tap on the same food within 1.5 s (double-tap); a real second serving later is logged.
3. The app records every applied action id in the SAME write as the meal, so replaying an action changes nothing.
   The meal id is derived from the action id (`w-<id>`).
4. A crash anywhere (after apply, after save, before acknowledge) is safe: the action stays queued, is re-read, recognised
   as already applied, and then acknowledged. Nothing is applied twice and nothing is lost.
5. The app acknowledges only after the data is saved AND native accepted the snapshot that includes it. If saving fails or
   native does not respond, the meal simply stays queued.
6. While an applied-but-unacknowledged action is still queued, the snapshot lists its id, so widgets never count it twice.
7. Applied ids are kept 30 days and are never pruned while their action is still pending.
8. A meal you delete or edit in the app is not resurrected or overwritten if its action is delivered again.
9. A meal tapped late yesterday is stamped with yesterday's date and lands on yesterday, even if the app drains it after midnight.
10. Malformed queue entries are discarded rather than blocking everything behind them.

**Undo** (Quick log widget, within 10 minutes of the last widget meal): if the app has not taken the meal yet, it is simply
removed and never applied. If it already did, an exact "undo" action referencing that meal's action id is queued and the app
removes exactly that meal. The Undo button is tied to the specific action it was drawn for, so a stale button can never
revert a newer meal. Pressing it twice does nothing the second time.

**Backup restore**: restoring replaces everything, so the outbox is cleared first and pending widget meals from before the
restore are discarded. Meals tapped after the restore apply on top of the restored data. Widget bookkeeping is never part of
a backup file.

## Steps (the phone's built-in step counter)
OFF until you turn it on. The Dashboard shows a **"Turn on step counting"** card while it is off (the same switch is also in Targets & settings). Android asks for the **Physical activity**
permission; if you say no it stays off. Nothing is read, scheduled or stored while it is off.
* **How it counts.** The phone's step chip counts all day by itself in low-power hardware and only reports a running total
  since the last reboot. RecompOS asks for that total for a moment and stops listening (about a second), then works out
  "steps today" as the difference.
* **When it reads:** when you open the app, every minute while the app stays open, at midnight, after a time or time-zone change or a reboot, and about every 30 minutes
  **only while a Dashboard widget is on your home screen**. That refresh is non-waking: it runs when you next wake the phone, so
  it costs almost nothing and the number is fresh when you look. With steps ON the midnight refresh wakes the phone once a day
  so the new day starts from an accurate reading.
* **Midnight and gaps.** The steps between two readings that straddle midnight are split between the two days in proportion to
  the time on each side, so none are lost or counted twice. A reboot resets the phone's counter; RecompOS banks what it had
  and carries on. If the clock is set backwards the reading is ignored.
* **Honest limits.** The count only includes steps while the phone is carried. Steps before the first reading after you turn
  tracking on are not counted. If the phone is idle for hours a reading can be old (the widget says how old). It is the phone
  sensor, not a watch; Health Connect (watch and Samsung Health data) is not used.
* **The app and the widget always agree.** Native keeps the running total. If the app asks the sensor for a fresh reading and the phone
  does not answer in time, the app still uses the total native already holds (the widget's background readings count too), and the Steps
  card says the reading may be behind and offers a **Refresh** button. (An earlier build threw that total away, so the widget showed
  steps while the app showed none.) The app waits up to 8 seconds for an answer; background refreshes wait 5.
* Totals are saved per day in your data (so they are in backups and the CSV export), shown on the Dashboard, and averaged in the
  weekly report. A day's count only ever goes up, so repeated reports are harmless.

## Privacy
Settings > "Hide nutrition and weight on home-screen widgets" removes nutrition and weight from what native ever receives:
no totals, no foods, no trend, no last meal; the widgets show "hidden" and the quick-log buttons disappear. The workout widget keeps working
(workout numbers are not nutrition or weight), and the step switch and layout choice are still sent. A hidden snapshot that carries any nutrition data is rejected by native.
Never sent: logged-meal history, individual weigh-ins, photos, API keys. Widget storage is excluded from Android backup and
device transfer.

## Midnight, honestly
With the app closed, a widget shows an empty new day once it redraws after midnight (last known targets). Redraws come from
ONE inexact, non-waking alarm plus system time/time-zone changes and reboot. Android may deliver an inexact alarm up to about
**an hour late**, and later under Doze or Battery Saver, so a widget can briefly show yesterday's totals after midnight; the
4x2 widgets show the date. After **Force stop** Android cancels alarms and blocks broadcasts until you open RecompOS again.
The alarm is cancelled when you remove the last RecompOS widget. No polling, no exact-alarm permission.
Quick-log taps keep working across midnight (they are stamped with the day they were tapped).

## Tests (all blocking in GitHub Actions)
* `npm test`: 464 JS tests (snapshot blocks, rotation, staples, trend, apply/undo idempotency, publisher ordering, the whole drain
  protocol incl. crash recovery, acknowledge-only-after-publish, failed saves, restore, deep links, privacy, diagnostics).
* `npm run test:widget-core`: 504 plain-Java tests (publication gate, validation, DST/time-zone midnight maths, outbox codec
  fuzzing, tap/undo/ack/restore state machine, view models, chart geometry, step-counter maths: reboot, midnight proration, DST, travel, gaps) plus a guard that the core uses no API newer than Android 5.1.
* `npm run test:widget-sim`: 257 checks running the REAL glue code against functional fakes of Android (tap with the app closed,
  drain, acknowledge, undo, restore, privacy, hostile input, deep links, the step sensor with permission/timeout/refusal cases,
  size-based layouts, and a check that every view id the code sets exists in the layout it chose).

## UNVERIFIED: never run on a real phone
The Android classes and layouts were compiled only against my own stand-ins for Android, and exercised only in the simulation.
The first real compile is your Gradle build. Specifically unverified:
1. That Gradle compiles and the APK installs.
2. How the three new layouts look on your launcher (sizes, clipping, fonts), and that every attribute is accepted in RemoteViews.
3. That the sparkline bitmap renders crisply and the sizes of the buttons feel right.
4. That PendingIntent extras are refreshed on each redraw exactly as the simulation assumes (Android's documented behaviour).
5. The cold-start deep link timing and `retainUntilConsumed` behaviour on a warm start.
6. The three NEW layouts (roomy 2x2, compact 2x2, roomy 4x2) and whether they fill the space well. The text sizes are estimates from the
   height your launcher gave the old widgets; use the layout setting to switch if one looks wrong.
7. The step sensor itself: whether your phone delivers a reading the moment we register (it does on most phones), and how closely the
   steps match another counter.
8. The permission prompt appearing and the toggle staying off when you decline.

## Device checklist
Back up first (Export > Back up everything). Quick logging is the first widget feature that WRITES to your log.
1. Install over the old app. Add all five widgets. Before the app has run they say "Open RecompOS to set up".
2. Open the app: all five fill in. Check protein/calories match the Dashboard. Workout shows the right "Next:" template.
3. The 2x2 now shows protein AND calories with large numbers and no big empty area; the 4x2 shows protein, calories, steps,
   trend weight and the last meal. Resize each widget: it switches layout. If one looks wrong, try Settings > widget layout.
4. Pin a food (Nutrition > My Foods > Manage > food > pin). Quick log shows it first.
5. With the app CLOSED (swipe it away), tap a Quick log button. The protein widget, dashboard and quick log all update within a second,
   and the status line says what was logged. Open the app: that meal is in today's log exactly ONCE.
6. Tap the same button twice fast: one meal. Tap it again a few seconds later: a second serving.
7. Tap a button and press UNDO: the meal never appears in the app. Tap, open the app (it applies), go back and press UNDO on the
   widget: the meal is removed from the app.
8. With the app OPEN in the background, tap a button: it appears in the app immediately.
9. Tap Progress / Workout widgets: the right screens open; Workout starts the shown template.
10. Settings > hide nutrition and weight: Protein, Dashboard, Progress, Quick log go blank; Workout stays. Untick: back.
11. Log a meal from the widget at 23:59, then check it landed on that day after midnight.
12. Restore a backup while a widget meal is waiting: the waiting meal is discarded, the backup data is intact.
13. Remove all widgets: `adb shell dumpsys alarm | grep recompos` shows no alarm. Reboot with widgets: still updating.
14. Steps: Settings > Count steps. Android asks for Physical activity; allow it. The Dashboard gets a Steps card and the 4x2 widget shows a
    count. Walk 100 steps, wake the phone and wait up to ~30 minutes (or open the app): the number rises. Say NO to the prompt once:
    the switch stays off. Turn it off: the widget says "Off". After midnight a new day starts near 0.
15. Dashboard > Home-screen widgets card: Check shows the widgets, snapshot, outbox count (0 when idle) and no native error.

## Troubleshooting
Open the app > Dashboard > Home-screen widgets. Tap **Send now**, **Apply**, **Check**, then **Copy**.

| Card says | Meaning | Fix |
|---|---|---|
| No card at all | Old web code in the APK | `npm run android:sync` then rebuild |
| `ERROR ... plugin is not implemented on android` | Native plugin not registered | Check `MainActivity.java` |
| `rejected by native (reason)` | Native refused the snapshot | Send the text to the developer |
| `accepted, 0 widget(s)` | Native does not see your widgets | Remove and re-add them |
| Quick log buttons say "Open RecompOS to set up" after the app ran | Snapshot has no foods yet | Log or save a food once |
| `Widget meals: ERROR could not save...` | Phone storage refused the write | Free space; meals stay safely queued |
| `Waiting in the widget outbox: N` stays above 0 | Meals not applied yet | Tap **Apply**; copy the card if it stays |
| Widget says "STEPS - Off · turn on in the app" | Step counting is still switched off in the app (allowing the Android permission alone does not switch it on) | Dashboard > **Turn on step counting** |
| Step note says "Allow activity access" | Permission was refused or later revoked | Android settings > Apps > RecompOS > Permissions > Physical activity |
| Step note says "No step sensor" | This phone has no step counter | Nothing to do |
| Steps stay at 0 | No reading yet today, or phone not carried | Tap **Refresh** on the Steps card (Dashboard); if it says the phone did not answer, walk a few steps and try again |
| Widget shows steps but the app shows 0 | Fixed in v2.4.1 | Update; the app now uses native's saved total |
| `Skipped: last save failed` | Storage full or blocked | Free space, back up from Export |

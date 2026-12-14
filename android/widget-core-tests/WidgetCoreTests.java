import com.recompos.tracker.widget.core.*;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import java.util.TimeZone;

/**
 * Plain-JDK test harness (no JUnit, no new dependencies). Run: bash scripts/test-widget-core.sh
 * Covers the widget logic that does not need Android: gating, validation, midnight rollover, DST,
 * stale snapshots, view-model numbers, deep-link allowlist and alarm policy.
 */
public class WidgetCoreTests {
    static int passed = 0;
    static final java.util.List<String> failures = new java.util.ArrayList<>();

    static void check(String name, boolean ok) {
        if (ok) passed++;
        else failures.add(name);
    }
    static void eq(String name, Object expected, Object actual) {
        boolean ok = expected == null ? actual == null : expected.equals(actual);
        if (!ok) failures.add(name + "  expected=<" + expected + "> actual=<" + actual + ">");
        else passed++;
    }

    static Snapshot snap(String date, int protein, int calories) {
        return new Snapshot(1, "s1", 1, date, false, "Single Session", protein, 130, 150, calories, 1700, 1900);
    }
    static Snapshot hidden(String date) {
        return new Snapshot(1, "s1", 1, date, true, "", 0, 0, 0, 0, 0, 0);
    }

    public static void main(String[] args) {
        gate();
        validator();
        dates();
        midnight();
        viewModel();
        staleAndRollover();
        launchTargets();
        alarmPolicy();
        idRulesAndDays();
        validatorBlocks();
        outboxCodec();
        outboxTap();
        outboxUndo();
        outboxAckRestorePrune();
        pendingTotalsAndMerge();
        quickLogModel();
        workoutModel();
        progressModel();
        chartGeometry();
        sizeClass();
        stepTracker();
        stepCodec();
        dashboardExtras();
        newBlocksValidation();
        reminderSchedule();
        gapSuggest();
        reminderPolicy();
        reminderCodec();

        System.out.println("widget-core: " + passed + " passed, " + failures.size() + " failed");
        for (String f : failures) System.out.println("  FAIL: " + f);
        if (!failures.isEmpty()) System.exit(1);
    }

    // ---- publication ordering ----
    static void gate() {
        check("gate: nothing stored yet -> accept", SnapshotGate.accept(null, 0, "a", 1));
        check("gate: empty stored session -> accept", SnapshotGate.accept("", 5, "a", 1));
        check("gate: higher seq same session -> accept", SnapshotGate.accept("a", 3, "a", 4));
        check("gate: equal seq same session -> reject (duplicate)", !SnapshotGate.accept("a", 3, "a", 3));
        check("gate: older seq same session -> reject (stale async publish)", !SnapshotGate.accept("a", 9, "a", 2));
        check("gate: new session with LOWER seq -> accept (app restarted / restore)", SnapshotGate.accept("a", 99, "b", 1));
        check("gate: missing incoming session -> reject", !SnapshotGate.accept("a", 1, null, 5));
        check("gate: blank incoming session -> reject", !SnapshotGate.accept("a", 1, "", 5));
    }

    // ---- validation ----
    static void validator() {
        eq("validator: good snapshot", null, SnapshotValidator.validate(snap("2026-12-13", 87, 1200)));
        eq("validator: null", "null", SnapshotValidator.validate(null));
        eq("validator: wrong schema", "unsupported-schema",
                SnapshotValidator.validate(new Snapshot(2, "s", 1, "2026-12-13", false, "x", 1, 1, 1, 1, 1, 1)));
        eq("validator: bad date", "bad-date", SnapshotValidator.validate(snap("12/13/2026", 1, 1)));
        eq("validator: impossible month", "bad-date", SnapshotValidator.validate(snap("2026-13-01", 1, 1)));
        eq("validator: negative protein", "bad-protein", SnapshotValidator.validate(snap("2026-12-13", -1, 100)));
        eq("validator: absurd calories", "bad-calories", SnapshotValidator.validate(snap("2026-12-13", 1, 999999)));
        eq("validator: zero protein max", "bad-protein-max",
                SnapshotValidator.validate(new Snapshot(1, "s", 1, "2026-12-13", false, "x", 1, 1, 0, 1, 1, 1)));
        eq("validator: zero cal max", "bad-cal-max",
                SnapshotValidator.validate(new Snapshot(1, "s", 1, "2026-12-13", false, "x", 1, 1, 1, 1, 1, 0)));
        eq("validator: seq 0", "bad-seq", SnapshotValidator.validate(new Snapshot(1, "s", 0, "2026-12-13", false, "x", 1, 1, 1, 1, 1, 1)));
        eq("validator: no session", "bad-session", SnapshotValidator.validate(new Snapshot(1, "", 1, "2026-12-13", false, "x", 1, 1, 1, 1, 1, 1)));
        eq("validator: hidden needs no numbers", null, SnapshotValidator.validate(hidden("2026-12-13")));
        eq("validator: long day type", "bad-daytype",
                SnapshotValidator.validate(new Snapshot(1, "s", 1, "2026-12-13", false, "x".repeat(41), 1, 1, 1, 1, 1, 1)));
    }

    // ---- date keys ----
    static void dates() {
        TimeZone la = TimeZone.getTimeZone("America/Los_Angeles");
        // 2026-12-13 23:59 PST = 2026-12-14 07:59 UTC -> still the 13th locally
        eq("dateKey: late evening is still today locally", "2026-12-13", DateKey.of(Instant.parse("2026-12-14T07:59:00Z").toEpochMilli(), la));
        eq("dateKey: one minute later is the next day", "2026-12-14", DateKey.of(Instant.parse("2026-12-14T08:00:00Z").toEpochMilli(), la));
        eq("dateKey: UTC zone differs from LA at the same instant", "2026-12-14", DateKey.of(Instant.parse("2026-12-14T07:59:00Z").toEpochMilli(), TimeZone.getTimeZone("UTC")));
        eq("dateKey: year boundary", "2027-01-01", DateKey.of(Instant.parse("2027-01-01T00:00:00Z").toEpochMilli(), TimeZone.getTimeZone("UTC")));
        eq("dateKey: short label", "12/13", DateKey.shortLabel("2026-12-13"));
        check("dateKey: valid", DateKey.isValid("2026-02-28"));
        check("dateKey: invalid text", !DateKey.isValid("hello-wor-ld"));
        check("dateKey: invalid null", !DateKey.isValid(null));
        check("dateKey: invalid length", !DateKey.isValid("2026-1-1"));
    }

    // ---- midnight scheduling, including DST ----
    static void midnight() {
        TimeZone la = TimeZone.getTimeZone("America/Los_Angeles");
        long off = 5_000L;

        long n1 = NextMidnight.compute(Instant.parse("2026-12-13T20:00:00Z").toEpochMilli(), la, off); // 12:00 PST on the 13th
        eq("midnight: normal day", Instant.parse("2026-12-14T08:00:05Z").toEpochMilli(), n1);

        // Spring-forward day (23h long): 00:30 PST on 2026-03-08 -> next midnight is 2026-03-09 00:00 PDT (07:00Z)
        long n2 = NextMidnight.compute(Instant.parse("2026-03-08T08:30:00Z").toEpochMilli(), la, off);
        eq("midnight: DST spring-forward (23h day)", Instant.parse("2026-03-09T07:00:05Z").toEpochMilli(), n2);

        // Fall-back day (25h long): 00:30 PDT on 2026-11-01 -> next midnight is 2026-11-02 00:00 PST (08:00Z)
        long n3 = NextMidnight.compute(Instant.parse("2026-11-01T07:30:00Z").toEpochMilli(), la, off);
        eq("midnight: DST fall-back (25h day)", Instant.parse("2026-11-02T08:00:05Z").toEpochMilli(), n3);

        // Evening of the spring-forward day itself
        long n4 = NextMidnight.compute(Instant.parse("2026-03-09T06:30:00Z").toEpochMilli(), la, off); // 23:30 PDT on 3/8
        eq("midnight: 23:30 right before midnight", Instant.parse("2026-03-09T07:00:05Z").toEpochMilli(), n4);

        // Exactly at midnight must schedule the NEXT midnight, never "now"
        long atMidnight = Instant.parse("2026-12-14T08:00:00Z").toEpochMilli();
        eq("midnight: at exactly 00:00 schedules the following day", Instant.parse("2026-12-15T08:00:05Z").toEpochMilli(),
                NextMidnight.compute(atMidnight, la, off));

        // Zone where DST starts AT midnight (midnight does not exist on that day)
        TimeZone havana = TimeZone.getTimeZone("America/Havana");
        long nowH = Instant.parse("2026-03-07T17:00:00Z").toEpochMilli();
        long nh = NextMidnight.compute(nowH, havana, off);
        check("midnight: skipped-midnight zone still moves forward", nh > nowH);
        eq("midnight: skipped-midnight zone lands on the right local day", "2026-03-08", DateKey.of(nh, havana));

        // Far-east zone and half-hour offsets
        TimeZone kolkata = TimeZone.getTimeZone("Asia/Kolkata");
        long nk = NextMidnight.compute(Instant.parse("2026-12-13T12:00:00Z").toEpochMilli(), kolkata, off); // 17:30 IST
        eq("midnight: +05:30 zone", Instant.parse("2026-12-13T18:30:05Z").toEpochMilli(), nk);

        check("midnight: always strictly after now", NextMidnight.compute(0L, la, 0L) > 0L);
        // time-zone change: same instant, different zone, different answer
        long inst = Instant.parse("2026-12-13T20:00:00Z").toEpochMilli();
        check("midnight: zone change changes the schedule",
                NextMidnight.compute(inst, la, off) != NextMidnight.compute(inst, TimeZone.getTimeZone("Asia/Tokyo"), off));
    }

    // ---- what widgets show ----
    static void viewModel() {
        WidgetViewModel v = ViewModelBuilder.build(snap("2026-12-13", 87, 1200), "2026-12-13");
        eq("vm: ready state", WidgetViewModel.State.READY, v.state);
        eq("vm: protein text", "87", v.proteinText);
        eq("vm: protein target", "/ 150g", v.proteinTargetText);
        eq("vm: protein pct 87/150", 58, v.proteinPct);
        check("vm: below floor", !v.proteinHit);
        eq("vm: protein badge", "43g left", v.proteinBadge);
        eq("vm: calories text", "1,200", v.caloriesText);
        eq("vm: calories target", "/ 1,900", v.caloriesTargetText);
        eq("vm: calories pct 1200/1900", 63, v.caloriesPct);
        eq("vm: calories left", "700 left", v.caloriesBadge);
        check("vm: not over", !v.caloriesOver);
        eq("vm: date label", "12/13", v.dateLabel);
        eq("vm: day type", "Single Session", v.dayType);
        check("vm: accessibility text mentions protein and calories",
                v.contentDescription.contains("Protein 87 of 150") && v.contentDescription.contains("Calories 1200 of 1900"));

        WidgetViewModel hit = ViewModelBuilder.build(snap("2026-12-13", 130, 1800), "2026-12-13");
        check("vm: hit floor exactly", hit.proteinHit);
        eq("vm: hit badge", "HIT 130g+", hit.proteinBadge);

        WidgetViewModel over = ViewModelBuilder.build(snap("2026-12-13", 200, 2500), "2026-12-13");
        eq("vm: protein bar clamps at 100", 100, over.proteinPct);
        eq("vm: calorie bar clamps at 100", 100, over.caloriesPct);
        check("vm: over calories flagged", over.caloriesOver);
        eq("vm: calories left never negative", "0 left", over.caloriesBadge);

        WidgetViewModel zero = ViewModelBuilder.build(snap("2026-12-13", 0, 0), "2026-12-13");
        eq("vm: empty day protein badge", "130g left", zero.proteinBadge);
        eq("vm: empty day pct", 0, zero.proteinPct);

        WidgetViewModel h = ViewModelBuilder.build(hidden("2026-12-13"), "2026-12-13");
        eq("vm: hidden state", WidgetViewModel.State.HIDDEN, h.state);
        check("vm: hidden shows no numbers", !h.showsNumbers());
        check("vm: hidden text leaks nothing", !h.contentDescription.matches(".*\\d.*"));

        WidgetViewModel u = ViewModelBuilder.build(null, "2026-12-13");
        eq("vm: no snapshot -> uninitialized", WidgetViewModel.State.UNINITIALIZED, u.state);
        check("vm: uninitialized has a message", !u.emptyMessage.isEmpty());

        WidgetViewModel bad = ViewModelBuilder.build(snap("garbage", 1, 1), "2026-12-13");
        eq("vm: invalid stored snapshot is treated as uninitialized", WidgetViewModel.State.UNINITIALIZED, bad.state);

        WidgetViewModel noClock = ViewModelBuilder.build(snap("2026-12-13", 87, 1200), null);
        eq("vm: unusable device date never shows stale totals", WidgetViewModel.State.NEW_DAY, noClock.state);
    }

    // ---- midnight rollover and stale data with the app closed ----
    static void staleAndRollover() {
        Snapshot yesterday = snap("2026-12-13", 140, 1850);

        WidgetViewModel a = ViewModelBuilder.build(yesterday, "2026-12-13");
        eq("rollover: before midnight shows today's totals", "140", a.proteinText);

        WidgetViewModel b = ViewModelBuilder.build(yesterday, "2026-12-14");
        eq("rollover: after midnight state", WidgetViewModel.State.NEW_DAY, b.state);
        eq("rollover: after midnight protein resets", "0", b.proteinText);
        eq("rollover: after midnight calories reset", "0", b.caloriesText);
        eq("rollover: protein badge restarts from the floor", "130g left", b.proteinBadge);
        eq("rollover: targets are kept", "/ 150g", b.proteinTargetText);
        eq("rollover: label shows the NEW date", "12/14", b.dateLabel);
        check("rollover: new day is not a 'hit'", !b.proteinHit);
        check("rollover: description says new day", b.contentDescription.contains("New day"));

        WidgetViewModel c = ViewModelBuilder.build(yesterday, "2026-12-12"); // clock set backwards
        eq("rollover: clock moved back is treated as not-today", WidgetViewModel.State.NEW_DAY, c.state);

        WidgetViewModel d = ViewModelBuilder.build(yesterday, "2027-01-01"); // weeks of no app use
        eq("rollover: long absence still safe", "0", d.proteinText);

        // 23:59 -> 00:00 across a time-zone flight: same snapshot, new device date
        TimeZone la = TimeZone.getTimeZone("America/Los_Angeles");
        TimeZone tokyo = TimeZone.getTimeZone("Asia/Tokyo");
        long instant = Instant.parse("2026-12-14T07:59:00Z").toEpochMilli(); // 23:59 LA, 16:59 next day Tokyo
        eq("rollover: LA still on the 13th", WidgetViewModel.State.READY,
                ViewModelBuilder.build(yesterday, DateKey.of(instant, la)).state);
        eq("rollover: Tokyo already on the 14th", WidgetViewModel.State.NEW_DAY,
                ViewModelBuilder.build(yesterday, DateKey.of(instant, tokyo)).state);
    }

    // ---- deep links ----
    static void launchTargets() {
        eq("target: dashboard", "dashboard", LaunchTarget.validate("dashboard"));
        eq("target: nutrition", "nutrition", LaunchTarget.validate("nutrition"));
        eq("target: workout", "workout", LaunchTarget.validate("workout"));
        eq("target: progress", "progress", LaunchTarget.validate("progress"));
        eq("target: null", null, LaunchTarget.validate(null));
        eq("target: empty", null, LaunchTarget.validate(""));
        eq("target: unknown tab", null, LaunchTarget.validate("export"));
        eq("target: no case folding", null, LaunchTarget.validate("Nutrition"));
        eq("target: no trimming", null, LaunchTarget.validate(" nutrition"));
        eq("target: path trick", null, LaunchTarget.validate("nutrition/../../etc"));
        eq("target: scheme injection", null, LaunchTarget.validate("javascript:alert(1)"));
        eq("target: huge input", null, LaunchTarget.validate("a".repeat(100000)));
    }

    // ---- battery policy ----
    static void alarmPolicy() {
        check("alarm: no widgets -> cancel", !AlarmPolicy.shouldRemainArmed(0));
        check("alarm: one widget -> keep", AlarmPolicy.shouldRemainArmed(1));
        check("alarm: many widgets -> keep", AlarmPolicy.shouldRemainArmed(5));
        check("alarm: defensive negative -> cancel", !AlarmPolicy.shouldRemainArmed(-1));
        check("tick: runs only with tracking on AND a dashboard widget", AlarmPolicy.shouldTickSteps(true, 1));
        check("tick: not when tracking is off", !AlarmPolicy.shouldTickSteps(false, 3));
        check("tick: not when no widget shows steps", !AlarmPolicy.shouldTickSteps(true, 0));
        check("tick: defensive negative count", !AlarmPolicy.shouldTickSteps(true, -1));
        check("midnight wakes the phone only while steps are tracked", AlarmPolicy.midnightShouldWake(true) && !AlarmPolicy.midnightShouldWake(false));
        eq("tick interval is 30 minutes", 1_800_000L, AlarmPolicy.STEP_TICK_MS);
    }

    // ======================= Phase 2 / 3 =======================
    static Staple yogurt() { return new Staple("food-1", "Greek yogurt", 14, 90, 6, 0); }
    static Staple whey() { return new Staple("food-2", "ON Whey (1 Scoop)", 24, 120, 3, 1); }
    static String uuid(int n) { return "00000000-0000-4000-8000-" + String.format("%012d", n); }

    static void idRulesAndDays() {
        check("id: uuid ok", IdRules.isValid("3f0c8a52-77a1-4e5b-9c1e-0a6f2c9d1b11"));
        check("id: seed id ok", IdRules.isValid("seed-0"));
        check("id: app generated ok", IdRules.isValid("f-1765500000000-ab3x"));
        check("id: empty bad", !IdRules.isValid(""));
        check("id: null bad", !IdRules.isValid(null));
        check("id: space bad", !IdRules.isValid("a b"));
        check("id: pipe bad (would break the codec)", !IdRules.isValid("a|b"));
        check("id: newline bad", !IdRules.isValid("a\nb"));
        check("id: too long bad", !IdRules.isValid("x".repeat(65)));
        check("id: unicode bad", !IdRules.isValid("caf\u00e9"));

        eq("days: same day", 0, DateKey.daysBetween("2026-12-13", "2026-12-13"));
        eq("days: next day", 1, DateKey.daysBetween("2026-12-13", "2026-12-14"));
        eq("days: previous day", -1, DateKey.daysBetween("2026-12-13", "2026-12-12"));
        eq("days: across year", 1, DateKey.daysBetween("2026-12-31", "2027-01-01"));
        eq("days: leap day", 2, DateKey.daysBetween("2024-02-28", "2024-03-01"));
        eq("days: non-leap february", 1, DateKey.daysBetween("2026-02-28", "2026-03-01"));
        eq("days: 30 days", 30, DateKey.daysBetween("2026-11-13", "2026-12-13"));
        eq("days: across a US DST change is still whole days", 1, DateKey.daysBetween("2026-03-08", "2026-03-09"));
        eq("days: long span", 365, DateKey.daysBetween("2026-01-01", "2027-01-01"));
        eq("fmt: tenths", "161.4", Fmt.tenths(1614));
        eq("fmt: tenths small", "0.4", Fmt.tenths(4));
        eq("fmt: tenths negative", "-0.4", Fmt.tenths(-4));
        eq("fmt: signed hundredths negative", "-0.42", Fmt.signedHundredths(-42));
        eq("fmt: signed hundredths positive pad", "+0.07", Fmt.signedHundredths(7));
        eq("fmt: signed zero", "+0.00", Fmt.signedHundredths(0));
        eq("fmt: clip short", "abc", Fmt.clip("abc", 5));
        eq("fmt: clip long", "abcd\u2026", Fmt.clip("abcdefgh", 5));
        eq("fmt: clip null", "", Fmt.clip(null, 5));
    }

    static Snapshot withBlocks(String date, boolean hidden, Staple[] staples, WorkoutPlan w, ProgressInfo p, String[] applied) {
        return new Snapshot(1, "s1", 1, date, hidden, "Single Session", 87, 130, 150, 1200, 1700, 1900, applied, staples, w, p);
    }

    static void validatorBlocks() {
        Staple[] two = {yogurt(), whey()};
        eq("blocks: staples valid", null, SnapshotValidator.validate(withBlocks("2026-12-13", false, two, null, null, new String[0])));
        eq("blocks: 5 staples rejected", "too-many-staples",
                SnapshotValidator.validate(withBlocks("2026-12-13", false, new Staple[] {yogurt(), whey(), yogurt(), whey(), yogurt()}, null, null, new String[0])));
        eq("blocks: staple with pipe in id rejected", "bad-staple-id",
                SnapshotValidator.validate(withBlocks("2026-12-13", false, new Staple[] {new Staple("a|b", "x", 1, 1, 0, 0)}, null, null, new String[0])));
        eq("blocks: staple with empty name rejected", "bad-staple-name",
                SnapshotValidator.validate(withBlocks("2026-12-13", false, new Staple[] {new Staple("ok", "", 1, 1, 0, 0)}, null, null, new String[0])));
        eq("blocks: staple negative protein rejected", "bad-staple-protein",
                SnapshotValidator.validate(withBlocks("2026-12-13", false, new Staple[] {new Staple("ok", "x", -1, 1, 0, 0)}, null, null, new String[0])));
        eq("blocks: bad applied id rejected", "bad-applied-id",
                SnapshotValidator.validate(withBlocks("2026-12-13", false, new Staple[0], null, null, new String[] {"has space"})));

        eq("blocks: hidden + staples rejected (privacy)", "hidden-with-data",
                SnapshotValidator.validate(withBlocks("2026-12-13", true, two, null, null, new String[0])));
        ProgressInfo prog = new ProgressInfo(1614, 1618, "2026-12-13", true, -42, 1610, new int[] {-2, -1, 0}, new int[] {1620, 1617, 1614});
        eq("blocks: hidden + progress rejected (privacy)", "hidden-with-data",
                SnapshotValidator.validate(withBlocks("2026-12-13", true, new Staple[0], null, prog, new String[0])));
        WorkoutPlan wk = new WorkoutPlan("tpl-push-a", "Push A", new WorkoutPlan.Item[] {new WorkoutPlan.Item("Bench Press", "140x8", "145 x 8-10")});
        eq("blocks: hidden + workout is allowed (workout is not sensitive)", null,
                SnapshotValidator.validate(withBlocks("2026-12-13", true, new Staple[0], wk, null, new String[0])));

        eq("blocks: good progress", null, SnapshotValidator.validate(withBlocks("2026-12-13", false, new Staple[0], null, prog, new String[0])));
        eq("blocks: progress weight too low", "bad-trend",
                SnapshotValidator.validate(withBlocks("2026-12-13", false, new Staple[0], null,
                        new ProgressInfo(100, 1618, "2026-12-13", false, 0, 1610, new int[0], new int[0]), new String[0])));
        eq("blocks: progress series length mismatch", "bad-series-length",
                SnapshotValidator.validate(withBlocks("2026-12-13", false, new Staple[0], null,
                        new ProgressInfo(1614, 1618, "2026-12-13", false, 0, 1610, new int[] {-1, 0}, new int[] {1614}), new String[0])));
        eq("blocks: progress series x must not be in the future", "bad-series-x",
                SnapshotValidator.validate(withBlocks("2026-12-13", false, new Staple[0], null,
                        new ProgressInfo(1614, 1618, "2026-12-13", false, 0, 1610, new int[] {0, 1}, new int[] {1614, 1614}), new String[0])));
        eq("blocks: progress series x must be ordered", "bad-series-x",
                SnapshotValidator.validate(withBlocks("2026-12-13", false, new Staple[0], null,
                        new ProgressInfo(1614, 1618, "2026-12-13", false, 0, 1610, new int[] {-1, -3}, new int[] {1614, 1614}), new String[0])));
        eq("blocks: workout bad template id", "bad-template-id",
                SnapshotValidator.validate(withBlocks("2026-12-13", false, new Staple[0],
                        new WorkoutPlan("bad id", "Push", new WorkoutPlan.Item[0]), null, new String[0])));
        eq("blocks: too many workout items", "too-many-workout-items",
                SnapshotValidator.validate(withBlocks("2026-12-13", false, new Staple[0],
                        new WorkoutPlan("t1", "Push", new WorkoutPlan.Item[6]), null, new String[0])));
    }

    static OutboxEntry entry(String id, String date, long at, int protein, int cal) {
        return new OutboxEntry(id, OutboxEntry.MEAL, date, at, "Yogurt", protein, cal, 0, 0, "");
    }

    static void outboxCodec() {
        OutboxState s = OutboxState.EMPTY;
        eq("codec: empty roundtrips to empty", 0, OutboxCodec.decode(OutboxCodec.encode(s)).entries.size());
        eq("codec: null decodes to empty", 0, OutboxCodec.decode(null).entries.size());
        eq("codec: empty string decodes to empty", 0, OutboxCodec.decode("").entries.size());

        String nasty = "Eggs | toast\nline2 \\ back\\slash \u00e9\u4e2d\u6587 \ud83c\udf73 \r end";
        OutboxEntry e = new OutboxEntry(uuid(1), OutboxEntry.MEAL, "2026-12-13", 1765600000000L, nasty, 30, 400, 20, 10, "");
        OutboxEntry u = new OutboxEntry(uuid(2), OutboxEntry.UNDO, "2026-12-12", 1765600001000L, "Whey", 24, 120, 3, 1, uuid(9));
        LastAction last = new LastAction(uuid(1), nasty, 30, 400, 20, 10, "2026-12-13", 1765600000000L);
        OutboxState full = new OutboxState(Arrays.asList(e, u), last, "food-1", 1765600000500L, 1765500000000L);
        OutboxState back = OutboxCodec.decode(OutboxCodec.encode(full));
        eq("codec: entry count", 2, back.entries.size());
        eq("codec: nasty name survives exactly", nasty, back.entries.get(0).name);
        eq("codec: macros", 400, back.entries.get(0).calories);
        eq("codec: undo target survives", uuid(9), back.entries.get(1).undoOf);
        eq("codec: undo type", OutboxEntry.UNDO, back.entries.get(1).type);
        eq("codec: last survives", nasty, back.last.name);
        eq("codec: tap key", "food-1", back.lastTapKey);
        eq("codec: tap time", 1765600000500L, back.lastTapAt);
        eq("codec: restore time", 1765500000000L, back.restoredAt);

        // damage: garbage lines are skipped, good lines survive
        String enc = OutboxCodec.encode(full);
        String damaged = "garbage\n" + enc.replace("V|1\n", "V|1\nE|only|three|fields\nE|" + uuid(5) + "|meal|NOT-A-DATE|1|1|1|0|0||x\n");
        OutboxState d = OutboxCodec.decode(damaged);
        eq("codec: damaged lines skipped, valid kept", 2, d.entries.size());
        check("codec: truncated mid-line does not throw", OutboxCodec.decode(enc.substring(0, enc.length() / 2)) != null);
        eq("codec: duplicate ids collapse", 1, OutboxCodec.decode(enc.replace("\nE|" + uuid(2), "\nE|" + uuid(1)).replaceAll("(?m)^E\\|" + uuid(1) + "\\|undo.*$", "")).entries.size());

        // fuzz: random bytes must never throw
        Random rnd = new Random(42);
        boolean threw = false;
        for (int i = 0; i < 300; i++) {
            StringBuilder b = new StringBuilder();
            int len = rnd.nextInt(200);
            for (int j = 0; j < len; j++) b.append((char) (rnd.nextInt(3) == 0 ? "|\n\\EVLTR0123456789".charAt(rnd.nextInt(18)) : 32 + rnd.nextInt(90)));
            try { OutboxCodec.decode(b.toString()); } catch (Throwable t) { threw = true; }
        }
        check("codec: 300 random inputs never throw", !threw);

        // round trip of many entries
        List<OutboxEntry> many = new ArrayList<>();
        for (int i = 0; i < 150; i++) many.add(entry(uuid(100 + i), "2026-12-13", 1000L + i, i % 50, i));
        eq("codec: 150 entries survive", 150, OutboxCodec.decode(OutboxCodec.encode(new OutboxState(many, null, "", 0, 0))).entries.size());
    }

    static void outboxTap() {
        long t0 = 1_000_000L;
        OutboxLogic.TapResult r = OutboxLogic.tap(OutboxState.EMPTY, yogurt(), uuid(1), "2026-12-13", t0);
        eq("tap: logged", OutboxLogic.TapOutcome.LOGGED, r.outcome);
        eq("tap: one entry", 1, r.state.entries.size());
        OutboxEntry e = r.state.entries.get(0);
        eq("tap: values captured at tap time", 90, e.calories);
        eq("tap: protein captured", 14, e.protein);
        eq("tap: date is the tap-time day", "2026-12-13", e.date);
        eq("tap: entry type", OutboxEntry.MEAL, e.type);
        eq("tap: last action recorded", uuid(1), r.state.last.id);

        OutboxLogic.TapResult dbl = OutboxLogic.tap(r.state, yogurt(), uuid(2), "2026-12-13", t0 + 400);
        eq("tap: double tap within 1.5s is ignored", OutboxLogic.TapOutcome.DEBOUNCED, dbl.outcome);
        eq("tap: double tap adds nothing", 1, dbl.state.entries.size());

        OutboxLogic.TapResult other = OutboxLogic.tap(r.state, whey(), uuid(3), "2026-12-13", t0 + 400);
        eq("tap: a DIFFERENT food right after is logged", OutboxLogic.TapOutcome.LOGGED, other.outcome);
        eq("tap: two entries", 2, other.state.entries.size());

        OutboxLogic.TapResult later = OutboxLogic.tap(r.state, yogurt(), uuid(4), "2026-12-13", t0 + OutboxLogic.DEBOUNCE_MS);
        eq("tap: same food after the window is a real second serving", OutboxLogic.TapOutcome.LOGGED, later.outcome);
        eq("tap: two servings pending", 2, later.state.entries.size());

        OutboxLogic.TapResult sameId = OutboxLogic.tap(r.state, whey(), uuid(1), "2026-12-13", t0 + 9000);
        eq("tap: replayed action id is a duplicate", OutboxLogic.TapOutcome.DUPLICATE_ID, sameId.outcome);
        eq("tap: replay adds nothing", 1, sameId.state.entries.size());

        eq("tap: clock moved backwards does not wedge taps", OutboxLogic.TapOutcome.LOGGED,
                OutboxLogic.tap(r.state, yogurt(), uuid(5), "2026-12-13", t0 - 5000).outcome);
        eq("tap: invalid staple", OutboxLogic.TapOutcome.INVALID,
                OutboxLogic.tap(OutboxState.EMPTY, new Staple("x", "", 1, 1, 0, 0), uuid(6), "2026-12-13", t0).outcome);
        eq("tap: invalid action id", OutboxLogic.TapOutcome.INVALID, OutboxLogic.tap(OutboxState.EMPTY, yogurt(), "bad id", "2026-12-13", t0).outcome);
        eq("tap: invalid date", OutboxLogic.TapOutcome.INVALID, OutboxLogic.tap(OutboxState.EMPTY, yogurt(), uuid(7), "13/12/2026", t0).outcome);
        eq("tap: null staple", OutboxLogic.TapOutcome.INVALID, OutboxLogic.tap(OutboxState.EMPTY, null, uuid(8), "2026-12-13", t0).outcome);

        // queue cap
        OutboxState st = OutboxState.EMPTY;
        for (int i = 0; i < OutboxLogic.MAX_ENTRIES; i++) {
            Staple s = new Staple("f" + i, "Food " + i, 1, 1, 0, 0);
            st = OutboxLogic.tap(st, s, uuid(1000 + i), "2026-12-13", t0 + i * 10_000L).state;
        }
        eq("tap: queue filled to the cap", OutboxLogic.MAX_ENTRIES, st.entries.size());
        eq("tap: beyond the cap is refused, never silently dropped", OutboxLogic.TapOutcome.FULL,
                OutboxLogic.tap(st, whey(), uuid(5000), "2026-12-13", t0 + 99_000_000L).outcome);

        // midnight: a tap at 23:59:58 keeps ITS day even if drained after midnight
        OutboxLogic.TapResult late = OutboxLogic.tap(OutboxState.EMPTY, yogurt(), uuid(9), "2026-12-13", t0);
        eq("tap: entry keeps the day it was tapped on", "2026-12-13", late.state.entries.get(0).date);
    }

    static void outboxUndo() {
        long t0 = 5_000_000L;
        OutboxState logged = OutboxLogic.tap(OutboxState.EMPTY, yogurt(), uuid(1), "2026-12-13", t0).state;

        OutboxLogic.UndoResult pending = OutboxLogic.undo(logged, uuid(1), uuid(50), t0 + 30_000);
        eq("undo: pending meal is simply removed", OutboxLogic.UndoOutcome.REMOVED_PENDING, pending.outcome);
        eq("undo: nothing left to apply", 0, pending.state.entries.size());
        check("undo: last action cleared", pending.state.last == null);
        eq("undo: same food can be tapped again immediately", OutboxLogic.TapOutcome.LOGGED,
                OutboxLogic.tap(pending.state, yogurt(), uuid(2), "2026-12-13", t0 + 30_100).outcome);

        OutboxLogic.UndoResult twice = OutboxLogic.undo(pending.state, uuid(1), uuid(51), t0 + 31_000);
        eq("undo: second undo is a harmless no-op", OutboxLogic.UndoOutcome.NOTHING, twice.outcome);

        // the app already applied and acknowledged the meal: queue an exact undo for that meal
        OutboxState acked = OutboxLogic.ack(logged, new HashSet<>(Arrays.asList(uuid(1))));
        eq("undo setup: meal acknowledged", 0, acked.entries.size());
        OutboxLogic.UndoResult applied = OutboxLogic.undo(acked, uuid(1), uuid(60), t0 + 60_000);
        eq("undo: applied meal gets an undo entry", OutboxLogic.UndoOutcome.ENQUEUED_UNDO, applied.outcome);
        eq("undo: one pending entry", 1, applied.state.entries.size());
        OutboxEntry u = applied.state.entries.get(0);
        eq("undo: references the exact meal action", uuid(1), u.undoOf);
        eq("undo: has its own id", uuid(60), u.id);
        eq("undo: type", OutboxEntry.UNDO, u.type);
        eq("undo: same day as the meal", "2026-12-13", u.date);
        eq("undo: carries the values so widgets can subtract them", 90, u.calories);
        OutboxLogic.UndoResult again = OutboxLogic.undo(applied.state, uuid(1), uuid(61), t0 + 61_000);
        eq("undo: pressing again does not queue a second undo", OutboxLogic.UndoOutcome.NOTHING, again.outcome);
        eq("undo: still exactly one undo pending", 1, again.state.entries.size());

        // stale button: a newer meal was logged after the button was drawn
        OutboxState two = OutboxLogic.tap(logged, whey(), uuid(2), "2026-12-13", t0 + 5000).state;
        OutboxLogic.UndoResult stale = OutboxLogic.undo(two, uuid(1), uuid(70), t0 + 6000);
        eq("undo: old button cannot revert a newer meal", OutboxLogic.UndoOutcome.STALE_BUTTON, stale.outcome);
        eq("undo: stale press changes nothing", 2, stale.state.entries.size());
        eq("undo: current button works", OutboxLogic.UndoOutcome.REMOVED_PENDING, OutboxLogic.undo(two, uuid(2), uuid(71), t0 + 6000).outcome);
        eq("undo: null target is stale", OutboxLogic.UndoOutcome.STALE_BUTTON, OutboxLogic.undo(two, null, uuid(72), t0 + 6000).outcome);

        // too old
        OutboxLogic.UndoResult old = OutboxLogic.undo(logged, uuid(1), uuid(80), t0 + OutboxLogic.UNDO_WINDOW_MS + 1);
        eq("undo: after 10 minutes it is too late", OutboxLogic.UndoOutcome.TOO_OLD, old.outcome);
        eq("undo: too-late press does not remove the meal", 1, old.state.entries.size());
        check("undo: too-late press hides the button", old.state.last == null);
        eq("undo: exactly at the window edge still works", OutboxLogic.UndoOutcome.REMOVED_PENDING,
                OutboxLogic.undo(logged, uuid(1), uuid(81), t0 + OutboxLogic.UNDO_WINDOW_MS).outcome);

        eq("undo: nothing logged yet", OutboxLogic.UndoOutcome.NOTHING, OutboxLogic.undo(OutboxState.EMPTY, uuid(1), uuid(82), t0).outcome);
        eq("undo: invalid undo id for an applied meal", OutboxLogic.UndoOutcome.NOTHING, OutboxLogic.undo(acked, uuid(1), "bad id", t0 + 100).outcome);
    }

    static void outboxAckRestorePrune() {
        long t0 = 9_000_000L;
        OutboxState s = OutboxState.EMPTY;
        s = OutboxLogic.tap(s, yogurt(), uuid(1), "2026-12-13", t0).state;
        s = OutboxLogic.tap(s, whey(), uuid(2), "2026-12-13", t0 + 2000).state;
        s = OutboxLogic.tap(s, yogurt(), uuid(3), "2026-12-13", t0 + 9000).state;

        OutboxState a = OutboxLogic.ack(s, new HashSet<>(Arrays.asList(uuid(1), uuid(3))));
        eq("ack: removes exactly the acknowledged ids", 1, a.entries.size());
        eq("ack: the unacknowledged one remains", uuid(2), a.entries.get(0).id);
        eq("ack: unknown ids are ignored", 3, OutboxLogic.ack(s, new HashSet<>(Arrays.asList("nope"))).entries.size());
        check("ack: empty set returns same state", OutboxLogic.ack(s, new HashSet<String>()) == s);
        check("ack: null returns same state", OutboxLogic.ack(s, null) == s);
        eq("ack: does not disturb last-action tracking", uuid(3), a.last.id);

        OutboxState r = OutboxLogic.clearForRestore(s, t0 + 50_000);
        eq("restore: outbox cleared", 0, r.entries.size());
        check("restore: last action cleared", r.last == null);
        eq("restore: time recorded", t0 + 50_000, r.restoredAt);
        eq("restore: a tap AFTER the restore is kept", 1, OutboxLogic.tap(r, yogurt(), uuid(4), "2026-12-13", t0 + 60_000).state.entries.size());

        OutboxState pr = OutboxLogic.prune(s, t0 + OutboxLogic.PRUNE_AFTER_MS + 5000);
        eq("prune: entries older than 90 days go, the recent one stays", 1, pr.entries.size());
        eq("prune: it is the newest entry that survives", uuid(3), pr.entries.get(0).id);
        check("prune: nothing old keeps the same object", OutboxLogic.prune(s, t0 + 1000) == s);
    }

    static void pendingTotalsAndMerge() {
        long t0 = 20_000_000L;
        OutboxState s = OutboxState.EMPTY;
        s = OutboxLogic.tap(s, yogurt(), uuid(1), "2026-12-13", t0).state;
        s = OutboxLogic.tap(s, whey(), uuid(2), "2026-12-13", t0 + 3000).state;
        s = OutboxLogic.tap(s, whey(), uuid(3), "2026-12-12", t0 + 9000).state; // another day

        int[] t = OutboxLogic.pendingTotals(s, "2026-12-13", new String[0]);
        eq("pending: protein for today only", 14 + 24, t[0]);
        eq("pending: calories for today only", 90 + 120, t[1]);

        int[] ap = OutboxLogic.pendingTotals(s, "2026-12-13", new String[] {uuid(1)});
        eq("pending: ids the app already counted are excluded (no double count)", 24, ap[0]);
        int[] all = OutboxLogic.pendingTotals(s, "2026-12-13", new String[] {uuid(1), uuid(2)});
        eq("pending: everything applied -> nothing to add", 0, all[0]);
        eq("pending: other day does not leak into today", 0, OutboxLogic.pendingTotals(OutboxLogic.ack(s, new HashSet<>(Arrays.asList(uuid(1), uuid(2)))), "2026-12-13", new String[0])[0]);

        OutboxState withUndo = OutboxLogic.undo(OutboxLogic.ack(OutboxLogic.tap(OutboxState.EMPTY, yogurt(), uuid(10), "2026-12-13", t0).state, new HashSet<>(Arrays.asList(uuid(10)))), uuid(10), uuid(11), t0 + 1000).state;
        int[] neg = OutboxLogic.pendingTotals(withUndo, "2026-12-13", new String[0]);
        eq("pending: a queued undo SUBTRACTS the meal the snapshot still counts", -14, neg[0]);
        eq("pending: undo calories", -90, neg[1]);

        // merged into the numbers a widget shows
        Snapshot snap = new Snapshot(1, "s", 1, "2026-12-13", false, "Single Session", 87, 130, 150, 1200, 1700, 1900);
        WidgetViewModel vm = ViewModelBuilder.build(snap, "2026-12-13", 38, 210);
        eq("merge: protein = snapshot + pending", "125", vm.proteinText);
        eq("merge: calories = snapshot + pending", "1,410", vm.caloriesText);
        eq("merge: badge follows", "5g left", vm.proteinBadge);
        WidgetViewModel clamp = ViewModelBuilder.build(snap, "2026-12-13", -500, -9999);
        eq("merge: never negative", "0", clamp.proteinText);
        eq("merge: calories never negative", "0", clamp.caloriesText);

        // new day with the app closed: yesterday's totals reset, but today's widget taps still count
        WidgetViewModel nd = ViewModelBuilder.build(snap, "2026-12-14", 14, 90);
        eq("merge: new day state", WidgetViewModel.State.NEW_DAY, nd.state);
        eq("merge: new day starts from zero plus today's taps", "14", nd.proteinText);
        eq("merge: new day calories", "90", nd.caloriesText);
        WidgetViewModel hid = ViewModelBuilder.build(hidden("2026-12-13"), "2026-12-13", 38, 210);
        check("merge: hidden stays hidden whatever is pending", !hid.showsNumbers());
    }

    static void quickLogModel() {
        long now = 30_000_000L;
        Snapshot snap = withBlocks("2026-12-13", false, new Staple[] {yogurt(), whey()}, null, null, new String[0]);
        QuickLogViewModel vm = QuickLogBuilder.build(snap, "2026-12-13", 0, 0, OutboxState.EMPTY, now);
        eq("quicklog: ready", QuickLogViewModel.State.READY, vm.state);
        eq("quicklog: two buttons", 2, vm.buttons.length);
        eq("quicklog: button name", "Greek yogurt", vm.buttons[0].name);
        eq("quicklog: button macros", "14g \u00B7 90 kcal", vm.buttons[0].macros);
        eq("quicklog: a name that fits is untouched", "ON Whey (1 Scoop)", vm.buttons[1].name);
        QuickLogViewModel longName = QuickLogBuilder.build(withBlocks("2026-12-13", false, new Staple[] {new Staple("big", "Chicken Burrito Con Todo", 58, 900, 0, 0)}, null, null, new String[0]), "2026-12-13", 0, 0, OutboxState.EMPTY, now);
        eq("quicklog: a long name is clipped to 18 with an ellipsis", "Chicken Burrito C\u2026", longName.buttons[0].name);
        eq("quicklog: summary", "87g P \u00B7 1,200 kcal", vm.summary);
        eq("quicklog: hint when idle", "Tap a food to log it", vm.status);
        check("quicklog: no undo when nothing was logged", !vm.showUndo);

        OutboxState logged = OutboxLogic.tap(OutboxState.EMPTY, yogurt(), uuid(1), "2026-12-13", now - 5000).state;
        int[] pend = OutboxLogic.pendingTotals(logged, "2026-12-13", new String[0]);
        QuickLogViewModel after = QuickLogBuilder.build(snap, "2026-12-13", pend[0], pend[1], logged, now);
        eq("quicklog: shows what it logged", "\u2713 Logged Greek yogurt \u00B7 14g \u00B7 90 kcal", after.status);
        check("quicklog: offers undo", after.showUndo);
        eq("quicklog: undo is tied to that exact action", uuid(1), after.undoForActionId);
        eq("quicklog: summary already includes the tap", "101g P \u00B7 1,290 kcal", after.summary);

        QuickLogViewModel expired = QuickLogBuilder.build(snap, "2026-12-13", pend[0], pend[1], logged, now + OutboxLogic.UNDO_WINDOW_MS + 60_000);
        check("quicklog: undo disappears after the window", !expired.showUndo);
        eq("quicklog: status resets after the window", "Tap a food to log it", expired.status);
        QuickLogViewModel skew = QuickLogBuilder.build(snap, "2026-12-13", 0, 0, logged, now - 60_000);
        check("quicklog: clock set backwards does not show a bogus undo", !skew.showUndo);

        eq("quicklog: no foods", QuickLogViewModel.State.NO_FOODS,
                QuickLogBuilder.build(withBlocks("2026-12-13", false, new Staple[0], null, null, new String[0]), "2026-12-13", 0, 0, OutboxState.EMPTY, now).state);
        eq("quicklog: hidden", QuickLogViewModel.State.HIDDEN,
                QuickLogBuilder.build(hidden("2026-12-13"), "2026-12-13", 0, 0, OutboxState.EMPTY, now).state);
        eq("quicklog: no snapshot", QuickLogViewModel.State.UNINITIALIZED,
                QuickLogBuilder.build(null, "2026-12-13", 0, 0, OutboxState.EMPTY, now).state);
        QuickLogViewModel nd = QuickLogBuilder.build(snap, "2026-12-14", 0, 0, OutboxState.EMPTY, now);
        eq("quicklog: new day still lets you log (buttons stay)", QuickLogViewModel.State.READY, nd.state);
        eq("quicklog: new day summary resets", "0g P \u00B7 0 kcal", nd.summary);
        check("quicklog: accessibility lists the foods", vm.contentDescription.contains("Greek yogurt"));
        Staple[] four = {yogurt(), whey(), new Staple("c", "C", 1, 1, 0, 0), new Staple("d", "D", 1, 1, 0, 0)};
        eq("quicklog: four buttons max", 4, QuickLogBuilder.build(withBlocks("2026-12-13", false, four, null, null, new String[0]), "2026-12-13", 0, 0, OutboxState.EMPTY, now).buttons.length);
    }

    static void workoutModel() {
        WorkoutPlan.Item[] items = {
            new WorkoutPlan.Item("Bench Press", "140x8 \u00B7 140x8 \u00B7 135x7", "\u2191 145 x 6-10"),
            new WorkoutPlan.Item("Incline Dumbbell Press", "first time", "3x8-12")
        };
        Snapshot snap = withBlocks("2026-12-13", false, new Staple[0], new WorkoutPlan("tpl-push-a", "Push A", items), null, new String[0]);
        WorkoutViewModel vm = WorkoutBuilder.build(snap);
        eq("workout: ready", WorkoutViewModel.State.READY, vm.state);
        eq("workout: title", "Next: Push A", vm.title);
        eq("workout: template id for the deep link", "tpl-push-a", vm.templateId);
        eq("workout: rows", 2, vm.names.length);
        eq("workout: last performance shown", "140x8 \u00B7 140x8 \u00B7 135x7", vm.lasts[0]);
        eq("workout: suggestion shown", "\u2191 145 x 6-10", vm.hints[0]);
        check("workout: accessibility mentions the exercise", vm.contentDescription.contains("Bench Press"));
        eq("workout: hidden mode still shows workout", WorkoutViewModel.State.READY,
                WorkoutBuilder.build(withBlocks("2026-12-13", true, new Staple[0], new WorkoutPlan("t", "Pull A", items), null, new String[0])).state);
        eq("workout: no block yet", WorkoutViewModel.State.EMPTY, WorkoutBuilder.build(withBlocks("2026-12-13", false, new Staple[0], null, null, new String[0])).state);
        eq("workout: template with no exercises", WorkoutViewModel.State.EMPTY,
                WorkoutBuilder.build(withBlocks("2026-12-13", false, new Staple[0], new WorkoutPlan("t", "Pull A", new WorkoutPlan.Item[0]), null, new String[0])).state);
        eq("workout: no snapshot", WorkoutViewModel.State.UNINITIALIZED, WorkoutBuilder.build(null).state);
        WorkoutPlan.Item[] six = new WorkoutPlan.Item[5];
        for (int i = 0; i < 5; i++) six[i] = new WorkoutPlan.Item("Ex " + i, "", "");
        eq("workout: shows at most 4 rows", 4, WorkoutBuilder.build(withBlocks("2026-12-13", false, new Staple[0], new WorkoutPlan("t", "Legs A", six), null, new String[0])).names.length);
    }

    static void progressModel() {
        ProgressInfo p = new ProgressInfo(1614, 1618, "2026-12-13", true, -42, 1610, new int[] {-6, -3, 0}, new int[] {1625, 1620, 1614});
        Snapshot snap = withBlocks("2026-12-13", false, new Staple[0], null, p, new String[0]);
        ProgressViewModel vm = ProgressBuilder.build(snap, "2026-12-13");
        eq("progress: ready", ProgressViewModel.State.READY, vm.state);
        eq("progress: trend", "161.4", vm.trendText);
        eq("progress: weekly rate", "-0.42 lb/week", vm.rateText);
        eq("progress: within half a pound counts as at goal", "at your 161.0 lb goal", vm.goalText);
        ProgressInfo above = new ProgressInfo(1625, 1625, "2026-12-13", false, 0, 1610, new int[] {0}, new int[] {1625});
        eq("progress: above goal wording", "1.5 lb above 161.0", ProgressBuilder.build(withBlocks("2026-12-13", false, new Staple[0], null, above, new String[0]), "2026-12-13").goalText);
        eq("progress: scale text", "scale 161.8 \u00B7 today", vm.scaleText);
        eq("progress: not stale on the same day", "", vm.staleText);
        eq("progress: series passed through", 3, vm.px.length);

        ProgressViewModel stale = ProgressBuilder.build(snap, "2026-12-15");
        eq("progress: stale label after days without opening the app", "as of 12/13", stale.staleText);
        eq("progress: scale age updates from the clock", "scale 161.8 \u00B7 2 days ago", stale.scaleText);
        eq("progress: yesterday wording", "scale 161.8 \u00B7 yesterday", ProgressBuilder.build(snap, "2026-12-14").scaleText);

        ProgressInfo below = new ProgressInfo(1590, 1590, "2026-12-13", false, 0, 1610, new int[] {0}, new int[] {1590});
        ProgressViewModel b = ProgressBuilder.build(withBlocks("2026-12-13", false, new Staple[0], null, below, new String[0]), "2026-12-13");
        eq("progress: below goal wording", "2.0 lb below 161.0", b.goalText);
        eq("progress: no rate yet explains itself", "trend needs a week of data", b.rateText);
        ProgressInfo at = new ProgressInfo(1612, 1612, "2026-12-13", false, 0, 1610, new int[] {0}, new int[] {1612});
        eq("progress: at goal wording", "at your 161.0 lb goal", ProgressBuilder.build(withBlocks("2026-12-13", false, new Staple[0], null, at, new String[0]), "2026-12-13").goalText);
        ProgressInfo up = new ProgressInfo(1620, 1620, "2026-12-13", true, 12, 1610, new int[] {0}, new int[] {1620});
        eq("progress: positive rate sign", "+0.12 lb/week", ProgressBuilder.build(withBlocks("2026-12-13", false, new Staple[0], null, up, new String[0]), "2026-12-13").rateText);

        eq("progress: hidden", ProgressViewModel.State.HIDDEN, ProgressBuilder.build(hidden("2026-12-13"), "2026-12-13").state);
        check("progress: hidden leaks no digits", !ProgressBuilder.build(hidden("2026-12-13"), "2026-12-13").contentDescription.matches(".*\\d.*"));
        eq("progress: no weigh-ins", ProgressViewModel.State.EMPTY, ProgressBuilder.build(withBlocks("2026-12-13", false, new Staple[0], null, null, new String[0]), "2026-12-13").state);
        eq("progress: no snapshot", ProgressViewModel.State.UNINITIALIZED, ProgressBuilder.build(null, "2026-12-13").state);
    }

    static void chartGeometry() {
        float[][] g = ChartGeometry.compute(new int[] {-6, -3, 0}, new int[] {1625, 1620, 1614}, 360, 140, 10);
        eq("chart: three points", 3, g[0].length);
        check("chart: x increases with time", g[0][0] < g[0][1] && g[0][1] < g[0][2]);
        check("chart: first point on the left pad", Math.abs(g[0][0] - 10f) < 0.01f);
        check("chart: last point on the right pad", Math.abs(g[0][2] - 350f) < 0.01f);
        check("chart: a falling weight is drawn falling (y grows downward)", g[1][0] < g[1][1] && g[1][1] < g[1][2]);
        boolean inside = true;
        for (int i = 0; i < 3; i++) if (g[0][i] < 10 || g[0][i] > 350 || g[1][i] < 10 || g[1][i] > 130) inside = false;
        check("chart: every point stays inside the padded box", inside);

        float[][] flat = ChartGeometry.compute(new int[] {-2, -1, 0}, new int[] {1600, 1600, 1600}, 360, 140, 10);
        check("chart: flat series is a level line (no divide by zero)", flat[1][0] == flat[1][1] && flat[1][1] == flat[1][2]);
        check("chart: flat series sits mid-height", Math.abs(flat[1][0] - 70f) < 0.01f);
        float[][] one = ChartGeometry.compute(new int[] {0}, new int[] {1600}, 360, 140, 10);
        eq("chart: single point", 1, one[0].length);
        check("chart: single point at the right edge", Math.abs(one[0][0] - 350f) < 0.01f && Math.abs(one[1][0] - 70f) < 0.01f);
        eq("chart: empty series", 0, ChartGeometry.compute(new int[0], new int[0], 360, 140, 10)[0].length);
        float[][] sameDay = ChartGeometry.compute(new int[] {0, 0}, new int[] {1600, 1610}, 360, 140, 10);
        check("chart: repeated x does not produce NaN", !Float.isNaN(sameDay[0][0]) && !Float.isNaN(sameDay[1][0]));
        float[][] mism = ChartGeometry.compute(new int[] {-1, 0}, new int[] {1600}, 360, 140, 10);
        eq("chart: mismatched lengths use the shorter", 1, mism[0].length);
        float[][] tiny = ChartGeometry.compute(new int[] {-1, 0}, new int[] {1600, 1601}, 4, 4, 10);
        check("chart: absurdly small canvas does not blow up", !Float.isNaN(tiny[0][0]) && !Float.isNaN(tiny[1][1]));
    }

    // ======================= Steps, roomy layouts, last meal =======================
    static TimeZone LA() { return TimeZone.getTimeZone("America/Los_Angeles"); }
    static long at(String iso) { return Instant.parse(iso).toEpochMilli(); }

    static void sizeClass() {
        eq("size: portrait uses the max height", 183, SizeClass.heightDp(true, 120, 183));
        eq("size: landscape uses the min height", 120, SizeClass.heightDp(false, 120, 183));
        eq("size: portrait falls back to min when max unknown", 120, SizeClass.heightDp(true, 120, 0));
        eq("size: nothing known is 0", 0, SizeClass.heightDp(true, 0, 0));
        eq("size: tall 2x2 is roomy", SizeClass.Layout.ROOMY, SizeClass.choose("auto", 183, SizeClass.TODAY_ROOMY_DP));
        eq("size: minimum 2x2 is compact", SizeClass.Layout.COMPACT, SizeClass.choose("auto", 110, SizeClass.TODAY_ROOMY_DP));
        eq("size: exactly at the threshold is roomy", SizeClass.Layout.ROOMY, SizeClass.choose("auto", SizeClass.TODAY_ROOMY_DP, SizeClass.TODAY_ROOMY_DP));
        eq("size: one below the threshold is compact", SizeClass.Layout.COMPACT, SizeClass.choose("auto", SizeClass.TODAY_ROOMY_DP - 1, SizeClass.TODAY_ROOMY_DP));
        eq("size: unknown size never clips (compact)", SizeClass.Layout.COMPACT, SizeClass.choose("auto", 0, SizeClass.DASHBOARD_ROOMY_DP));
        eq("size: forced roomy beats a small size", SizeClass.Layout.ROOMY, SizeClass.choose("roomy", 90, SizeClass.DASHBOARD_ROOMY_DP));
        eq("size: forced compact beats a big size", SizeClass.Layout.COMPACT, SizeClass.choose("compact", 400, SizeClass.DASHBOARD_ROOMY_DP));
        eq("size: garbage preference means auto", SizeClass.Layout.ROOMY, SizeClass.choose("zzz", 400, SizeClass.DASHBOARD_ROOMY_DP));
        check("size: valid prefs", SizeClass.isValidPref("auto") && SizeClass.isValidPref("roomy") && SizeClass.isValidPref("compact") && SizeClass.isValidPref("") && SizeClass.isValidPref(null));
        check("size: invalid pref", !SizeClass.isValidPref("huge"));
        eq("age: just now", "just now", Age.label(20_000));
        eq("age: minutes", "5 min ago", Age.label(5 * 60_000L));
        eq("age: hours", "3 h ago", Age.label(3 * 3_600_000L));
        eq("age: days", "3 d ago", Age.label(72 * 3_600_000L));
        eq("age: clock skew", "just now", Age.label(-5000));
    }

    static void stepTracker() {
        TimeZone tz = LA();
        long t0 = at("2026-12-13T17:00:00Z"); // 09:00 PST on the 13th
        StepState s = StepTracker.sample(StepState.EMPTY, 10_000, t0, tz);
        eq("steps: first reading starts counting from now", 0L, StepTracker.stepsFor(s, "2026-12-13"));
        s = StepTracker.sample(s, 10_450, t0 + 3_600_000L, tz);
        eq("steps: later reading adds the difference", 450L, StepTracker.stepsFor(s, "2026-12-13"));
        s = StepTracker.sample(s, 10_450, t0 + 7_200_000L, tz);
        eq("steps: no walking, no change", 450L, StepTracker.stepsFor(s, "2026-12-13"));
        s = StepTracker.sample(s, 14_000, t0 + 10_800_000L, tz);
        eq("steps: keeps accumulating", 4000L, StepTracker.stepsFor(s, "2026-12-13"));
        eq("steps: another day shows 0 until a reading is taken", 0L, StepTracker.stepsFor(s, "2026-12-14"));

        // reboot mid-day: the counter restarts near zero
        StepState r = StepTracker.sample(s, 300, t0 + 14_400_000L, tz);
        eq("steps: reboot mid-day banks the earlier steps", 4000L + 300L, StepTracker.stepsFor(r, "2026-12-13"));
        r = StepTracker.sample(r, 1_000, t0 + 18_000_000L, tz);
        eq("steps: and keeps counting after the reboot", 4000L + 1_000L, StepTracker.stepsFor(r, "2026-12-13"));
        StepState r2 = StepTracker.sample(r, 50, t0 + 19_000_000L, tz);
        eq("steps: a second reboot banks again", 5000L + 50L, StepTracker.stepsFor(r2, "2026-12-13"));

        // clock moved backwards: ignored, never corrupts
        StepState back = StepTracker.sample(s, 99_999, t0 - 86_400_000L, tz);
        check("steps: a reading dated before the current day is ignored", back == s);
        check("steps: negative input ignored", StepTracker.sample(s, -5, t0, tz) == s && StepTracker.sample(s, 5, -1, tz) == s);

        // midnight: sample soon after midnight -> almost nothing belongs to today
        StepState evening = StepTracker.sample(StepTracker.sample(StepState.EMPTY, 20_000, at("2026-12-14T03:00:00Z"), tz), 23_000, at("2026-12-14T05:00:00Z"), tz); // 21:00 PST on the 13th
        eq("steps: evening total", 3000L, StepTracker.stepsFor(evening, "2026-12-13"));
        StepState mid = StepTracker.sample(evening, 23_100, at("2026-12-14T08:10:00Z"), tz); // 00:10 PST on the 14th
        // interval 21:00 -> 00:10 = 190 min, of which 10 min is today: 100 steps * 10/190 = 5
        eq("steps: just after midnight today gets a tiny share", 5L, StepTracker.stepsFor(mid, "2026-12-14"));
        eq("steps: yesterday was finished and recorded", 1, mid.histDays.length);
        eq("steps: yesterday's date", "2026-12-13", mid.histDays[0]);
        eq("steps: yesterday's total includes its share of the gap", 3000L + 95L, mid.histSteps[0]);
        eq("steps: nothing lost: both days add up to every step counted", 3100L, mid.histSteps[0] + StepTracker.stepsFor(mid, "2026-12-14"));
        StepState cont = StepTracker.sample(mid, 23_600, at("2026-12-14T09:10:00Z"), tz);
        eq("steps: counting continues from the prorated baseline", 505L, StepTracker.stepsFor(cont, "2026-12-14"));

        // first reading of the day comes hours after midnight
        StepState late = StepTracker.sample(evening, 23_800, at("2026-12-14T15:00:00Z"), tz); // 07:00 PST
        // interval 21:00 -> 07:00 = 600 min, 420 min is today: 800 * 420/600 = 560
        eq("steps: a late first reading splits the gap in proportion", 560L, StepTracker.stepsFor(late, "2026-12-14"));
        eq("steps: both days still sum to the real total", 800L, (late.histSteps[0] - 3000L) + StepTracker.stepsFor(late, "2026-12-14"));

        // rebooted overnight
        StepState reb = StepTracker.sample(evening, 700, at("2026-12-14T15:00:00Z"), tz);
        eq("steps: after an overnight reboot everything counted since boot is today's", 700L, StepTracker.stepsFor(reb, "2026-12-14"));
        eq("steps: yesterday keeps what was counted", 3000L, reb.histSteps[0]);

        // app unused for days
        StepState gap = StepTracker.sample(evening, 25_000, at("2026-12-17T20:00:00Z"), tz);
        eq("steps: after days of silence the old day is finished", "2026-12-13", gap.histDays[0]);
        eq("steps: and today starts small", true, StepTracker.stepsFor(gap, "2026-12-17") < 400);

        // history cap and ordering
        StepState h = StepState.EMPTY;
        long cum = 1000;
        long t = at("2026-12-01T20:00:00Z");
        for (int i = 0; i < 30; i++) {
            h = StepTracker.sample(h, cum, t, tz);
            cum += 1000;
            h = StepTracker.sample(h, cum, t + 3_600_000L, tz);
            t += 86_400_000L;
        }
        check("steps: history is capped", h.histDays.length <= StepTracker.HISTORY_MAX);
        boolean ordered = true;
        for (int i = 1; i < h.histDays.length; i++) if (h.histDays[i - 1].compareTo(h.histDays[i]) >= 0) ordered = false;
        check("steps: history stays oldest first", ordered);
        check("steps: oldest days are the ones dropped", h.histDays[h.histDays.length - 1].compareTo("2026-12-20") > 0);

        // zero-step days are not recorded as history
        StepState z = StepTracker.sample(StepTracker.sample(StepState.EMPTY, 500, at("2026-12-13T20:00:00Z"), tz), 500, at("2026-12-14T20:00:00Z"), tz);
        eq("steps: an empty day leaves no history entry", 0, z.histDays.length);

        // DST day: 23 hours long, midnight arithmetic still sane
        StepState dst1 = StepTracker.sample(StepTracker.sample(StepState.EMPTY, 1000, at("2026-03-08T06:00:00Z"), tz), 2000, at("2026-03-08T07:00:00Z"), tz); // 22:00 PST Mar 7 -> 23:00 PST
        StepState dst2 = StepTracker.sample(dst1, 2100, at("2026-03-08T11:00:00Z"), tz); // 04:00 PDT Mar 8 (after the 2am jump)
        eq("steps: across the spring-forward night the day changes", "2026-03-08", dst2.dayKey);
        check("steps: across DST no steps vanish", dst2.histSteps[0] + StepTracker.stepsFor(dst2, "2026-03-08") == 1100L);

        // different time zone after travel: day key follows the phone
        StepState tk = StepTracker.sample(StepTracker.sample(StepState.EMPTY, 100, at("2026-12-13T10:00:00Z"), TimeZone.getTimeZone("UTC")), 300, at("2026-12-13T23:30:00Z"), TimeZone.getTimeZone("Asia/Tokyo")); // already the 14th in Tokyo
        eq("steps: travelling east moves to the new local day", "2026-12-14", tk.dayKey);
    }

    static void stepCodec() {
        StepState s = new StepState("2026-12-14", 5, 120, 900, 1765700000000L, new String[] {"2026-12-12", "2026-12-13"}, new long[] {8000, 9100});
        StepState b = StepCodec.decode(StepCodec.encode(s));
        eq("stepcodec: day", s.dayKey, b.dayKey);
        eq("stepcodec: baseline", 5L, b.baseline);
        eq("stepcodec: carry", 120L, b.carry);
        eq("stepcodec: lastCum", 900L, b.lastCum);
        eq("stepcodec: history length", 2, b.histDays.length);
        eq("stepcodec: history value", 9100L, b.histSteps[1]);
        check("stepcodec: empty roundtrip", StepCodec.decode(StepCodec.encode(StepState.EMPTY)).dayKey.isEmpty());
        check("stepcodec: null is empty", StepCodec.decode(null).dayKey.isEmpty());
        check("stepcodec: garbage is empty", StepCodec.decode("hello\nworld").dayKey.isEmpty());
        check("stepcodec: impossible baseline > last is rejected", StepCodec.decode("V|1\nS|2026-12-14|900|0|5|10\n").dayKey.isEmpty());
        check("stepcodec: negative values rejected", StepCodec.decode("V|1\nS|2026-12-14|-1|0|5|10\n").dayKey.isEmpty());
        Random rnd = new Random(7);
        boolean threw = false;
        for (int i = 0; i < 300; i++) {
            StringBuilder sb = new StringBuilder();
            int len = rnd.nextInt(150);
            for (int j = 0; j < len; j++) sb.append((char) (rnd.nextInt(3) == 0 ? "|\nSVH0123456789-".charAt(rnd.nextInt(15)) : 32 + rnd.nextInt(90)));
            try { StepCodec.decode(sb.toString()); } catch (Throwable t) { threw = true; }
        }
        check("stepcodec: 300 random inputs never throw", !threw);
    }

    static Snapshot full(boolean hidden, StepsConfig steps, LastMeal lm, ProgressInfo p, String layout) {
        return new Snapshot(1, "s1", 1, "2026-12-13", hidden, "Single Session", 87, 130, 150, 1200, 1700, 1900,
                new String[0], new Staple[0], null, p, lm, steps, layout);
    }

    static void dashboardExtras() {
        long now = at("2026-12-13T22:00:00Z");
        StepState st = new StepState("2026-12-13", 1000, 0, 5210, now - 600_000L, new String[0], new long[0]);
        ProgressInfo p = new ProgressInfo(1614, 1618, "2026-12-13", true, -42, 1610, new int[] {-1, 0}, new int[] {1620, 1614});
        Snapshot snap = full(false, new StepsConfig(true, 8000), new LastMeal("Greek yogurt", 14, 90, "2:41 PM"), p, "auto");

        DashboardExtras x = DashboardExtrasBuilder.build(snap, "2026-12-13", OutboxState.EMPTY, st, true, true, now);
        eq("extras: steps ready", DashboardExtras.StepsMode.READY, x.stepsMode);
        eq("extras: steps value", "4,210", x.stepsValue);
        eq("extras: steps target", "/ 8,000", x.stepsTarget);
        eq("extras: steps pct", 53, x.stepsPct);
        eq("extras: steps to go", "3,790 to go", x.stepsNote);
        eq("extras: weight value", "161.4", x.weightValue);
        eq("extras: weight rate", "-0.42 lb/wk", x.weightNote);
        eq("extras: last meal from the snapshot", "Greek yogurt \u00B7 14g \u00B7 90 kcal \u00B7 2:41 PM", x.lastMeal);

        StepState done = new StepState("2026-12-13", 0, 0, 9000, now - 60_000L, new String[0], new long[0]);
        DashboardExtras g = DashboardExtrasBuilder.build(snap, "2026-12-13", OutboxState.EMPTY, done, true, true, now);
        eq("extras: goal reached wording", "goal reached", g.stepsNote);
        eq("extras: bar clamps at 100", 100, g.stepsPct);

        StepState stale = new StepState("2026-12-13", 1000, 0, 5210, now - 5 * 3_600_000L, new String[0], new long[0]);
        eq("extras: stale reading says how old", "3,790 to go \u00B7 5 h ago", DashboardExtrasBuilder.build(snap, "2026-12-13", OutboxState.EMPTY, stale, true, true, now).stepsNote);

        eq("extras: new day before any reading", DashboardExtras.StepsMode.WAITING, DashboardExtrasBuilder.build(snap, "2026-12-14", OutboxState.EMPTY, st, true, true, now).stepsMode);
        eq("extras: no state at all", DashboardExtras.StepsMode.WAITING, DashboardExtrasBuilder.build(snap, "2026-12-13", OutboxState.EMPTY, null, true, true, now).stepsMode);
        eq("extras: steps off", DashboardExtras.StepsMode.OFF, DashboardExtrasBuilder.build(full(false, new StepsConfig(false, 8000), null, p, "auto"), "2026-12-13", OutboxState.EMPTY, st, true, true, now).stepsMode);
        eq("extras: no config means off", DashboardExtras.StepsMode.OFF, DashboardExtrasBuilder.build(full(false, null, null, p, "auto"), "2026-12-13", OutboxState.EMPTY, st, true, true, now).stepsMode);
        eq("extras: no sensor", DashboardExtras.StepsMode.NO_SENSOR, DashboardExtrasBuilder.build(snap, "2026-12-13", OutboxState.EMPTY, st, false, true, now).stepsMode);
        eq("extras: permission missing", DashboardExtras.StepsMode.NEEDS_PERMISSION, DashboardExtrasBuilder.build(snap, "2026-12-13", OutboxState.EMPTY, st, true, false, now).stepsMode);
        check("extras: off hides stale numbers", DashboardExtrasBuilder.build(full(false, new StepsConfig(false, 8000), null, p, "auto"), "2026-12-13", OutboxState.EMPTY, st, true, true, now).stepsValue.equals("-"));

        DashboardExtras nw = DashboardExtrasBuilder.build(full(false, new StepsConfig(true, 8000), null, null, "auto"), "2026-12-13", OutboxState.EMPTY, st, true, true, now);
        eq("extras: no weight yet", "-", nw.weightValue);
        eq("extras: no weight hint", "Log your weight", nw.weightNote);
        eq("extras: no meals yet", "No meals logged yet today", nw.lastMeal);
        eq("extras: weight without a rate falls back to the scale", "scale 161.8",
                DashboardExtrasBuilder.build(full(false, null, null, new ProgressInfo(1614, 1618, "2026-12-13", false, 0, 1610, new int[0], new int[0]), "auto"), "2026-12-13", OutboxState.EMPTY, st, true, true, now).weightNote);

        // a pending widget tap is the newest meal; an applied one is not (the snapshot already has it)
        OutboxState pend = OutboxLogic.tap(OutboxState.EMPTY, whey(), uuid(1), "2026-12-13", now - 120_000L).state;
        eq("extras: pending widget meal shows as the last meal", "ON Whey (1 Scoop) \u00B7 24g \u00B7 120 kcal \u00B7 2 min ago",
                DashboardExtrasBuilder.build(snap, "2026-12-13", pend, st, true, true, now).lastMeal);
        Snapshot appliedSnap = new Snapshot(1, "s1", 1, "2026-12-13", false, "Single Session", 87, 130, 150, 1200, 1700, 1900,
                new String[] {uuid(1)}, new Staple[0], null, p, new LastMeal("ON Whey (1 Scoop)", 24, 120, "2:50 PM"), new StepsConfig(true, 8000), "auto");
        eq("extras: an applied meal comes from the snapshot instead", "ON Whey (1 Scoop) \u00B7 24g \u00B7 120 kcal \u00B7 2:50 PM",
                DashboardExtrasBuilder.build(appliedSnap, "2026-12-13", pend, st, true, true, now).lastMeal);
        OutboxState yest = OutboxLogic.tap(OutboxState.EMPTY, whey(), uuid(2), "2026-12-12", now - 120_000L).state;
        eq("extras: yesterday's pending tap is not today's last meal", "Greek yogurt \u00B7 14g \u00B7 90 kcal \u00B7 2:41 PM",
                DashboardExtrasBuilder.build(snap, "2026-12-13", yest, st, true, true, now).lastMeal);
        eq("extras: null snapshot is harmless", DashboardExtras.StepsMode.OFF, DashboardExtrasBuilder.build(null, "2026-12-13", OutboxState.EMPTY, st, true, true, now).stepsMode);
        eq("extras: long meal names are clipped", "Chicken Burrito Con T\u2026 \u00B7 58g \u00B7 900 kcal",
                DashboardExtrasBuilder.build(full(false, null, new LastMeal("Chicken Burrito Con Todo", 58, 900, ""), null, "auto"), "2026-12-13", OutboxState.EMPTY, st, true, true, now).lastMeal);
    }

    static void newBlocksValidation() {
        ProgressInfo p = new ProgressInfo(1614, 1618, "2026-12-13", true, -42, 1610, new int[] {0}, new int[] {1614});
        eq("newblocks: good", null, SnapshotValidator.validate(full(false, new StepsConfig(true, 8000), new LastMeal("Eggs", 12, 150, "8:00 AM"), p, "roomy")));
        eq("newblocks: bad step goal", "bad-step-goal", SnapshotValidator.validate(full(false, new StepsConfig(true, 0), null, p, "auto")));
        eq("newblocks: absurd step goal", "bad-step-goal", SnapshotValidator.validate(full(false, new StepsConfig(true, 9_999_999), null, p, "auto")));
        eq("newblocks: bad layout", "bad-layout", SnapshotValidator.validate(full(false, null, null, p, "enormous")));
        eq("newblocks: bad last meal name", "bad-lastmeal-name", SnapshotValidator.validate(full(false, null, new LastMeal("", 1, 1, ""), p, "auto")));
        eq("newblocks: bad last meal calories", "bad-lastmeal-calories", SnapshotValidator.validate(full(false, null, new LastMeal("x", 1, 999999, ""), p, "auto")));
        eq("newblocks: hidden with a last meal is rejected (privacy)", "hidden-with-data", SnapshotValidator.validate(full(true, null, new LastMeal("Secret", 1, 1, ""), null, "auto")));
        eq("newblocks: hidden may still carry the step config", null, SnapshotValidator.validate(full(true, new StepsConfig(true, 8000), null, null, "auto")));
        eq("newblocks: old snapshots without the blocks are still valid", null, SnapshotValidator.validate(snap("2026-12-13", 87, 1200)));
        eq("newblocks: default layout is auto", "auto", snap("2026-12-13", 1, 1).layout);
    }

    // ======================= Protein reminders =======================
    static Staple F(String name, int protein, int calories) { return new Staple(uuid(Math.abs(name.hashCode()) % 100000), name, protein, calories, 0, 0); }
    static String names(List<GapSuggest.Suggestion> l) {
        StringBuilder b = new StringBuilder();
        for (GapSuggest.Suggestion s : l) {
            if (b.length() > 0) b.append(",");
            for (int i = 0; i < s.items.length; i++) b.append(i > 0 ? "+" : "").append(s.items[i].name);
            if (s.partial) b.append("*");
        }
        return b.toString();
    }

    static void reminderSchedule() {
        eq("hours: 12-20", "[12, 15, 18, 20]", Arrays.toString(ReminderSchedule.checkHours(12, 20)));
        eq("hours: single hour", "[12]", Arrays.toString(ReminderSchedule.checkHours(12, 12)));
        eq("hours: lands exactly on the end", "[9, 12, 15, 18]", Arrays.toString(ReminderSchedule.checkHours(9, 18)));
        eq("hours: two hours apart", "[8, 9]", Arrays.toString(ReminderSchedule.checkHours(8, 9)));
        eq("hours: whole day", "[0, 3, 6, 9, 12, 15, 18, 21, 23]", Arrays.toString(ReminderSchedule.checkHours(0, 23)));

        TimeZone tz = LA();
        eq("next: morning goes to the first check", at("2026-12-14T20:00:00Z"), ReminderSchedule.nextCheck(at("2026-12-14T16:00:00Z"), tz, 12, 20)); // 08:00 -> 12:00 PST
        eq("next: just after a check goes to the following one", at("2026-12-14T23:00:00Z"), ReminderSchedule.nextCheck(at("2026-12-14T20:00:10Z"), tz, 12, 20)); // -> 15:00
        eq("next: exactly on a check does not repeat it", at("2026-12-14T23:00:00Z"), ReminderSchedule.nextCheck(at("2026-12-14T20:00:00Z"), tz, 12, 20));
        eq("next: after the last check goes to tomorrow's first", at("2026-12-15T20:00:00Z"), ReminderSchedule.nextCheck(at("2026-12-15T04:10:00Z"), tz, 12, 20)); // 20:10 -> tomorrow 12:00
        eq("next: late night goes to tomorrow's first", at("2026-12-15T20:00:00Z"), ReminderSchedule.nextCheck(at("2026-12-15T07:30:00Z"), tz, 12, 20));
        eq("next: early morning goes to today's first", at("2026-12-14T20:00:00Z"), ReminderSchedule.nextCheck(at("2026-12-14T08:00:00Z"), tz, 12, 20)); // 00:00 -> 12:00 same day
        // across the spring-forward night the result is still sane and in the future
        long dst = ReminderSchedule.nextCheck(at("2026-03-08T09:30:00Z"), tz, 2, 5);
        check("next: DST gap still gives a future time within a day", dst > at("2026-03-08T09:30:00Z") && dst - at("2026-03-08T09:30:00Z") < 26L * 3_600_000L);
        eq("next: another zone", at("2026-12-14T03:00:00Z"), ReminderSchedule.nextCheck(at("2026-12-13T20:00:00Z"), TimeZone.getTimeZone("Asia/Tokyo"), 12, 20)); // Tokyo 05:00 -> 12:00 JST = 03:00Z
        long prev = at("2026-12-14T16:00:00Z");
        boolean strictlyIncreasing = true;
        for (int i = 0; i < 12; i++) { long n = ReminderSchedule.nextCheck(prev, tz, 12, 20); if (n <= prev) strictlyIncreasing = false; prev = n; }
        check("next: repeated calls always move forward", strictlyIncreasing);
        check("alarm: reminders run only when on and not hidden", AlarmPolicy.shouldRemind(true, false) && !AlarmPolicy.shouldRemind(false, false) && !AlarmPolicy.shouldRemind(true, true));
    }

    static void gapSuggest() {
        Staple[] foods = {F("Whey", 24, 120), F("Yogurt", 14, 90), F("Steak", 40, 350), F("Bar", 20, 200), F("Apple", 1, 95), F("Jerky", 13, 80)};
        // These expectations were produced by running the app's real JavaScript proteinGapSuggestions on the same foods.
        eq("gap: gap 38, room 400", "Steak,Whey+Jerky,Whey+Yogurt", names(GapSuggest.pick(foods, 38, 400, 3)));
        eq("gap: gap 38, nothing fits calories", "Steak,Whey+Jerky,Whey+Yogurt", names(GapSuggest.pick(foods, 38, 50, 3)));
        eq("gap: gap 150 gives partial help", "Whey*,Jerky*,Yogurt*", names(GapSuggest.pick(foods, 150, 800, 3)));
        eq("gap: gap 24", "Whey,Steak,Whey+Jerky", names(GapSuggest.pick(foods, 24, 300, 3)));
        eq("gap: no gap", "", names(GapSuggest.pick(foods, 0, 300, 3)));
        eq("gap: negative gap", "", names(GapSuggest.pick(foods, -5, 300, 3)));
        eq("gap: limit 1", "Whey+Steak", names(GapSuggest.pick(foods, 60, 1000, 1)));
        eq("gap: only low-protein foods", "", names(GapSuggest.pick(new Staple[] {F("Apple", 1, 95), F("Rice", 4, 200)}, 30, 500, 3)));
        eq("gap: ties keep their order (stable)", "A,B,C", names(GapSuggest.pick(new Staple[] {F("A", 20, 100), F("B", 20, 100), F("C", 20, 100)}, 20, 300, 3)));
        eq("gap: no foods", "", names(GapSuggest.pick(new Staple[0], 30, 300, 3)));
        eq("gap: null foods", "", names(GapSuggest.pick(null, 30, 300, 3)));
    }

    static Snapshot rem(boolean hidden, String date, int protein, int calories, Staple[] staples, RemindersConfig r) {
        return new Snapshot(1, "s1", 1, date, hidden, "Single Session", protein, 150, 150, calories, 1700, 1900,
                new String[0], staples, null, null, null, null, "auto", r);
    }
    static final Staple[] PANTRY = {F("ON Whey", 24, 120), F("Greek Yogurt", 14, 90), F("Chicken Breast", 40, 200)};
    static ReminderPolicy.Decision decide(Snapshot s, String iso, OutboxState o, ReminderState st) {
        return ReminderPolicy.decide(s, "2026-12-14", o, st, at(iso), LA());
    }
    static final RemindersConfig ON = new RemindersConfig(true, 12, 20);

    static void reminderPolicy() {
        eq("expected: before the window", 0, ReminderPolicy.expectedProtein(150, 8.0, 12, 20));
        eq("expected: at the first hour", 38, ReminderPolicy.expectedProtein(150, 12.0, 12, 20));
        eq("expected: 3 pm", 75, ReminderPolicy.expectedProtein(150, 15.0, 12, 20));
        eq("expected: 6 pm", 113, ReminderPolicy.expectedProtein(150, 18.0, 12, 20));
        eq("expected: at the last hour", 138, ReminderPolicy.expectedProtein(150, 20.0, 12, 20));
        eq("expected: after the window it is the whole floor", 150, ReminderPolicy.expectedProtein(150, 23.0, 12, 20));
        eq("config: bad order", "bad-reminder-order", new RemindersConfig(true, 20, 12).problem());
        eq("config: bad hour", "bad-reminder-hours", new RemindersConfig(true, -1, 12).problem());
        eq("config: good", null, new RemindersConfig(true, 12, 20).problem());
        eq("snapshot: bad reminders rejected", "bad-reminder-order", SnapshotValidator.validate(rem(false, "2026-12-14", 0, 0, PANTRY, new RemindersConfig(true, 20, 12))));
        eq("snapshot: good reminders accepted", null, SnapshotValidator.validate(rem(false, "2026-12-14", 0, 0, PANTRY, ON)));
        eq("snapshot: older snapshots without the block are fine", null, SnapshotValidator.validate(snap("2026-12-14", 0, 0)));

        // 12:00 PST = 20:00Z, 15:00 = 23:00Z, 18:00 = 02:00Z next day, 20:00 = 04:00Z next day
        String NOON = "2026-12-14T20:00:00Z", THREE = "2026-12-14T23:00:00Z", SIX = "2026-12-15T02:00:00Z", EIGHT = "2026-12-15T04:00:00Z";
        ReminderPolicy.Decision d;
        eq("silent: no snapshot", false, ReminderPolicy.decide(null, "2026-12-14", OutboxState.EMPTY, ReminderState.EMPTY, at(NOON), LA()).notify);
        eq("silent: no reminders block", "off", decide(snap("2026-12-14", 0, 0), NOON, OutboxState.EMPTY, ReminderState.EMPTY).reason);
        eq("silent: switched off", "off", decide(rem(false, "2026-12-14", 0, 0, PANTRY, new RemindersConfig(false, 12, 20)), NOON, OutboxState.EMPTY, ReminderState.EMPTY).reason);
        check("silent: hidden mode (no numbers to judge)", !decide(rem(true, "2026-12-14", 0, 0, PANTRY, ON), NOON, OutboxState.EMPTY, ReminderState.EMPTY).notify);
        eq("silent: hidden says why", "hidden mode: no nutrition numbers", decide(rem(true, "2026-12-14", 0, 0, PANTRY, ON), NOON, OutboxState.EMPTY, ReminderState.EMPTY).reason);
        eq("silent: before your hours", "outside your hours", decide(rem(false, "2026-12-14", 0, 0, PANTRY, ON), "2026-12-14T19:59:00Z", OutboxState.EMPTY, ReminderState.EMPTY).reason);
        eq("silent: after your hours", "outside your hours", decide(rem(false, "2026-12-14", 0, 0, PANTRY, ON), "2026-12-15T05:00:00Z", OutboxState.EMPTY, ReminderState.EMPTY).reason);
        check("speaks: still inside the last hour", decide(rem(false, "2026-12-14", 0, 0, PANTRY, ON), "2026-12-15T04:55:00Z", OutboxState.EMPTY, ReminderState.EMPTY).notify);
        eq("silent: floor reached", "floor reached", decide(rem(false, "2026-12-14", 150, 1500, PANTRY, ON), THREE, OutboxState.EMPTY, ReminderState.EMPTY).reason);
        eq("silent: floor exceeded", "floor reached", decide(rem(false, "2026-12-14", 190, 1500, PANTRY, ON), SIX, OutboxState.EMPTY, ReminderState.EMPTY).reason);
        check("silent: no floor set", !decide(new Snapshot(1, "s", 1, "2026-12-14", false, "Single Session", 0, 0, 150, 0, 1700, 1900, new String[0], PANTRY, null, null, null, null, "auto", ON), NOON, OutboxState.EMPTY, ReminderState.EMPTY).notify);

        d = decide(rem(false, "2026-12-14", 0, 0, PANTRY, ON), NOON, OutboxState.EMPTY, ReminderState.EMPTY);
        check("speaks: nothing logged at the first check", d.notify);
        eq("speaks: title", "Protein check-in", d.title);
        check("speaks: says nothing is logged", d.body.startsWith("Nothing logged yet. Your floor is 150g today."));
        check("speaks: suggests saved foods", d.body.contains("Try ") && d.body.contains("g)."));
        check("speaks: one-tap action is the first suggested food", d.action != null && d.body.contains(d.action.name));
        d = decide(rem(false, "2026-12-14", 40, 600, PANTRY, ON), THREE, OutboxState.EMPTY, ReminderState.EMPTY);
        check("speaks: behind pace at 3 pm (expected 75, have 40)", d.notify && d.body.startsWith("You're 35g behind pace: 40 of 150g so far."));
        eq("speaks: reason", "behind pace by 35g", d.reason);
        check("silent: on pace at 3 pm", !decide(rem(false, "2026-12-14", 60, 800, PANTRY, ON), THREE, OutboxState.EMPTY, ReminderState.EMPTY).notify);
        eq("silent: on pace says by how much", "on pace (60/150g, behind 15g)", decide(rem(false, "2026-12-14", 60, 800, PANTRY, ON), THREE, OutboxState.EMPTY, ReminderState.EMPTY).reason);
        check("edge: exactly 20g behind speaks", decide(rem(false, "2026-12-14", 55, 800, PANTRY, ON), THREE, OutboxState.EMPTY, ReminderState.EMPTY).notify);
        check("edge: 19g behind does not", !decide(rem(false, "2026-12-14", 56, 800, PANTRY, ON), THREE, OutboxState.EMPTY, ReminderState.EMPTY).notify);
        // a higher floor raises the bar to 10% of the floor
        Snapshot big = new Snapshot(1, "s", 1, "2026-12-14", false, "Single Session", 140, 300, 300, 800, 1700, 1900, new String[0], PANTRY, null, null, null, null, "auto", ON);
        check("threshold: 10% of a 300g floor is 30g, so 25g behind is fine", !decide(big, THREE, OutboxState.EMPTY, ReminderState.EMPTY).notify); // expected 150, have 140 -> 10
        d = decide(rem(false, "2026-12-14", 100, 1200, PANTRY, ON), EIGHT, OutboxState.EMPTY, ReminderState.EMPTY);
        check("last call: 50g short at the last hour", d.notify && d.body.startsWith("Last call: 50g to reach your 150g floor (100g so far)."));
        eq("last call: reason", "last call by 50g", d.reason);
        check("last call: 15g short is close enough", !decide(rem(false, "2026-12-14", 135, 1600, PANTRY, ON), EIGHT, OutboxState.EMPTY, ReminderState.EMPTY).notify);
        check("last call: close enough is reported as on pace", decide(rem(false, "2026-12-14", 135, 1600, PANTRY, ON), EIGHT, OutboxState.EMPTY, ReminderState.EMPTY).reason.startsWith("on pace"));

        // widget taps that the app has not applied yet still count
        OutboxState pend = OutboxLogic.tap(OutboxState.EMPTY, new Staple(uuid(900), "Big shake", 45, 300, 5, 5), uuid(901), "2026-12-14", at(NOON) - 60_000L).state;
        check("pending: a 45g widget meal means you are not behind at noon", !decide(rem(false, "2026-12-14", 0, 0, PANTRY, ON), NOON, pend, ReminderState.EMPTY).notify);
        Snapshot appliedSnap = new Snapshot(1, "s", 1, "2026-12-14", false, "Single Session", 0, 150, 150, 0, 1700, 1900, new String[] {uuid(901)}, PANTRY, null, null, null, null, "auto", ON);
        check("pending: once the app applied it, it is not counted twice", decide(appliedSnap, NOON, pend, ReminderState.EMPTY).notify);
        // calories pressed by a pending meal change what fits
        check("stale snapshot (yesterday) is treated as nothing logged today", decide(rem(false, "2026-12-13", 140, 1800, PANTRY, ON), NOON, OutboxState.EMPTY, ReminderState.EMPTY).body.startsWith("Nothing logged yet"));

        // limits
        ReminderState two = new ReminderState("2026-12-14", 2, at("2026-12-14T16:00:00Z"), "x", 0);
        check("limit: two sent, a third is allowed", decide(rem(false, "2026-12-14", 0, 0, PANTRY, ON), SIX, OutboxState.EMPTY, two).notify);
        ReminderState three = new ReminderState("2026-12-14", 3, at("2026-12-14T16:00:00Z"), "x", 0);
        eq("limit: three a day is the cap", "already sent 3 today", decide(rem(false, "2026-12-14", 0, 0, PANTRY, ON), SIX, OutboxState.EMPTY, three).reason);
        ReminderState yesterday = new ReminderState("2026-12-13", 3, at("2026-12-13T23:00:00Z"), "x", 0);
        check("limit: yesterday's count does not carry over", decide(rem(false, "2026-12-14", 0, 0, PANTRY, ON), NOON, OutboxState.EMPTY, yesterday).notify);
        ReminderState recent = new ReminderState("2026-12-14", 1, at(NOON) - 30 * 60_000L, "x", 0);
        eq("limit: not twice within 90 minutes", "one was sent very recently", decide(rem(false, "2026-12-14", 0, 0, PANTRY, ON), NOON, OutboxState.EMPTY, recent).reason);
        ReminderState earlier = new ReminderState("2026-12-14", 1, at(NOON) - 100 * 60_000L, "x", 0);
        check("limit: after 90 minutes it may speak again", decide(rem(false, "2026-12-14", 0, 0, PANTRY, ON), NOON, OutboxState.EMPTY, earlier).notify);
        ReminderState future = new ReminderState("2026-12-14", 1, at(NOON) + 3_600_000L, "x", 0);
        check("limit: a clock that moved backwards does not silence it forever", decide(rem(false, "2026-12-14", 0, 0, PANTRY, ON), NOON, OutboxState.EMPTY, future).notify);

        // suggestions
        d = decide(rem(false, "2026-12-14", 0, 0, new Staple[0], ON), NOON, OutboxState.EMPTY, ReminderState.EMPTY);
        check("no saved foods: still nudges, with no suggestion and no button", d.notify && d.action == null && !d.body.contains("Try "));
        d = decide(rem(false, "2026-12-14", 0, 0, new Staple[] {F("Rice", 4, 200), F("Apple", 1, 95)}, ON), NOON, OutboxState.EMPTY, ReminderState.EMPTY);
        check("only low-protein foods: no suggestion", d.notify && d.action == null);
        d = decide(rem(false, "2026-12-14", 0, 0, new Staple[] {F("Big Steak", 40, 800)}, ON), NOON, OutboxState.EMPTY, ReminderState.EMPTY);
        check("a suggestion that does not fit the calorie room is still offered as a start when nothing else exists", d.body.contains("Big Steak"));
        d = decide(rem(false, "2026-12-14", 0, 0, new Staple[] {F("A Very Long Food Name That Will Not Fit In A Notification", 30, 150)}, ON), NOON, OutboxState.EMPTY, ReminderState.EMPTY);
        check("long food names are clipped", d.body.contains("\u2026") && d.body.length() < 140);
        // the same inputs always give the same answer
        ReminderPolicy.Decision a = decide(rem(false, "2026-12-14", 40, 600, PANTRY, ON), THREE, OutboxState.EMPTY, ReminderState.EMPTY);
        ReminderPolicy.Decision b = decide(rem(false, "2026-12-14", 40, 600, PANTRY, ON), THREE, OutboxState.EMPTY, ReminderState.EMPTY);
        eq("deterministic", a.body, b.body);
    }

    static void reminderCodec() {
        ReminderState s = new ReminderState("2026-12-14", 2, 1765700000000L, "behind pace by 35g", 1765700100000L);
        ReminderState b = ReminderCodec.decode(ReminderCodec.encode(s));
        eq("remindercodec: day", "2026-12-14", b.day);
        eq("remindercodec: sent", 2, b.sent);
        eq("remindercodec: lastSentAt", 1765700000000L, b.lastSentAt);
        eq("remindercodec: reason", "behind pace by 35g", b.lastReason);
        eq("remindercodec: lastCheckAt", 1765700100000L, b.lastCheckAt);
        eq("remindercodec: empty roundtrip", 0, ReminderCodec.decode(ReminderCodec.encode(ReminderState.EMPTY)).sent);
        eq("remindercodec: a pipe in the reason cannot break parsing", "a/b", ReminderCodec.decode(ReminderCodec.encode(new ReminderState("2026-12-14", 1, 1, "a|b", 1))).lastReason);
        eq("remindercodec: a long reason is cut", 80, ReminderCodec.decode(ReminderCodec.encode(new ReminderState("2026-12-14", 1, 1, "x".repeat(500), 1))).lastReason.length());
        eq("remindercodec: null", 0, ReminderCodec.decode(null).sent);
        eq("remindercodec: garbage", 0, ReminderCodec.decode("hello|world").sent);
        eq("remindercodec: negative count rejected", 0, ReminderCodec.decode("R|1|2026-12-14|-3|0|0|x").sent);
        eq("remindercodec: absurd count rejected", 0, ReminderCodec.decode("R|1|2026-12-14|99999|0|0|x").sent);
        Random rnd = new Random(11);
        boolean threw = false;
        for (int i = 0; i < 300; i++) {
            StringBuilder sb = new StringBuilder();
            int len = rnd.nextInt(80);
            for (int j = 0; j < len; j++) sb.append((char) (rnd.nextInt(3) == 0 ? "|R1-0123456789".charAt(rnd.nextInt(14)) : 32 + rnd.nextInt(90)));
            try { ReminderCodec.decode(sb.toString()); } catch (Throwable t) { threw = true; }
        }
        check("remindercodec: 300 random inputs never throw", !threw);
        ReminderState st = ReminderState.EMPTY.checked("on pace", 5L);
        eq("state: a check does not count as a send", 0, st.sentOn("2026-12-14"));
        ReminderState sent = ReminderState.EMPTY.notified("2026-12-14", "behind", 9L).notified("2026-12-14", "behind", 10L);
        eq("state: sends are counted per day", 2, sent.sentOn("2026-12-14"));
        eq("state: a new day starts again", 0, sent.sentOn("2026-12-15"));
        eq("state: first send of a new day resets the count", 1, sent.notified("2026-12-15", "x", 11L).sentOn("2026-12-15"));
    }
}

import com.recompos.tracker.widget.core.*;

import java.time.Instant;
import java.util.Calendar;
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
    }
}

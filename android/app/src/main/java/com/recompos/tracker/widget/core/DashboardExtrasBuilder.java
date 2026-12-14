package com.recompos.tracker.widget.core;

import java.util.HashSet;
import java.util.Set;

public final class DashboardExtrasBuilder {
    public static final long STALE_STEPS_MS = 2L * 60L * 60L * 1000L;

    private DashboardExtrasBuilder() {}

    /**
     * @param sensor    this phone has a step counter
     * @param permitted the user granted the activity-recognition permission (always true below Android 10)
     */
    public static DashboardExtras build(Snapshot snap, String nowDate, OutboxState outbox, StepState steps,
                                        boolean sensor, boolean permitted, long nowMs) {
        DashboardExtras x = new DashboardExtras();
        if (snap == null) return x;

        // ---- steps
        StepsConfig cfg = snap.steps;
        if (cfg == null || !cfg.enabled) {
            x.stepsMode = DashboardExtras.StepsMode.OFF;
            x.stepsNote = "Off \u00B7 turn on in the app";
        } else if (!sensor) {
            x.stepsMode = DashboardExtras.StepsMode.NO_SENSOR;
            x.stepsNote = "No step sensor on this phone";
        } else if (!permitted) {
            x.stepsMode = DashboardExtras.StepsMode.NEEDS_PERMISSION;
            x.stepsNote = "Allow activity access in the app";
        } else if (steps == null || !steps.dayKey.equals(nowDate)) {
            x.stepsMode = DashboardExtras.StepsMode.WAITING;
            x.stepsValue = "0";
            x.stepsTarget = "/ " + Fmt.grouped(cfg.goal);
            x.stepsNote = "counting from the first reading";
        } else {
            long n = StepTracker.stepsFor(steps, nowDate);
            x.stepsMode = DashboardExtras.StepsMode.READY;
            x.stepsValue = Fmt.grouped((int) Math.min(n, Integer.MAX_VALUE));
            x.stepsTarget = "/ " + Fmt.grouped(cfg.goal);
            x.stepsPct = (int) Math.max(0L, Math.min(100L, Math.round((double) n / (double) cfg.goal * 100.0)));
            x.stepsNote = n >= cfg.goal ? "goal reached" : Fmt.grouped((int) (cfg.goal - n)) + " to go";
            long age = nowMs - steps.lastAt;
            if (age > STALE_STEPS_MS) x.stepsNote += " \u00B7 " + Age.label(age);
        }

        // ---- trend weight
        ProgressInfo p = snap.progress;
        if (p != null) {
            x.weightValue = Fmt.tenths(p.trend10);
            x.weightNote = p.hasRate ? Fmt.signedHundredths(p.rate100) + " lb/wk" : "scale " + Fmt.tenths(p.scale10);
        } else {
            x.weightNote = "Log your weight";
        }

        // ---- last meal: a pending widget tap (not yet applied by the app) is newer than anything in the snapshot
        Set<String> applied = new HashSet<String>();
        for (String id : snap.applied) applied.add(id);
        OutboxEntry pending = null;
        for (OutboxEntry e : outbox.entries) {
            if (!OutboxEntry.MEAL.equals(e.type) || !e.date.equals(nowDate) || applied.contains(e.id)) continue;
            if (pending == null || e.at >= pending.at) pending = e;
        }
        if (pending != null) {
            x.lastMeal = Fmt.clip(pending.name, 22) + " \u00B7 " + pending.protein + "g \u00B7 " + Fmt.grouped(pending.calories)
                    + " kcal \u00B7 " + Age.label(nowMs - pending.at);
        } else if (snap.lastMeal != null) {
            LastMeal m = snap.lastMeal;
            x.lastMeal = Fmt.clip(m.name, 22) + " \u00B7 " + m.protein + "g \u00B7 " + Fmt.grouped(m.calories) + " kcal"
                    + (m.time.isEmpty() ? "" : " \u00B7 " + m.time);
        } else {
            x.lastMeal = "No meals logged yet today";
        }
        return x;
    }
}

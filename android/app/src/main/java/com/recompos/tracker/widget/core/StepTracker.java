package com.recompos.tracker.widget.core;

import java.util.Arrays;
import java.util.Calendar;
import java.util.TimeZone;

/**
 * Pure maths for the phone's built-in step counter (TYPE_STEP_COUNTER). No sensors, no clock, no storage.
 *
 * Facts it has to cope with:
 *  - the counter is a running total since the last REBOOT, so "today" is a difference of readings;
 *  - we only read it now and then (alarm ticks, app opens), so the first reading of a day is not exactly at midnight;
 *  - a reboot resets it to near zero; the clock can be changed; the app can go unused for days.
 *
 * Rule at a day change (same boot): the steps taken between the last reading and the new one are split between the two
 * days in proportion to how much of that interval fell on each, so nothing is lost or counted twice.
 */
public final class StepTracker {
    public static final int HISTORY_MAX = 14;

    private StepTracker() {}

    public static StepState sample(StepState s, long cum, long nowMs, TimeZone tz) {
        if (cum < 0 || nowMs < 0) return s;
        String day = DateKey.of(nowMs, tz);

        if (s.dayKey.isEmpty()) {
            // first reading ever: counting starts now
            return new StepState(day, cum, 0L, cum, nowMs, s.histDays, s.histSteps);
        }
        int cmp = day.compareTo(s.dayKey);
        if (cmp < 0) return s; // the clock moved backwards: never corrupt what we know

        if (cmp == 0) {
            if (cum >= s.lastCum) return new StepState(s.dayKey, s.baseline, s.carry, cum, nowMs, s.histDays, s.histSteps);
            // counter reset mid-day (reboot): bank what was counted, restart the baseline at zero
            long banked = s.carry + Math.max(0L, s.lastCum - s.baseline);
            return new StepState(s.dayKey, 0L, banked, cum, nowMs, s.histDays, s.histSteps);
        }

        // a new day: finish the old one
        long finished = s.carry + Math.max(0L, s.lastCum - s.baseline);
        long baseline;
        if (cum >= s.lastCum && s.lastAt > 0) {
            long midnight = startOfDay(nowMs, tz);
            long before = Math.max(0L, midnight - s.lastAt);
            long after = Math.max(0L, nowMs - midnight);
            long delta = cum - s.lastCum;
            long total = before + after;
            long shareToday = total > 0 ? delta * after / total : 0L;
            finished += delta - shareToday;
            baseline = cum - shareToday; // so that today = shareToday right now
        } else if (cum < s.lastCum) {
            baseline = 0L; // rebooted overnight: the counter started again from zero, all of it is today's
        } else {
            baseline = cum;
        }
        String[] days = s.histDays;
        long[] steps = s.histSteps;
        if (finished > 0) {
            int keep = Math.min(days.length, HISTORY_MAX - 1);
            String[] nd = new String[keep + 1];
            long[] ns = new long[keep + 1];
            System.arraycopy(days, days.length - keep, nd, 0, keep);
            System.arraycopy(steps, steps.length - keep, ns, 0, keep);
            nd[keep] = s.dayKey;
            ns[keep] = finished;
            days = nd;
            steps = ns;
        }
        return new StepState(day, baseline, 0L, cum, nowMs, days, steps);
    }

    /** Steps counted for {@code nowDate}; 0 if no reading has been taken today yet. */
    public static long stepsFor(StepState s, String nowDate) {
        if (s == null || !s.dayKey.equals(nowDate)) return 0L;
        return s.carry + Math.max(0L, s.lastCum - s.baseline);
    }

    static long startOfDay(long nowMs, TimeZone tz) {
        Calendar c = Calendar.getInstance(tz);
        c.setTimeInMillis(nowMs);
        c.set(Calendar.HOUR_OF_DAY, 0);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        return c.getTimeInMillis();
    }

    /** Defensive copy helper for tests. */
    static String describe(StepState s) {
        return s.dayKey + " base=" + s.baseline + " carry=" + s.carry + " last=" + s.lastCum + " hist=" + Arrays.toString(s.histDays);
    }
}

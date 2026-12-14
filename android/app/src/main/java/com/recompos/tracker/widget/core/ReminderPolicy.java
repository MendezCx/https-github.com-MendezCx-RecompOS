package com.recompos.tracker.widget.core;

import java.util.Calendar;
import java.util.List;
import java.util.TimeZone;

/**
 * Decides, at each check, whether to nudge about protein. Pure: no clock, no Android.
 *
 * The rule is "behind pace", not "below target": the expected amount rises from 0 three hours before your first check to your
 * full floor just after your last check. It stays silent when you are on pace, once you have hit your floor, in hidden mode
 * (there are no nutrition numbers to judge), outside your hours, and after three nudges a day.
 */
public final class ReminderPolicy {
    public static final int MAX_PER_DAY = 3;
    public static final long MIN_GAP_MS = 90L * 60L * 1000L;
    public static final int MIN_BEHIND_G = 20;

    public static final class Decision {
        public final boolean notify;
        public final String reason;
        public final String title;
        public final String body;
        public final Staple action; // optional one-tap "Log" button, may be null

        Decision(boolean notify, String reason, String title, String body, Staple action) {
            this.notify = notify;
            this.reason = reason;
            this.title = title;
            this.body = body;
            this.action = action;
        }

        static Decision silent(String reason) {
            return new Decision(false, reason, "", "", null);
        }
    }

    private ReminderPolicy() {}

    public static double hoursOfDay(long nowMs, TimeZone tz) {
        Calendar c = Calendar.getInstance(tz);
        c.setTimeInMillis(nowMs);
        return c.get(Calendar.HOUR_OF_DAY) + c.get(Calendar.MINUTE) / 60.0;
    }

    /** How much protein you "should" have by now: 0 at (first check - 3h), your full floor at (last check + 1h). */
    public static int expectedProtein(int floor, double nowHours, int start, int end) {
        double from = start - 3.0;
        double to = end + 1.0;
        double f = (nowHours - from) / (to - from);
        f = Math.max(0.0, Math.min(1.0, f));
        return (int) Math.round(floor * f);
    }

    public static Decision decide(Snapshot snap, String today, OutboxState outbox, ReminderState state, long nowMs, TimeZone tz) {
        if (snap == null || snap.reminders == null || !snap.reminders.enabled) return Decision.silent("off");
        if (snap.hidden) return Decision.silent("hidden mode: no nutrition numbers");
        int start = snap.reminders.startHour;
        int end = snap.reminders.endHour;
        double now = hoursOfDay(nowMs, tz);
        if (now < start || now >= end + 1.0) return Decision.silent("outside your hours");
        int floor = snap.proteinFloor;
        if (floor <= 0) return Decision.silent("no protein floor set");

        int[] pending = OutboxLogic.pendingTotals(outbox, today, snap.applied);
        boolean fresh = snap.date.equals(today); // a snapshot from yesterday says nothing about today's totals
        int protein = Math.max(0, (fresh ? snap.protein : 0) + pending[0]);
        int calories = Math.max(0, (fresh ? snap.calories : 0) + pending[1]);
        if (protein >= floor) return Decision.silent("floor reached");

        if (state.sentOn(today) >= MAX_PER_DAY) return Decision.silent("already sent " + MAX_PER_DAY + " today");
        if (state.lastSentAt > 0 && nowMs - state.lastSentAt >= 0 && nowMs - state.lastSentAt < MIN_GAP_MS) return Decision.silent("one was sent very recently");

        int gap = floor - protein;
        int expected = expectedProtein(floor, now, start, end);
        int behind = Math.max(0, expected - protein);
        boolean lastCall = now >= end;
        int threshold = Math.max(MIN_BEHIND_G, (int) Math.round(floor * 0.10));
        if (lastCall ? gap < threshold : behind < threshold) {
            return Decision.silent("on pace (" + protein + "/" + floor + "g, behind " + behind + "g)");
        }

        String lead;
        if (lastCall) lead = "Last call: " + gap + "g to reach your " + floor + "g floor (" + protein + "g so far).";
        else if (protein == 0) lead = "Nothing logged yet. Your floor is " + floor + "g today.";
        else lead = "You're " + behind + "g behind pace: " + protein + " of " + floor + "g so far.";

        int target = lastCall ? gap : Math.min(gap, Math.max(behind, threshold));
        int calRoom = Math.max(0, snap.calMax - calories);
        List<GapSuggest.Suggestion> picks = GapSuggest.pick(snap.staples, target, calRoom, 1);
        Staple action = null;
        String body = lead;
        if (!picks.isEmpty()) {
            GapSuggest.Suggestion p = picks.get(0);
            StringBuilder names = new StringBuilder();
            for (int i = 0; i < p.items.length; i++) {
                if (i > 0) names.append(" + ");
                names.append(Fmt.clip(p.items[i].name, 22));
            }
            body += " " + (p.partial ? "A start: " : "Try ") + names + " (" + p.protein + "g).";
            action = p.items[0];
        }
        return new Decision(true, (lastCall ? "last call" : "behind pace") + " by " + (lastCall ? gap : behind) + "g", "Protein check-in", body, action);
    }
}

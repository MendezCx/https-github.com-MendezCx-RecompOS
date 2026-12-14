package com.recompos.tracker.widget.core;

/** Rejects malformed snapshots so a bad call can never put nonsense on a widget. */
public final class SnapshotValidator {
    private SnapshotValidator() {}

    /** @return null when valid, otherwise a short reason. */
    public static String validate(Snapshot s) {
        if (s == null) return "null";
        if (s.schemaVersion != Snapshot.SCHEMA) return "unsupported-schema";
        if (s.sessionId == null || s.sessionId.isEmpty() || s.sessionId.length() > 64) return "bad-session";
        if (s.seq < 1) return "bad-seq";
        if (!DateKey.isValid(s.date)) return "bad-date";
        if (s.workout != null) {
            String w = s.workout.problem();
            if (w != null) return w;
        }
        if (s.steps != null) {
            String st = s.steps.problem();
            if (st != null) return st;
        }
        if (s.reminders != null) {
            String rp = s.reminders.problem();
            if (rp != null) return rp;
        }
        if (!SizeClass.isValidPref(s.layout)) return "bad-layout";
        if (s.hidden) {
            // Hidden mode must carry no nutrition/weight data at all. Reject (do not just ignore) any that sneaks in.
            if (s.staples.length > 0 || s.progress != null || s.applied.length > 0 || s.lastMeal != null) return "hidden-with-data";
            return null;
        }
        if (s.lastMeal != null) {
            String m = s.lastMeal.problem();
            if (m != null) return m;
        }
        if (s.dayType.length() > 40) return "bad-daytype";
        if (s.protein < 0 || s.protein > 20000) return "bad-protein";
        if (s.calories < 0 || s.calories > 100000) return "bad-calories";
        if (s.proteinFloor < 0 || s.proteinFloor > 5000) return "bad-protein-floor";
        if (s.proteinMax < 1 || s.proteinMax > 5000) return "bad-protein-max";
        if (s.calMin < 0 || s.calMin > 100000) return "bad-cal-min";
        if (s.calMax < 1 || s.calMax > 100000) return "bad-cal-max";
        if (s.applied.length > 50) return "too-many-applied";
        for (String id : s.applied) if (!IdRules.isValid(id)) return "bad-applied-id";
        if (s.staples.length > 4) return "too-many-staples";
        for (Staple st : s.staples) {
            if (st == null) return "bad-staple";
            String p = st.problem();
            if (p != null) return p;
        }
        if (s.progress != null) {
            String p = s.progress.problem();
            if (p != null) return p;
        }
        return null;
    }
}

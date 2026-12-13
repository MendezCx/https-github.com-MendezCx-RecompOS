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
        if (s.hidden) return null; // nothing else is stored or shown while hidden
        if (s.dayType.length() > 40) return "bad-daytype";
        if (s.protein < 0 || s.protein > 20000) return "bad-protein";
        if (s.calories < 0 || s.calories > 100000) return "bad-calories";
        if (s.proteinFloor < 0 || s.proteinFloor > 5000) return "bad-protein-floor";
        if (s.proteinMax < 1 || s.proteinMax > 5000) return "bad-protein-max";
        if (s.calMin < 0 || s.calMin > 100000) return "bad-cal-min";
        if (s.calMax < 1 || s.calMax > 100000) return "bad-cal-max";
        return null;
    }
}

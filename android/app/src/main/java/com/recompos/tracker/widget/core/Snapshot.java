package com.recompos.tracker.widget.core;

/**
 * One-way, disposable projection of the app's state for home-screen widgets.
 * React is the only writer. This is NEVER the source of truth; it is rebuilt on every app launch.
 * Pure Java on purpose (no android.* imports) so it can be tested with a plain JDK.
 */
public final class Snapshot {
    public static final int SCHEMA = 1;

    public final int schemaVersion;
    public final String sessionId;
    public final long seq;
    public final String date;      // device-local day the numbers belong to, "yyyy-MM-dd"
    public final boolean hidden;   // user chose to hide nutrition numbers on widgets
    public final String dayType;
    public final int protein;
    public final int proteinFloor;
    public final int proteinMax;
    public final int calories;
    public final int calMin;
    public final int calMax;

    public Snapshot(int schemaVersion, String sessionId, long seq, String date, boolean hidden,
                    String dayType, int protein, int proteinFloor, int proteinMax,
                    int calories, int calMin, int calMax) {
        this.schemaVersion = schemaVersion;
        this.sessionId = sessionId;
        this.seq = seq;
        this.date = date;
        this.hidden = hidden;
        this.dayType = dayType == null ? "" : dayType;
        this.protein = protein;
        this.proteinFloor = proteinFloor;
        this.proteinMax = proteinMax;
        this.calories = calories;
        this.calMin = calMin;
        this.calMax = calMax;
    }
}

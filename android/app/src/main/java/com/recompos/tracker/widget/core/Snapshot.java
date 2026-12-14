package com.recompos.tracker.widget.core;

/**
 * One-way, disposable projection of the app's state for home-screen widgets.
 * React is the only writer. This is NEVER the source of truth; it is rebuilt on every app launch.
 * Pure Java on purpose (no android.* imports) so it can be tested with a plain JDK.
 *
 * Phase 2/3 blocks are additive (schemaVersion stays 1): a snapshot without them is still valid and the
 * widgets that need them show "open the app" until the app publishes.
 */
public final class Snapshot {
    public static final int SCHEMA = 1;

    public final int schemaVersion;
    public final String sessionId;
    public final long seq;
    public final String date;      // device-local day the numbers belong to, "yyyy-MM-dd"
    public final boolean hidden;   // user chose to hide nutrition + weight on widgets
    public final String dayType;
    public final int protein;
    public final int proteinFloor;
    public final int proteinMax;
    public final int calories;
    public final int calMin;
    public final int calMax;

    /** Widget-logged action ids that the app has already applied to its data but native has not yet cleared. */
    public final String[] applied;
    public final Staple[] staples;
    public final WorkoutPlan workout;   // nullable
    public final ProgressInfo progress; // nullable
    public final LastMeal lastMeal;     // nullable; absent in hidden mode
    public final StepsConfig steps;     // nullable
    public final String layout;         // "auto" (default), "roomy" or "compact"
    public final RemindersConfig reminders; // nullable

    public Snapshot(int schemaVersion, String sessionId, long seq, String date, boolean hidden,
                    String dayType, int protein, int proteinFloor, int proteinMax,
                    int calories, int calMin, int calMax) {
        this(schemaVersion, sessionId, seq, date, hidden, dayType, protein, proteinFloor, proteinMax,
                calories, calMin, calMax, new String[0], new Staple[0], null, null);
    }

    public Snapshot(int schemaVersion, String sessionId, long seq, String date, boolean hidden,
                    String dayType, int protein, int proteinFloor, int proteinMax,
                    int calories, int calMin, int calMax,
                    String[] applied, Staple[] staples, WorkoutPlan workout, ProgressInfo progress) {
        this(schemaVersion, sessionId, seq, date, hidden, dayType, protein, proteinFloor, proteinMax, calories, calMin, calMax,
                applied, staples, workout, progress, null, null, "auto");
    }

    public Snapshot(int schemaVersion, String sessionId, long seq, String date, boolean hidden,
                    String dayType, int protein, int proteinFloor, int proteinMax,
                    int calories, int calMin, int calMax,
                    String[] applied, Staple[] staples, WorkoutPlan workout, ProgressInfo progress,
                    LastMeal lastMeal, StepsConfig steps, String layout) {
        this(schemaVersion, sessionId, seq, date, hidden, dayType, protein, proteinFloor, proteinMax, calories, calMin, calMax,
                applied, staples, workout, progress, lastMeal, steps, layout, null);
    }

    public Snapshot(int schemaVersion, String sessionId, long seq, String date, boolean hidden,
                    String dayType, int protein, int proteinFloor, int proteinMax,
                    int calories, int calMin, int calMax,
                    String[] applied, Staple[] staples, WorkoutPlan workout, ProgressInfo progress,
                    LastMeal lastMeal, StepsConfig steps, String layout, RemindersConfig reminders) {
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
        this.applied = applied == null ? new String[0] : applied;
        this.staples = staples == null ? new Staple[0] : staples;
        this.workout = workout;
        this.progress = progress;
        this.lastMeal = lastMeal;
        this.steps = steps;
        this.layout = layout == null || layout.isEmpty() ? "auto" : layout;
        this.reminders = reminders;
    }
}

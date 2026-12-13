package com.recompos.tracker.widget.core;

/** Everything a widget needs to draw, already decided and formatted. The Android layer only copies these onto views. */
public final class WidgetViewModel {
    public enum State {
        /** No valid snapshot yet (fresh install, data cleared, or schema we do not understand). */
        UNINITIALIZED,
        /** User chose to hide nutrition numbers on widgets. */
        HIDDEN,
        /** Snapshot is for today. */
        READY,
        /** Snapshot is from another day (app not opened since midnight): show a fresh, empty day. */
        NEW_DAY
    }

    public State state = State.UNINITIALIZED;
    public String emptyMessage = "";
    public String dateLabel = "";      // "12/13"
    public String dayType = "";

    public int protein;
    public String proteinText = "0";
    public String proteinTargetText = "/ 0g";
    public int proteinPct;
    public boolean proteinHit;
    public String proteinBadge = "";

    public int calories;
    public String caloriesText = "0";
    public String caloriesTargetText = "/ 0";
    public int caloriesPct;
    public boolean caloriesOver;
    public String caloriesBadge = "";

    public String contentDescription = "";

    public boolean showsNumbers() {
        return state == State.READY || state == State.NEW_DAY;
    }
}

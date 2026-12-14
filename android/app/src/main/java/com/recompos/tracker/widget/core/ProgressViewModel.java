package com.recompos.tracker.widget.core;

/** What the 4x2 progress / trend-weight widget draws. */
public final class ProgressViewModel {
    public enum State { UNINITIALIZED, HIDDEN, EMPTY, READY }

    public State state = State.UNINITIALIZED;
    public String emptyMessage = "";
    public String trendText = "";        // "161.4"
    public String rateText = "";         // "-0.42 lb/week" or ""
    public String goalText = "";         // "0.4 lb above 161"
    public String scaleText = "";        // "scale 161.8 · today"
    public String staleText = "";        // "as of 12/13" when the snapshot is from an earlier day
    public int[] px = new int[0];
    public int[] py = new int[0];
    public String contentDescription = "";
}

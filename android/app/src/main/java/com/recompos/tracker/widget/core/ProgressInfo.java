package com.recompos.tracker.widget.core;

/** Trend-weight summary. Weights are stored as tenths of a pound (161.4 lb -> 1614) so no floating point crosses the boundary. */
public final class ProgressInfo {
    public final int trend10;
    public final int scale10;
    public final String scaleDate;
    public final boolean hasRate;
    public final int rate100;   // lb per week x 100
    public final int goal10;
    public final int[] px;      // day offsets from the snapshot date (<= 0)
    public final int[] py;      // trend weight x 10

    public ProgressInfo(int trend10, int scale10, String scaleDate, boolean hasRate, int rate100, int goal10, int[] px, int[] py) {
        this.trend10 = trend10;
        this.scale10 = scale10;
        this.scaleDate = scaleDate == null ? "" : scaleDate;
        this.hasRate = hasRate;
        this.rate100 = rate100;
        this.goal10 = goal10;
        this.px = px == null ? new int[0] : px;
        this.py = py == null ? new int[0] : py;
    }

    public String problem() {
        if (trend10 < 400 || trend10 > 7000) return "bad-trend";
        if (scale10 < 400 || scale10 > 7000) return "bad-scale";
        if (scaleDate.length() > 0 && !DateKey.isValid(scaleDate)) return "bad-scale-date";
        if (rate100 < -5000 || rate100 > 5000) return "bad-rate";
        if (goal10 < 0 || goal10 > 7000) return "bad-goal";
        if (px.length != py.length || px.length > 60) return "bad-series-length";
        int prev = Integer.MIN_VALUE;
        for (int i = 0; i < px.length; i++) {
            if (px[i] > 0 || px[i] < -400 || px[i] < prev) return "bad-series-x";
            if (py[i] < 400 || py[i] > 7000) return "bad-series-y";
            prev = px[i];
        }
        return null;
    }
}

package com.recompos.tracker.widget.core;

/** "just now", "5 min ago", "2 h ago". */
public final class Age {
    private Age() {}

    public static String label(long millis) {
        if (millis < 0) return "just now";
        long min = millis / 60000L;
        if (min < 1) return "just now";
        if (min < 60) return min + " min ago";
        long h = min / 60;
        if (h < 48) return h + " h ago";
        return (h / 24) + " d ago";
    }
}

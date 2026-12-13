package com.recompos.tracker.widget.core;

/** Strict allowlist for widget deep links. Anything else is ignored. */
public final class LaunchTarget {
    private LaunchTarget() {}

    public static final String DASHBOARD = "dashboard";
    public static final String NUTRITION = "nutrition";
    public static final String WORKOUT = "workout";
    public static final String PROGRESS = "progress";

    public static String validate(String raw) {
        if (raw == null) return null;
        switch (raw) {
            case DASHBOARD:
            case NUTRITION:
            case WORKOUT:
            case PROGRESS:
                return raw;
            default:
                return null; // exact match only: no trimming, no case folding, no paths
        }
    }
}

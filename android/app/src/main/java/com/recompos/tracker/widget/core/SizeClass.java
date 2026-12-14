package com.recompos.tracker.widget.core;

/**
 * Picks the compact or roomy layout from the size the launcher actually gave the widget.
 * A launcher may hand a "2x2" far more height than the minimum, so a fixed small layout leaves it mostly empty.
 * The user can also force a layout (setting), which is the safety net if this guess is wrong on their launcher.
 */
public final class SizeClass {
    public static final int TODAY_ROOMY_DP = 160;      // natural height of the roomy 2x2 layout
    public static final int DASHBOARD_ROOMY_DP = 170;  // natural height of the roomy 4x2 layout

    public enum Layout { COMPACT, ROOMY }

    private SizeClass() {}

    /** In portrait the widget is as tall as the launcher's MAX height; in landscape, as tall as its MIN height. */
    public static int heightDp(boolean portrait, int minHeightDp, int maxHeightDp) {
        int primary = portrait ? maxHeightDp : minHeightDp;
        int fallback = portrait ? minHeightDp : maxHeightDp;
        return primary > 0 ? primary : Math.max(0, fallback);
    }

    /** @param pref "auto", "roomy", "compact" (anything else means auto). Unknown size (0) is treated as compact: it can never clip. */
    public static Layout choose(String pref, int heightDp, int neededDp) {
        if ("roomy".equals(pref)) return Layout.ROOMY;
        if ("compact".equals(pref)) return Layout.COMPACT;
        return heightDp >= neededDp ? Layout.ROOMY : Layout.COMPACT;
    }

    public static boolean isValidPref(String pref) {
        return pref == null || pref.isEmpty() || "auto".equals(pref) || "roomy".equals(pref) || "compact".equals(pref);
    }
}

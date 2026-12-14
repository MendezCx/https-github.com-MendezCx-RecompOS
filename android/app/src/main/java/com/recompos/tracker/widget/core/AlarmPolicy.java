package com.recompos.tracker.widget.core;

/** Battery rule: the midnight alarm exists only while at least one RecompOS widget is on a home screen. */
public final class AlarmPolicy {
    /** How often the (non-waking) step refresh is requested while a dashboard widget shows steps. */
    public static final long STEP_TICK_MS = 30L * 60L * 1000L;

    private AlarmPolicy() {}

    /** @param totalWidgets instances across ALL widget providers (onDisabled fires per provider). */
    public static boolean shouldRemainArmed(int totalWidgets) {
        return totalWidgets > 0;
    }

    /** The step refresh alarm exists only while tracking is on AND a widget that shows steps is on a home screen. */
    public static boolean shouldTickSteps(boolean stepsEnabled, int dashboardWidgets) {
        return stepsEnabled && dashboardWidgets > 0;
    }

    /** The reminder alarm exists only while check-ins are on and there are nutrition numbers to judge. */
    public static boolean shouldRemind(boolean enabled, boolean hidden) {
        return enabled && !hidden;
    }

    /** One wake-up a day is worth it for an accurate step baseline and an on-time rollover; otherwise stay non-waking. */
    public static boolean midnightShouldWake(boolean stepsEnabled) {
        return stepsEnabled;
    }
}

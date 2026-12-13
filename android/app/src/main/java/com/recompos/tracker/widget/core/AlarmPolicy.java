package com.recompos.tracker.widget.core;

/** Battery rule: the midnight alarm exists only while at least one RecompOS widget is on a home screen. */
public final class AlarmPolicy {
    private AlarmPolicy() {}

    /** @param totalWidgets instances across ALL widget providers (onDisabled fires per provider). */
    public static boolean shouldRemainArmed(int totalWidgets) {
        return totalWidgets > 0;
    }
}

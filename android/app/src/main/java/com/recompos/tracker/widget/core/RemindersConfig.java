package com.recompos.tracker.widget.core;

/** The person's choice for protein check-ins. Native does nothing at all unless enabled is true. */
public final class RemindersConfig {
    public final boolean enabled;
    public final int startHour;
    public final int endHour;

    public RemindersConfig(boolean enabled, int startHour, int endHour) {
        this.enabled = enabled;
        this.startHour = startHour;
        this.endHour = endHour;
    }

    public String problem() {
        if (startHour < 0 || startHour > 23 || endHour < 0 || endHour > 23) return "bad-reminder-hours";
        if (endHour < startHour) return "bad-reminder-order";
        return null;
    }
}

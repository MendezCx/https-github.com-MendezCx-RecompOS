package com.recompos.tracker.widget.core;

/** The user's step-tracking choice, sent by the app. Native never counts steps unless enabled is true. */
public final class StepsConfig {
    public final boolean enabled;
    public final int goal;

    public StepsConfig(boolean enabled, int goal) {
        this.enabled = enabled;
        this.goal = goal;
    }

    public String problem() {
        return goal >= 1 && goal <= 200000 ? null : "bad-step-goal";
    }
}

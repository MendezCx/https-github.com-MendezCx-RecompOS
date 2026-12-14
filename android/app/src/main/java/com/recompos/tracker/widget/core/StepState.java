package com.recompos.tracker.widget.core;

/**
 * What native remembers to turn the phone's cumulative step counter into "steps today".
 * The hardware counter only ever reports the total since the phone last booted, so today's steps are derived:
 *     today = carry + (lastCum - baseline)
 * Immutable.
 */
public final class StepState {
    public static final StepState EMPTY = new StepState("", 0L, 0L, 0L, 0L, new String[0], new long[0]);

    public final String dayKey;    // the local day these numbers belong to ("" = no reading yet)
    public final long baseline;    // counter value that corresponds to 0 steps today (since the current boot)
    public final long carry;       // steps already counted today before the counter reset (a reboot)
    public final long lastCum;     // latest counter reading
    public final long lastAt;      // epoch ms of that reading
    public final String[] histDays;   // finished earlier days, oldest first
    public final long[] histSteps;

    public StepState(String dayKey, long baseline, long carry, long lastCum, long lastAt, String[] histDays, long[] histSteps) {
        this.dayKey = dayKey == null ? "" : dayKey;
        this.baseline = baseline;
        this.carry = carry;
        this.lastCum = lastCum;
        this.lastAt = lastAt;
        this.histDays = histDays == null ? new String[0] : histDays;
        this.histSteps = histSteps == null ? new long[0] : histSteps;
    }
}

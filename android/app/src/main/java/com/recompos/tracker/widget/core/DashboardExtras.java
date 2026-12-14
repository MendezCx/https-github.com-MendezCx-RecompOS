package com.recompos.tracker.widget.core;

/** The extra rows on the roomy 4x2 dashboard: steps, trend weight and the last logged meal. */
public final class DashboardExtras {
    public enum StepsMode { OFF, NO_SENSOR, NEEDS_PERMISSION, WAITING, READY }

    public StepsMode stepsMode = StepsMode.OFF;
    public String stepsValue = "-";
    public String stepsTarget = "";
    public String stepsNote = "";
    public int stepsPct;

    public String weightValue = "-";
    public String weightNote = "";

    public String lastMeal = "";
}

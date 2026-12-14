package com.recompos.tracker.widget.core;

/** The most recent meal logged today, for the dashboard's last-meal strip. Absent in hidden mode. */
public final class LastMeal {
    public final String name;
    public final int protein;
    public final int calories;
    public final String time;   // label such as "2:41 PM", may be empty

    public LastMeal(String name, int protein, int calories, String time) {
        this.name = name == null ? "" : name;
        this.protein = protein;
        this.calories = calories;
        this.time = time == null ? "" : time;
    }

    public String problem() {
        if (name.length() < 1 || name.length() > 40) return "bad-lastmeal-name";
        if (protein < 0 || protein > 2000) return "bad-lastmeal-protein";
        if (calories < 0 || calories > 20000) return "bad-lastmeal-calories";
        if (time.length() > 12) return "bad-lastmeal-time";
        return null;
    }
}

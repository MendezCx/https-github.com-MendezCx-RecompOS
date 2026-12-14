package com.recompos.tracker.widget.core;

/** The most recent widget-logged meal, kept so the widget can say what it logged and offer a precise Undo. */
public final class LastAction {
    public final String id;
    public final String name;
    public final int protein;
    public final int calories;
    public final int carbs;
    public final int fats;
    public final String date;
    public final long at;

    public LastAction(String id, String name, int protein, int calories, int carbs, int fats, String date, long at) {
        this.id = id;
        this.name = name == null ? "" : name;
        this.protein = protein;
        this.calories = calories;
        this.carbs = carbs;
        this.fats = fats;
        this.date = date;
        this.at = at;
    }
}

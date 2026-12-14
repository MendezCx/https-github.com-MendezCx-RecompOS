package com.recompos.tracker.widget.core;

/** One pending widget action waiting for the app to apply it to its own data. Immutable. */
public final class OutboxEntry {
    public static final String MEAL = "meal";
    public static final String UNDO = "undo";

    public final String id;      // unique per tap: the idempotency key the app records once applied
    public final String type;    // MEAL or UNDO
    public final String date;    // device-local day at TAP time, so a 23:59 tap lands on the right day
    public final long at;
    public final String name;
    public final int protein;
    public final int calories;
    public final int carbs;
    public final int fats;
    public final String undoOf;  // for UNDO: the id of the meal action being reverted, else ""

    public OutboxEntry(String id, String type, String date, long at, String name,
                       int protein, int calories, int carbs, int fats, String undoOf) {
        this.id = id;
        this.type = type;
        this.date = date;
        this.at = at;
        this.name = name == null ? "" : name;
        this.protein = protein;
        this.calories = calories;
        this.carbs = carbs;
        this.fats = fats;
        this.undoOf = undoOf == null ? "" : undoOf;
    }

    /** @return null when well-formed. */
    public String problem() {
        if (!IdRules.isValid(id)) return "bad-id";
        if (!MEAL.equals(type) && !UNDO.equals(type)) return "bad-type";
        if (!DateKey.isValid(date)) return "bad-date";
        if (at < 0) return "bad-time";
        if (name.length() < 1 || name.length() > 80) return "bad-name";
        if (protein < 0 || protein > 2000 || calories < 0 || calories > 20000 || carbs < 0 || carbs > 2000 || fats < 0 || fats > 2000) {
            return "bad-macros";
        }
        if (UNDO.equals(type) && !IdRules.isValid(undoOf)) return "bad-undo-target";
        return null;
    }
}

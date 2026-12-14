package com.recompos.tracker.widget.core;

/** A saved food shown as a quick-log button. Values are copied into the outbox at tap time. */
public final class Staple {
    public final String id;
    public final String name;
    public final int protein;
    public final int calories;
    public final int carbs;
    public final int fats;

    public Staple(String id, String name, int protein, int calories, int carbs, int fats) {
        this.id = id;
        this.name = name == null ? "" : name;
        this.protein = protein;
        this.calories = calories;
        this.carbs = carbs;
        this.fats = fats;
    }

    /** @return null when valid, otherwise a short reason. */
    public String problem() {
        if (!IdRules.isValid(id)) return "bad-staple-id";
        if (name.length() < 1 || name.length() > 40) return "bad-staple-name";
        if (protein < 0 || protein > 2000) return "bad-staple-protein";
        if (calories < 0 || calories > 20000) return "bad-staple-calories";
        if (carbs < 0 || carbs > 2000) return "bad-staple-carbs";
        if (fats < 0 || fats > 2000) return "bad-staple-fats";
        return null;
    }
}

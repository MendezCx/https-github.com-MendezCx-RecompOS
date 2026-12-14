package com.recompos.tracker.widget.core;

/** "Next workout" shown on the workout widget: the template plus each exercise's last performance and suggestion. */
public final class WorkoutPlan {
    public static final class Item {
        public final String name;
        public final String last;
        public final String hint;

        public Item(String name, String last, String hint) {
            this.name = name == null ? "" : name;
            this.last = last == null ? "" : last;
            this.hint = hint == null ? "" : hint;
        }
    }

    public final String templateId;
    public final String templateName;
    public final Item[] items;

    public WorkoutPlan(String templateId, String templateName, Item[] items) {
        this.templateId = templateId;
        this.templateName = templateName == null ? "" : templateName;
        this.items = items == null ? new Item[0] : items;
    }

    public String problem() {
        if (!IdRules.isValid(templateId)) return "bad-template-id";
        if (templateName.length() < 1 || templateName.length() > 40) return "bad-template-name";
        if (items.length > 5) return "too-many-workout-items";
        for (Item it : items) {
            if (it == null || it.name.length() < 1 || it.name.length() > 60) return "bad-workout-item-name";
            if (it.last.length() > 80) return "bad-workout-item-last";
            if (it.hint.length() > 40) return "bad-workout-item-hint";
        }
        return null;
    }
}

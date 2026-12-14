package com.recompos.tracker.widget.core;

/** What the 4x2 quick-log widget draws. */
public final class QuickLogViewModel {
    public enum State { UNINITIALIZED, HIDDEN, NO_FOODS, READY }

    public static final class Button {
        public final String id;
        public final String name;       // clipped for the button
        public final String macros;     // "24g · 120 kcal"
        public final Staple staple;     // exact values captured into the tap's PendingIntent

        public Button(Staple st) {
            this.staple = st;
            this.id = st.id;
            this.name = Fmt.clip(st.name, 18);
            this.macros = st.protein + "g \u00B7 " + Fmt.grouped(st.calories) + " kcal";
        }
    }

    public State state = State.UNINITIALIZED;
    public String emptyMessage = "";
    public String dateLabel = "";
    public String summary = "";             // "24g P · 520 kcal today"
    public Button[] buttons = new Button[0];
    public String status = "";              // "✓ Logged X · 24g · 120 kcal" or a hint
    public boolean showUndo;
    public String undoForActionId = "";
    public String contentDescription = "";
}

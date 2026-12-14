package com.recompos.tracker.widget.core;

/** What the 4x2 workout companion draws. */
public final class WorkoutViewModel {
    public enum State { UNINITIALIZED, EMPTY, READY }

    public State state = State.UNINITIALIZED;
    public String emptyMessage = "";
    public String title = "";            // "Next: Push A"
    public String templateId = "";       // for the deep link
    public String[] names = new String[0];
    public String[] lasts = new String[0];
    public String[] hints = new String[0];
    public String contentDescription = "";
}

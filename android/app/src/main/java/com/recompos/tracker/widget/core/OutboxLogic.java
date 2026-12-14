package com.recompos.tracker.widget.core;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * The rules for widget-logged meals. Pure functions: no clock, no storage, no Android.
 * Guarantees: one tap = at most one entry; rapid double taps collapse; a meal can be undone exactly once,
 * by exact action id; nothing is ever dropped except by an acknowledgement or a backup restore.
 */
public final class OutboxLogic {
    public static final long DEBOUNCE_MS = 1500L;
    public static final long UNDO_WINDOW_MS = 10L * 60L * 1000L;
    public static final int MAX_ENTRIES = 200;
    public static final long PRUNE_AFTER_MS = 90L * 24L * 60L * 60L * 1000L;

    private OutboxLogic() {}

    public enum TapOutcome { LOGGED, DEBOUNCED, DUPLICATE_ID, INVALID, FULL }
    public enum UndoOutcome { REMOVED_PENDING, ENQUEUED_UNDO, NOTHING, STALE_BUTTON, TOO_OLD, FULL }

    public static final class TapResult {
        public final TapOutcome outcome;
        public final OutboxState state;
        public TapResult(TapOutcome o, OutboxState s) { outcome = o; state = s; }
    }

    public static final class UndoResult {
        public final UndoOutcome outcome;
        public final OutboxState state;
        public UndoResult(UndoOutcome o, OutboxState s) { outcome = o; state = s; }
    }

    /** @param date the device-local day AT TAP TIME. Values are copied from the staple the user actually saw. */
    public static TapResult tap(OutboxState s, Staple staple, String actionId, String date, long now) {
        if (staple == null || staple.problem() != null || !IdRules.isValid(actionId) || !DateKey.isValid(date)) {
            return new TapResult(TapOutcome.INVALID, s);
        }
        if (s.contains(actionId)) return new TapResult(TapOutcome.DUPLICATE_ID, s);
        long since = now - s.lastTapAt;
        if (staple.id.equals(s.lastTapKey) && since >= 0 && since < DEBOUNCE_MS) {
            return new TapResult(TapOutcome.DEBOUNCED, s);
        }
        if (s.entries.size() >= MAX_ENTRIES) return new TapResult(TapOutcome.FULL, s);

        OutboxEntry e = new OutboxEntry(actionId, OutboxEntry.MEAL, date, now, staple.name,
                staple.protein, staple.calories, staple.carbs, staple.fats, "");
        List<OutboxEntry> next = new ArrayList<OutboxEntry>(s.entries);
        next.add(e);
        LastAction last = new LastAction(actionId, staple.name, staple.protein, staple.calories, staple.carbs, staple.fats, date, now);
        return new TapResult(TapOutcome.LOGGED, s.withEntries(next).withLast(last).withTap(staple.id, now));
    }

    /**
     * @param forActionId the action the Undo button was drawn for. If a newer meal has been logged since,
     *                    the button is stale and does nothing, so Undo can never revert the wrong meal.
     * @param undoActionId a fresh id for the undo itself (needed only if the meal was already handed to the app)
     */
    public static UndoResult undo(OutboxState s, String forActionId, String undoActionId, long now) {
        LastAction l = s.last;
        if (l == null) return new UndoResult(UndoOutcome.NOTHING, s);
        if (forActionId == null || !l.id.equals(forActionId)) return new UndoResult(UndoOutcome.STALE_BUTTON, s);
        if (now - l.at > UNDO_WINDOW_MS) return new UndoResult(UndoOutcome.TOO_OLD, s.withLast(null));

        // Case 1: the app has not taken the meal yet. Just remove it; it will never be applied.
        List<OutboxEntry> next = new ArrayList<OutboxEntry>();
        boolean removed = false;
        for (OutboxEntry e : s.entries) {
            if (OutboxEntry.MEAL.equals(e.type) && e.id.equals(l.id)) removed = true;
            else next.add(e);
        }
        if (removed) {
            return new UndoResult(UndoOutcome.REMOVED_PENDING, s.withEntries(next).withLast(null).withTap("", 0L));
        }
        // Case 2: the app already applied (and we cleared) it. Queue an exact, idempotent undo for that meal id.
        if (!IdRules.isValid(undoActionId) || s.contains(undoActionId)) return new UndoResult(UndoOutcome.NOTHING, s);
        if (s.entries.size() >= MAX_ENTRIES) return new UndoResult(UndoOutcome.FULL, s);
        OutboxEntry u = new OutboxEntry(undoActionId, OutboxEntry.UNDO, l.date, now, l.name,
                l.protein, l.calories, l.carbs, l.fats, l.id);
        next.add(u);
        return new UndoResult(UndoOutcome.ENQUEUED_UNDO, s.withEntries(next).withLast(null).withTap("", 0L));
    }

    /** Remove exactly these ids (the app confirmed it persisted AND published them). Unknown ids are ignored. */
    public static OutboxState ack(OutboxState s, Set<String> ids) {
        if (ids == null || ids.isEmpty()) return s;
        List<OutboxEntry> next = new ArrayList<OutboxEntry>();
        for (OutboxEntry e : s.entries) if (!ids.contains(e.id)) next.add(e);
        return next.size() == s.entries.size() ? s : s.withEntries(next);
    }

    /** A backup restore replaces everything, so pending widget actions from before it must not leak onto restored data. */
    public static OutboxState clearForRestore(OutboxState s, long now) {
        return new OutboxState(new ArrayList<OutboxEntry>(), null, "", 0L, now);
    }

    public static OutboxState prune(OutboxState s, long now) {
        List<OutboxEntry> next = new ArrayList<OutboxEntry>();
        for (OutboxEntry e : s.entries) if (now - e.at <= PRUNE_AFTER_MS) next.add(e);
        return next.size() == s.entries.size() ? s : s.withEntries(next);
    }

    /**
     * What the widgets must ADD on top of the app's last snapshot for the given day: pending meals minus pending
     * undos, ignoring anything the app already counted (its id is in the snapshot's applied list).
     * Returns {protein, calories}; may be negative (an undo of a meal the snapshot still counts).
     */
    public static int[] pendingTotals(OutboxState s, String date, String[] appliedIds) {
        Set<String> applied = new HashSet<String>();
        for (String id : appliedIds) applied.add(id);
        int protein = 0;
        int calories = 0;
        for (OutboxEntry e : s.entries) {
            if (!e.date.equals(date) || applied.contains(e.id)) continue;
            int sign = OutboxEntry.MEAL.equals(e.type) ? 1 : -1;
            protein += sign * e.protein;
            calories += sign * e.calories;
        }
        return new int[] {protein, calories};
    }
}

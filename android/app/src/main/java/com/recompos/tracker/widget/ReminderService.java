package com.recompos.tracker.widget;

import android.content.Context;

import com.recompos.tracker.widget.core.DateKey;
import com.recompos.tracker.widget.core.OutboxState;
import com.recompos.tracker.widget.core.ReminderPolicy;
import com.recompos.tracker.widget.core.ReminderState;
import com.recompos.tracker.widget.core.Snapshot;
import com.recompos.tracker.widget.core.Staple;

import java.util.TimeZone;

/** One protein check-in: look at the saved numbers, decide, and (only if behind pace) post a notification. Works with the app closed. */
final class ReminderService {
    private ReminderService() {}

    static ReminderPolicy.Decision check(Context c) {
        long now = System.currentTimeMillis();
        TimeZone tz = TimeZone.getDefault();
        String today = DateKey.of(now, tz);
        Snapshot snap = SnapshotStore.read(c);
        OutboxState outbox = OutboxStore.load(c);
        ReminderState state = ReminderStore.load(c);
        ReminderPolicy.Decision d = ReminderPolicy.decide(snap, today, outbox, state, now, tz);
        if (d.notify) {
            boolean posted = ReminderNotifier.post(c, d.title, d.body, d.action);
            ReminderStore.save(c, posted ? state.notified(today, d.reason, now) : state.checked("notifications are blocked", now));
        } else {
            ReminderStore.save(c, state.checked(d.reason, now));
        }
        return d;
    }

    /** "Send a test" button: shows exactly how a check-in looks, ignoring pace and limits, and changes no counts. */
    static boolean sendTest(Context c) {
        Snapshot snap = SnapshotStore.read(c);
        Staple first = snap != null && !snap.hidden && snap.staples.length > 0 ? snap.staples[0] : null;
        return ReminderNotifier.post(c, "Protein check-in (test)", "This is how a check-in looks. Tap it to open Nutrition."
                + (first == null ? "" : " The button below would log " + first.name + "."), first);
    }
}

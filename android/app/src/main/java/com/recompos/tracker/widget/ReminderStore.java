package com.recompos.tracker.widget;

import android.content.Context;

import com.recompos.tracker.widget.core.ReminderCodec;
import com.recompos.tracker.widget.core.ReminderState;

/** Persists what the reminders did (count today, last decision). Excluded from Android backup. */
final class ReminderStore {
    static final String FILE = "recompos_widget_reminder_v1";
    private static final String KEY = "state";
    private static final Object LOCK = new Object();

    private ReminderStore() {}

    static ReminderState load(Context c) {
        synchronized (LOCK) {
            return ReminderCodec.decode(c.getSharedPreferences(FILE, Context.MODE_PRIVATE).getString(KEY, ""));
        }
    }

    static void save(Context c, ReminderState s) {
        synchronized (LOCK) {
            c.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putString(KEY, ReminderCodec.encode(s)).commit();
        }
    }
}

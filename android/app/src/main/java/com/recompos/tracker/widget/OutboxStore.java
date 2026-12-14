package com.recompos.tracker.widget;

import android.content.Context;
import android.content.SharedPreferences;

import com.recompos.tracker.widget.core.OutboxCodec;
import com.recompos.tracker.widget.core.OutboxLogic;
import com.recompos.tracker.widget.core.OutboxState;

/**
 * Persists the widget outbox. Every operation (widget taps, the app reading, acknowledging, restore-clearing)
 * goes through ONE lock and a single commit, so a tap can never interleave with an acknowledgement.
 * Excluded from Android backup (see res/xml/backup_rules.xml).
 */
final class OutboxStore {
    static final String FILE = "recompos_widget_outbox_v1";
    private static final String KEY = "state";
    static final Object LOCK = new Object();

    interface Mutation {
        OutboxState apply(OutboxState current);
    }

    private OutboxStore() {}

    static OutboxState load(Context c) {
        synchronized (LOCK) {
            return OutboxCodec.decode(c.getSharedPreferences(FILE, Context.MODE_PRIVATE).getString(KEY, ""));
        }
    }

    /** Applies the mutation to the freshest state under the lock and persists the result if it changed. */
    static OutboxState update(Context c, Mutation m) {
        synchronized (LOCK) {
            SharedPreferences p = c.getSharedPreferences(FILE, Context.MODE_PRIVATE);
            OutboxState cur = OutboxCodec.decode(p.getString(KEY, ""));
            OutboxState next = m.apply(OutboxLogic.prune(cur, System.currentTimeMillis()));
            String encoded = OutboxCodec.encode(next);
            if (!encoded.equals(p.getString(KEY, ""))) p.edit().putString(KEY, encoded).commit();
            return next;
        }
    }
}

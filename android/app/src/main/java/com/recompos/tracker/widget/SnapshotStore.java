package com.recompos.tracker.widget;

import android.content.Context;
import android.content.SharedPreferences;

import com.recompos.tracker.widget.core.Snapshot;
import com.recompos.tracker.widget.core.SnapshotGate;
import com.recompos.tracker.widget.core.SnapshotValidator;

/**
 * Persists the latest snapshot in SharedPreferences as plain typed keys (no JSON on the native side).
 * This file is excluded from Android backup and device transfer (see res/xml/backup_rules.xml).
 * All access is serialized by one lock; a write replaces every key in a single atomic commit.
 */
final class SnapshotStore {
    static final String FILE = "recompos_widget_snapshot_v1";
    private static final Object LOCK = new Object();

    private SnapshotStore() {}

    /** @return the stored snapshot, or null if none/invalid (widgets then show the uninitialized state). */
    static Snapshot read(Context context) {
        synchronized (LOCK) {
            SharedPreferences p = context.getSharedPreferences(FILE, Context.MODE_PRIVATE);
            if (!p.contains("schemaVersion")) return null;
            Snapshot s = new Snapshot(
                    p.getInt("schemaVersion", 0),
                    p.getString("sessionId", ""),
                    p.getLong("seq", 0L),
                    p.getString("date", ""),
                    p.getBoolean("hidden", false),
                    p.getString("dayType", ""),
                    p.getInt("protein", 0),
                    p.getInt("proteinFloor", 0),
                    p.getInt("proteinMax", 1),
                    p.getInt("calories", 0),
                    p.getInt("calMin", 0),
                    p.getInt("calMax", 1));
            return SnapshotValidator.validate(s) == null ? s : null;
        }
    }

    /** @return true if the snapshot was accepted and stored, false if it was invalid or stale. */
    static boolean writeIfNewer(Context context, Snapshot incoming) {
        if (SnapshotValidator.validate(incoming) != null) return false;
        synchronized (LOCK) {
            SharedPreferences p = context.getSharedPreferences(FILE, Context.MODE_PRIVATE);
            String storedSession = p.getString("sessionId", null);
            long storedSeq = p.getLong("seq", 0L);
            if (!SnapshotGate.accept(storedSession, storedSeq, incoming.sessionId, incoming.seq)) return false;
            return p.edit()
                    .clear()
                    .putInt("schemaVersion", incoming.schemaVersion)
                    .putString("sessionId", incoming.sessionId)
                    .putLong("seq", incoming.seq)
                    .putString("date", incoming.date)
                    .putBoolean("hidden", incoming.hidden)
                    .putString("dayType", incoming.dayType)
                    .putInt("protein", incoming.protein)
                    .putInt("proteinFloor", incoming.proteinFloor)
                    .putInt("proteinMax", incoming.proteinMax)
                    .putInt("calories", incoming.calories)
                    .putInt("calMin", incoming.calMin)
                    .putInt("calMax", incoming.calMax)
                    .commit();
        }
    }
}

package com.recompos.tracker.widget.core;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Everything native remembers about widget-logged meals. Immutable: every operation returns a new state. */
public final class OutboxState {
    public static final OutboxState EMPTY = new OutboxState(Collections.<OutboxEntry>emptyList(), null, "", 0L, 0L);

    public final List<OutboxEntry> entries;
    public final LastAction last;     // nullable
    public final String lastTapKey;   // food id of the last tap, for double-tap protection
    public final long lastTapAt;
    public final long restoredAt;     // when a backup restore last cleared the outbox (0 = never)

    public OutboxState(List<OutboxEntry> entries, LastAction last, String lastTapKey, long lastTapAt, long restoredAt) {
        this.entries = Collections.unmodifiableList(new ArrayList<OutboxEntry>(entries));
        this.last = last;
        this.lastTapKey = lastTapKey == null ? "" : lastTapKey;
        this.lastTapAt = lastTapAt;
        this.restoredAt = restoredAt;
    }

    public OutboxState withEntries(List<OutboxEntry> e) { return new OutboxState(e, last, lastTapKey, lastTapAt, restoredAt); }
    public OutboxState withLast(LastAction l) { return new OutboxState(entries, l, lastTapKey, lastTapAt, restoredAt); }
    public OutboxState withTap(String key, long at) { return new OutboxState(entries, last, key, at, restoredAt); }

    public boolean contains(String id) {
        for (OutboxEntry e : entries) if (e.id.equals(id)) return true;
        return false;
    }
}

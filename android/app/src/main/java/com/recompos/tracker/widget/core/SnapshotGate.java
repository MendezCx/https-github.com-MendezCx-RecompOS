package com.recompos.tracker.widget.core;

/**
 * Decides whether an incoming publication may replace the stored one.
 *
 * Deliberately NOT based on timestamps or a persisted counter: a backup restore or a clock change
 * could make a legitimate new snapshot look "older" and widgets would ignore the app forever.
 * Instead each app launch has a random sessionId and a sequence that restarts at 1:
 *   - a different session always wins (the previous process is gone)
 *   - within one session only a strictly higher sequence wins (stale async publishes are dropped)
 */
public final class SnapshotGate {
    private SnapshotGate() {}

    public static boolean accept(String storedSession, long storedSeq, String incomingSession, long incomingSeq) {
        if (incomingSession == null || incomingSession.isEmpty()) return false;
        if (storedSession == null || storedSession.isEmpty()) return true;
        if (!storedSession.equals(incomingSession)) return true;
        return incomingSeq > storedSeq;
    }
}

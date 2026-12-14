package com.recompos.tracker.widget.core;

/** What native remembers about reminders: how many it sent today and what the last check decided (for diagnostics). */
public final class ReminderState {
    public static final ReminderState EMPTY = new ReminderState("", 0, 0L, "", 0L);

    public final String day;        // the local date the count belongs to
    public final int sent;          // notifications sent on that date
    public final long lastSentAt;   // epoch ms of the last notification, 0 if none
    public final String lastReason; // why the last check did or did not notify (short, no personal data)
    public final long lastCheckAt;  // epoch ms of the last check, 0 if none

    public ReminderState(String day, int sent, long lastSentAt, String lastReason, long lastCheckAt) {
        this.day = day == null ? "" : day;
        this.sent = sent;
        this.lastSentAt = lastSentAt;
        this.lastReason = lastReason == null ? "" : lastReason;
        this.lastCheckAt = lastCheckAt;
    }

    public int sentOn(String today) {
        return day.equals(today) ? sent : 0;
    }

    public ReminderState checked(String reason, long nowMs) {
        return new ReminderState(day, sent, lastSentAt, reason, nowMs);
    }

    public ReminderState notified(String today, String reason, long nowMs) {
        return new ReminderState(today, sentOn(today) + 1, nowMs, reason, nowMs);
    }
}

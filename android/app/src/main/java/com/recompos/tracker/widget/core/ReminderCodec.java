package com.recompos.tracker.widget.core;

/** Plain-text persistence for ReminderState. Decoding never throws; damaged data simply means "nothing sent yet". */
public final class ReminderCodec {
    private ReminderCodec() {}

    public static String encode(ReminderState s) {
        String reason = s.lastReason.replace('|', '/').replace('\n', ' ');
        if (reason.length() > 80) reason = reason.substring(0, 80);
        return "R|1|" + s.day + "|" + s.sent + "|" + s.lastSentAt + "|" + s.lastCheckAt + "|" + reason;
    }

    public static ReminderState decode(String text) {
        if (text == null || text.isEmpty()) return ReminderState.EMPTY;
        try {
            String[] f = text.split("\\|", 7);
            if (f.length < 7 || !"R".equals(f[0]) || !"1".equals(f[1])) return ReminderState.EMPTY;
            String day = DateKey.isValid(f[2]) ? f[2] : "";
            int sent = Integer.parseInt(f[3]);
            long lastSentAt = Long.parseLong(f[4]);
            long lastCheckAt = Long.parseLong(f[5]);
            if (sent < 0 || sent > 1000 || lastSentAt < 0 || lastCheckAt < 0) return ReminderState.EMPTY;
            return new ReminderState(day, sent, lastSentAt, f[6], lastCheckAt);
        } catch (RuntimeException e) {
            return ReminderState.EMPTY;
        }
    }
}

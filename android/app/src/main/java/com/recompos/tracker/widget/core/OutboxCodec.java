package com.recompos.tracker.widget.core;

import java.util.ArrayList;
import java.util.List;

/**
 * Plain-text persistence for OutboxState (no JSON dependency on the native side).
 * Fields are separated by '|' and escaped so any meal name round-trips. Decoding NEVER throws:
 * a damaged line is skipped, so one bad byte cannot lose the rest of the queue.
 */
public final class OutboxCodec {
    private OutboxCodec() {}

    public static String encode(OutboxState s) {
        StringBuilder b = new StringBuilder("V|1\n");
        for (OutboxEntry e : s.entries) {
            b.append("E|").append(esc(e.id)).append('|').append(esc(e.type)).append('|').append(esc(e.date)).append('|')
                    .append(e.at).append('|').append(e.protein).append('|').append(e.calories).append('|')
                    .append(e.carbs).append('|').append(e.fats).append('|').append(esc(e.undoOf)).append('|').append(esc(e.name)).append('\n');
        }
        if (s.last != null) {
            LastAction l = s.last;
            b.append("L|").append(esc(l.id)).append('|').append(esc(l.name)).append('|').append(l.protein).append('|')
                    .append(l.calories).append('|').append(l.carbs).append('|').append(l.fats).append('|').append(esc(l.date)).append('|').append(l.at).append('\n');
        }
        b.append("T|").append(esc(s.lastTapKey)).append('|').append(s.lastTapAt).append('\n');
        b.append("R|").append(s.restoredAt).append('\n');
        return b.toString();
    }

    public static OutboxState decode(String text) {
        if (text == null || text.isEmpty()) return OutboxState.EMPTY;
        List<OutboxEntry> entries = new ArrayList<OutboxEntry>();
        LastAction last = null;
        String tapKey = "";
        long tapAt = 0L;
        long restoredAt = 0L;
        for (String line : text.split("\n", -1)) {
            try {
                String[] f = line.split("\\|", -1);
                if (f.length < 2) continue;
                if ("E".equals(f[0]) && f.length == 11) {
                    OutboxEntry e = new OutboxEntry(unesc(f[1]), unesc(f[2]), unesc(f[3]), Long.parseLong(f[4]),
                            unesc(f[10]), Integer.parseInt(f[5]), Integer.parseInt(f[6]), Integer.parseInt(f[7]),
                            Integer.parseInt(f[8]), unesc(f[9]));
                    if (e.problem() == null && !containsId(entries, e.id)) entries.add(e);
                } else if ("L".equals(f[0]) && f.length == 9) {
                    String id = unesc(f[1]);
                    if (IdRules.isValid(id)) {
                        last = new LastAction(id, unesc(f[2]), Integer.parseInt(f[3]), Integer.parseInt(f[4]),
                                Integer.parseInt(f[5]), Integer.parseInt(f[6]), unesc(f[7]), Long.parseLong(f[8]));
                    }
                } else if ("T".equals(f[0]) && f.length == 3) {
                    tapKey = unesc(f[1]);
                    tapAt = Long.parseLong(f[2]);
                } else if ("R".equals(f[0]) && f.length == 2) {
                    restoredAt = Long.parseLong(f[1]);
                }
            } catch (RuntimeException ignored) {
                // skip the damaged line, keep the rest
            }
        }
        return new OutboxState(entries, last, tapKey, tapAt, restoredAt);
    }

    private static boolean containsId(List<OutboxEntry> list, String id) {
        for (OutboxEntry e : list) if (e.id.equals(id)) return true;
        return false;
    }

    static String esc(String s) {
        StringBuilder b = new StringBuilder(s.length() + 4);
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '\\') b.append("\\\\");
            else if (c == '|') b.append("\\p");
            else if (c == '\n') b.append("\\n");
            else if (c == '\r') b.append("\\r");
            else b.append(c);
        }
        return b.toString();
    }

    static String unesc(String s) {
        StringBuilder b = new StringBuilder(s.length());
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '\\' && i + 1 < s.length()) {
                char n = s.charAt(++i);
                if (n == 'p') b.append('|');
                else if (n == 'n') b.append('\n');
                else if (n == 'r') b.append('\r');
                else b.append(n);
            } else {
                b.append(c);
            }
        }
        return b.toString();
    }
}

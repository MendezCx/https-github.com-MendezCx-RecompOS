package com.recompos.tracker.widget.core;

import java.util.ArrayList;
import java.util.List;

/** Plain-text persistence for StepState. Decoding never throws: damaged data just means "no reading yet". */
public final class StepCodec {
    private StepCodec() {}

    public static String encode(StepState s) {
        StringBuilder b = new StringBuilder("V|1\n");
        b.append("S|").append(s.dayKey).append('|').append(s.baseline).append('|').append(s.carry).append('|')
                .append(s.lastCum).append('|').append(s.lastAt).append('\n');
        for (int i = 0; i < s.histDays.length; i++) b.append("H|").append(s.histDays[i]).append('|').append(s.histSteps[i]).append('\n');
        return b.toString();
    }

    public static StepState decode(String text) {
        if (text == null || text.isEmpty()) return StepState.EMPTY;
        String day = "";
        long baseline = 0L, carry = 0L, lastCum = 0L, lastAt = 0L;
        List<String> hd = new ArrayList<String>();
        List<Long> hs = new ArrayList<Long>();
        for (String line : text.split("\n", -1)) {
            try {
                String[] f = line.split("\\|", -1);
                if (f.length == 6 && "S".equals(f[0]) && DateKey.isValid(f[1])) {
                    day = f[1];
                    baseline = Long.parseLong(f[2]);
                    carry = Long.parseLong(f[3]);
                    lastCum = Long.parseLong(f[4]);
                    lastAt = Long.parseLong(f[5]);
                } else if (f.length == 3 && "H".equals(f[0]) && DateKey.isValid(f[1])) {
                    long v = Long.parseLong(f[2]);
                    if (v >= 0 && hd.size() < StepTracker.HISTORY_MAX) {
                        hd.add(f[1]);
                        hs.add(v);
                    }
                }
            } catch (RuntimeException ignored) {
                // skip the damaged line
            }
        }
        if (baseline < 0 || carry < 0 || lastCum < 0 || lastAt < 0 || baseline > lastCum) {
            return new StepState("", 0L, 0L, 0L, 0L, strings(hd), longs(hs));
        }
        return new StepState(day, baseline, carry, lastCum, lastAt, strings(hd), longs(hs));
    }

    private static String[] strings(List<String> l) { return l.toArray(new String[0]); }

    private static long[] longs(List<Long> l) {
        long[] r = new long[l.size()];
        for (int i = 0; i < r.length; i++) r[i] = l.get(i);
        return r;
    }
}

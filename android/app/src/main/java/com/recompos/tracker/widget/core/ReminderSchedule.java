package com.recompos.tracker.widget.core;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.TimeZone;

/** When protein check-ins happen: every three hours from the first hour, always including the last hour. */
public final class ReminderSchedule {
    public static final int EVERY_HOURS = 3;
    private static final long GUARD_MS = 30_000L; // a check that is "now" has already happened; look past it

    private ReminderSchedule() {}

    public static int[] checkHours(int start, int end) {
        List<Integer> hours = new ArrayList<Integer>();
        for (int h = start; h <= end; h += EVERY_HOURS) hours.add(h);
        if (hours.isEmpty() || hours.get(hours.size() - 1) != end) hours.add(end);
        int[] out = new int[hours.size()];
        for (int i = 0; i < out.length; i++) out[i] = hours.get(i);
        return out;
    }

    /** The next check strictly after now: later today if one is left, otherwise the first one tomorrow. */
    public static long nextCheck(long nowMs, TimeZone tz, int start, int end) {
        int[] hours = checkHours(start, end);
        for (int day = 0; day <= 1; day++) {
            for (int h : hours) {
                long t = at(nowMs, tz, day, h);
                if (t > nowMs + GUARD_MS) return t;
            }
        }
        return at(nowMs, tz, 2, hours[0]); // unreachable in practice
    }

    private static long at(long nowMs, TimeZone tz, int addDays, int hour) {
        Calendar c = Calendar.getInstance(tz);
        c.setTimeInMillis(nowMs);
        c.add(Calendar.DAY_OF_MONTH, addDays);
        c.set(Calendar.HOUR_OF_DAY, hour);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        return c.getTimeInMillis();
    }
}

package com.recompos.tracker.widget.core;

import java.util.Calendar;
import java.util.TimeZone;

/** When to ask the system to refresh widgets for the next local day. */
public final class NextMidnight {
    private NextMidnight() {}

    /**
     * First instant of the next local day plus a small offset. Calendar is lenient, so in zones where
     * midnight does not exist on a DST day it lands on the first valid moment of that day.
     * The result is always strictly after nowMs.
     */
    public static long compute(long nowMs, TimeZone tz, long offsetMs) {
        Calendar c = Calendar.getInstance(tz);
        c.setTimeInMillis(nowMs);
        c.set(Calendar.HOUR_OF_DAY, 0);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        c.add(Calendar.DAY_OF_MONTH, 1);
        long t = c.getTimeInMillis() + Math.max(0L, offsetMs);
        if (t <= nowMs) t = nowMs + 60_000L; // defensive: never schedule in the past
        return t;
    }
}

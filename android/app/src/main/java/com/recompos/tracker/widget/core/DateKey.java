package com.recompos.tracker.widget.core;

import java.util.Calendar;
import java.util.TimeZone;

/** Local-calendar-day keys ("yyyy-MM-dd"), matching src/logic/dates.js todayStr(). Uses Calendar (not java.time) because minSdk is 22. */
public final class DateKey {
    private DateKey() {}

    public static String of(long epochMs, TimeZone tz) {
        Calendar c = Calendar.getInstance(tz);
        c.setTimeInMillis(epochMs);
        return pad4(c.get(Calendar.YEAR)) + "-" + pad2(c.get(Calendar.MONTH) + 1) + "-" + pad2(c.get(Calendar.DAY_OF_MONTH));
    }

    public static boolean isValid(String s) {
        if (s == null || s.length() != 10) return false;
        for (int i = 0; i < 10; i++) {
            char ch = s.charAt(i);
            if (i == 4 || i == 7) {
                if (ch != '-') return false;
            } else if (ch < '0' || ch > '9') {
                return false;
            }
        }
        int month = Integer.parseInt(s.substring(5, 7));
        int day = Integer.parseInt(s.substring(8, 10));
        return month >= 1 && month <= 12 && day >= 1 && day <= 31;
    }

    /** "MM/DD", same as shortDate() in the app. Assumes a valid key. */
    public static String shortLabel(String date) {
        return date.substring(5, 7) + "/" + date.substring(8, 10);
    }

    private static String pad2(int n) { return n < 10 ? "0" + n : String.valueOf(n); }
    private static String pad4(int n) {
        String s = String.valueOf(n);
        while (s.length() < 4) s = "0" + s;
        return s;
    }
}

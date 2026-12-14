package com.recompos.tracker.widget.core;

import java.util.Calendar;
import java.util.TimeZone;

/** Local-calendar-day keys ("yyyy-MM-dd"), matching src/logic/dates.js todayStr(). Uses Calendar rather than the newer date-time package because minSdk is 22. */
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

    /** Whole days from a to b (b - a) between two valid date keys. Pure calendar maths: immune to DST and time zones. */
    public static int daysBetween(String a, String b) {
        return epochDay(b) - epochDay(a);
    }

    // days since 1970-01-01 (Howard Hinnant's days_from_civil)
    private static int epochDay(String key) {
        int y = Integer.parseInt(key.substring(0, 4));
        int m = Integer.parseInt(key.substring(5, 7));
        int d = Integer.parseInt(key.substring(8, 10));
        y -= m <= 2 ? 1 : 0;
        int era = (y >= 0 ? y : y - 399) / 400;
        int yoe = y - era * 400;
        int doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1;
        int doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
        return era * 146097 + doe - 719468;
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

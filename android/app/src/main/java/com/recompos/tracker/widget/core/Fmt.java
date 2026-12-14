package com.recompos.tracker.widget.core;

import java.util.Locale;

/** Small text helpers shared by the view-model builders. */
public final class Fmt {
    private Fmt() {}

    /** Tenths of a unit as text: 1614 -> "161.4", -4 -> "-0.4". */
    public static String tenths(int v) {
        String sign = v < 0 ? "-" : "";
        int a = Math.abs(v);
        return sign + (a / 10) + "." + (a % 10);
    }

    /** Hundredths with an explicit sign: -42 -> "-0.42", 7 -> "+0.07". */
    public static String signedHundredths(int v) {
        String sign = v < 0 ? "-" : "+";
        int a = Math.abs(v);
        return sign + (a / 100) + "." + (a % 100 < 10 ? "0" : "") + (a % 100);
    }

    public static String grouped(int n) {
        return String.format(Locale.US, "%,d", n);
    }

    /** Shortens to max characters, ending with an ellipsis. */
    public static String clip(String s, int max) {
        if (s == null) return "";
        if (s.length() <= max) return s;
        if (max <= 1) return s.substring(0, max);
        return s.substring(0, max - 1) + "\u2026";
    }
}

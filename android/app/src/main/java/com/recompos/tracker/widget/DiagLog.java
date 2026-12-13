package com.recompos.tracker.widget;

import android.content.Context;
import android.util.Log;

/** Remembers the last native widget error so the app can show it (Dashboard > Home-screen widgets). Never throws. */
final class DiagLog {
    static final String FILE = "recompos_widget_diag_v1";

    private DiagLog() {}

    static void error(Context c, String where, Throwable t) {
        Log.w(WidgetUpdater.TAG, where, t);
        try {
            String msg = where + ": " + t.getClass().getSimpleName() + ": " + t.getMessage();
            c.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putString("lastError", msg).apply();
        } catch (RuntimeException ignored) {
            // diagnostics must never cause a second failure
        }
    }

    static String last(Context c) {
        try {
            return c.getSharedPreferences(FILE, Context.MODE_PRIVATE).getString("lastError", null);
        } catch (RuntimeException e) {
            return null;
        }
    }
}

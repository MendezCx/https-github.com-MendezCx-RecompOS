package com.recompos.tracker.widget;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import com.recompos.tracker.widget.core.AlarmPolicy;
import com.recompos.tracker.widget.core.NextMidnight;

import java.util.TimeZone;

/**
 * One inexact, non-waking alarm for the next local midnight.
 *   - RTC (not RTC_WAKEUP): never wakes the phone; it is delivered when the device next wakes up.
 *   - setAndAllowWhileIdle: still allowed in Doze, but inexact. Android may deliver it up to about an
 *     hour late (more under Doze or Battery Saver). No exact-alarm permission is needed or requested.
 *   - Cancelled when the last widget (of any kind) is removed.
 * It is a refresh nudge only: widgets also compute "today" from the clock every time they redraw.
 */
final class AlarmScheduler {
    private static final long OFFSET_MS = 5_000L;

    private AlarmScheduler() {}

    /** Arms the alarm if any widget exists, cancels it otherwise. Safe to call from any lifecycle callback. */
    static void reconcile(Context c) {
        try {
            if (AlarmPolicy.shouldRemainArmed(WidgetUpdater.totalWidgets(c))) arm(c);
            else cancel(c);
        } catch (RuntimeException e) {
            DiagLog.error(c, "alarm reconcile", e);
        }
    }

    /** Approximate: true while our PendingIntent exists (it is created on arm and cancelled with the last widget). */
    static boolean isArmed(Context c) {
        try {
            Intent i = new Intent(c, WidgetRefreshReceiver.class).setAction(WidgetIntents.ACTION_REFRESH);
            return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_NO_CREATE | WidgetIntents.immutableFlag()) != null;
        } catch (RuntimeException e) {
            DiagLog.error(c, "isArmed", e);
            return false;
        }
    }

    private static void arm(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        long at = NextMidnight.compute(System.currentTimeMillis(), TimeZone.getDefault(), OFFSET_MS);
        PendingIntent pi = WidgetIntents.refresh(c);
        if (Build.VERSION.SDK_INT >= 23) am.setAndAllowWhileIdle(AlarmManager.RTC, at, pi);
        else am.set(AlarmManager.RTC, at, pi);
    }

    private static void cancel(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = WidgetIntents.refresh(c);
        if (am != null) am.cancel(pi);
        pi.cancel();
    }
}

package com.recompos.tracker.widget;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import com.recompos.tracker.R;

/**
 * "Notify when rest ends". One alarm, set for the rest end time, moved when you add time and cancelled when you
 * stop or skip. Off by default; the in-app timer is never affected. Uses the notification permission the protein
 * check-ins already ask for; without it nothing is scheduled.
 */
final class RestAlert {
    static final String ACTION_REST_DONE = "com.recompos.tracker.widget.REST_DONE";
    static final String CHANNEL_ID = "recompos_rest";
    static final int NOTIF_ID = 4202;
    private static final int REQUEST = 4;

    private RestAlert() {}

    static PendingIntent pending(Context c) {
        Intent i = new Intent(c, RestAlertReceiver.class).setAction(ACTION_REST_DONE);
        return PendingIntent.getBroadcast(c, REQUEST, i, PendingIntent.FLAG_UPDATE_CURRENT | WidgetIntents.immutableFlag());
    }

    /** @return false if nothing was scheduled (notifications blocked, or the time has already passed). */
    static boolean schedule(Context c, long endsAtMs) {
        if (!ReminderNotifier.allowed(c)) return false;
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return false;
        PendingIntent pi = pending(c);
        am.cancel(pi);
        long now = System.currentTimeMillis();
        if (endsAtMs <= now) return false;
        if (Build.VERSION.SDK_INT >= 23) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, endsAtMs, pi);
        else am.set(AlarmManager.RTC_WAKEUP, endsAtMs, pi);
        return true;
    }

    static void cancel(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = pending(c);
        if (am != null) am.cancel(pi);
        pi.cancel();
    }

    static void post(Context c) {
        try {
            if (!ReminderNotifier.allowed(c)) return;
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) {
                    NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "Rest timer", NotificationManager.IMPORTANCE_HIGH);
                    ch.setDescription("A nudge when your rest between sets is over.");
                    nm.createNotificationChannel(ch);
                }
            }
            NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL_ID)
                    .setSmallIcon(R.drawable.ic_stat_protein)
                    .setContentTitle("Rest over")
                    .setContentText("Time for your next set.")
                    .setContentIntent(WidgetIntents.open(c, com.recompos.tracker.widget.core.LaunchTarget.WORKOUT, NOTIF_ID))
                    .setAutoCancel(true)
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setCategory(NotificationCompat.CATEGORY_ALARM);
            NotificationManagerCompat.from(c).notify(NOTIF_ID, b.build());
        } catch (RuntimeException e) {
            DiagLog.error(c, "rest notify", e);
        }
    }
}

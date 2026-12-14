package com.recompos.tracker.widget;

import android.annotation.SuppressLint;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import com.recompos.tracker.R;
import com.recompos.tracker.widget.core.Fmt;
import com.recompos.tracker.widget.core.LaunchTarget;
import com.recompos.tracker.widget.core.Staple;

/** Shows the protein check-in. One notification slot, so a new one replaces an unread old one rather than stacking. */
final class ReminderNotifier {
    static final String CHANNEL_ID = "recompos_protein";
    static final int NOTIF_ID = 4201;

    private ReminderNotifier() {}

    /** False when the person (or Android 13's permission) has notifications turned off for this app. */
    static boolean allowed(Context c) {
        try {
            return NotificationManagerCompat.from(c).areNotificationsEnabled();
        } catch (RuntimeException e) {
            return false;
        }
    }

    private static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "Protein check-ins", NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription("A nudge when you are behind on protein, with a one-tap way to log a saved food.");
        nm.createNotificationChannel(ch);
    }

    @SuppressLint("MissingPermission") // guarded by allowed(); on Android 13+ that includes the runtime permission
    static boolean post(Context c, String title, String body, Staple action) {
        try {
            if (!allowed(c)) return false;
            ensureChannel(c);
            NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL_ID)
                    .setSmallIcon(R.drawable.ic_stat_protein)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                    .setContentIntent(WidgetIntents.open(c, LaunchTarget.NUTRITION, NOTIF_ID))
                    .setAutoCancel(true)
                    .setOnlyAlertOnce(true)
                    .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                    .setCategory(NotificationCompat.CATEGORY_REMINDER);
            if (action != null) b.addAction(0, "Log " + Fmt.clip(action.name, 18), WidgetIntents.logFromNotification(c, action, NOTIF_ID));
            NotificationManagerCompat.from(c).notify(NOTIF_ID, b.build());
            return true;
        } catch (RuntimeException e) {
            DiagLog.error(c, "reminder notify", e);
            return false;
        }
    }

    static void dismiss(Context c) {
        try {
            NotificationManagerCompat.from(c).cancel(NOTIF_ID);
        } catch (RuntimeException ignored) {
            // nothing to dismiss
        }
    }
}

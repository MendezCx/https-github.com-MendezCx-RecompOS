package com.recompos.tracker.widget;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;

import com.recompos.tracker.MainActivity;
import com.recompos.tracker.widget.core.LaunchTarget;

/** Builds the PendingIntents used by widgets. Always immutable, always explicit, always distinct per target and widget. */
final class WidgetIntents {
    static final String EXTRA_TARGET = "com.recompos.tracker.widget.EXTRA_TARGET";
    static final String ACTION_OPEN = "com.recompos.tracker.widget.OPEN";
    static final String ACTION_REFRESH = "com.recompos.tracker.widget.REFRESH";

    private WidgetIntents() {}

    /** FLAG_IMMUTABLE exists from API 23; minSdk is 22 and on 22 the flag simply does not apply. */
    static int immutableFlag() {
        return Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0;
    }

    /**
     * Opens the app on a validated screen.
     * PendingIntent identity ignores extras, so each (target, widget) pair gets its own data URI and
     * request code; otherwise two widgets pointing at different screens would silently share one intent.
     * The URI scheme is only an identity tag: the activity declares no filter for it, so nothing outside
     * the app can use it, and the target is allowlist-checked again on both the native and JS side.
     */
    static PendingIntent open(Context c, String target, int widgetId) {
        String valid = LaunchTarget.validate(target);
        if (valid == null) valid = LaunchTarget.DASHBOARD;
        Intent i = new Intent(c, MainActivity.class)
                .setAction(ACTION_OPEN)
                .setData(Uri.parse("recompos-widget://open/" + valid + "/" + widgetId))
                .putExtra(EXTRA_TARGET, valid)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int requestCode = valid.hashCode() * 31 + widgetId;
        return PendingIntent.getActivity(c, requestCode, i, PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag());
    }

    /** Explicit broadcast to our own non-exported refresh receiver (used by the midnight alarm). */
    static PendingIntent refresh(Context c) {
        Intent i = new Intent(c, WidgetRefreshReceiver.class).setAction(ACTION_REFRESH);
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag());
    }
}

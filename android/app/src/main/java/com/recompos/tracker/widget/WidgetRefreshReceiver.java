package com.recompos.tracker.widget;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

/**
 * Not exported. Triggered by our own midnight alarm and by system TIME_SET, TIMEZONE_CHANGED and
 * BOOT_COMPLETED (all exempt from the Android 8+ implicit-broadcast limits). ACTION_DATE_CHANGED is
 * deliberately NOT used: it is not on that exemption list.
 */
public class WidgetRefreshReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        try {
            WidgetUpdater.updateAll(context);
            AlarmScheduler.reconcile(context); // re-arms for the NEXT midnight, or cancels if no widgets remain
        } catch (RuntimeException e) {
            Log.w(WidgetUpdater.TAG, "refresh failed", e);
        }
    }
}

package com.recompos.tracker.widget;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Not exported. Fires when a rest period ends and posts the notification. */
public class RestAlertReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent != null && RestAlert.ACTION_REST_DONE.equals(intent.getAction())) RestAlert.post(context);
    }
}

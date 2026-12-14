package com.recompos.tracker.widget;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Not exported. Triggered by our own midnight alarm, our step tick, and system TIME_SET, TIMEZONE_CHANGED and
 * BOOT_COMPLETED (all exempt from the Android 8+ implicit-broadcast limits). ACTION_DATE_CHANGED is deliberately NOT used:
 * it is not on that exemption list. Each trigger takes a step reading first (if tracking is on), then redraws every widget
 * and re-arms the alarms for what comes next.
 */
public class WidgetRefreshReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(final Context context, Intent intent) {
        if (intent != null && WidgetIntents.ACTION_REMINDER.equals(intent.getAction())) {
            // A protein check-in: quick and synchronous (no sensor involved), then line up the next one.
            try {
                ReminderService.check(context);
            } catch (RuntimeException e) {
                DiagLog.error(context, "reminder check", e);
            }
            try {
                AlarmScheduler.reconcile(context);
            } catch (RuntimeException e) {
                DiagLog.error(context, "reminder re-arm", e);
            }
            return;
        }
        final PendingResult result = goAsync(); // the step reading is asynchronous: keep the receiver alive until it ends
        final AtomicBoolean finished = new AtomicBoolean(false);
        final Runnable finish = new Runnable() {
            @Override
            public void run() {
                if (finished.compareAndSet(false, true)) result.finish();
            }
        };
        try {
            StepService.sample(context, true, 5000L, new StepService.Done() {
                @Override
                public void onDone(boolean ok) {
                    try {
                        WidgetUpdater.updateAll(context);
                        AlarmScheduler.reconcile(context); // re-arms for the NEXT midnight / tick, or cancels if no widgets remain
                    } catch (RuntimeException e) {
                        DiagLog.error(context, "refresh receiver", e);
                    } finally {
                        finish.run();
                    }
                }
            });
        } catch (RuntimeException e) {
            DiagLog.error(context, "refresh receiver", e);
            finish.run();
        }
    }
}

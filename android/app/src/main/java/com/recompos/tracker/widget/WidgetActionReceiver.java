package com.recompos.tracker.widget;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import com.recompos.tracker.widget.core.DateKey;
import com.recompos.tracker.widget.core.OutboxLogic;
import com.recompos.tracker.widget.core.OutboxState;
import com.recompos.tracker.widget.core.Staple;

import java.util.TimeZone;
import java.util.UUID;

/**
 * Handles quick-log taps and Undo from the widget, with the app closed or open. NOT exported: only our own
 * immutable PendingIntents can reach it. It never touches the app's data: it only appends to the outbox,
 * which the app drains and applies itself (the app stays the single writer of its data).
 */
public class WidgetActionReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        try {
            long now = System.currentTimeMillis();
            if (WidgetIntents.ACTION_LOG.equals(action)) {
                handleLog(context, intent, now);
            } else if (WidgetIntents.ACTION_UNDO.equals(action)) {
                handleUndo(context, intent, now);
            } else {
                return;
            }
            if (intent.getIntExtra(WidgetIntents.EXTRA_NOTIF_ID, 0) != 0) ReminderNotifier.dismiss(context); // the check-in did its job
            WidgetUpdater.updateAll(context);          // every widget reflects the tap immediately
            WidgetBridgePlugin.notifyOutboxChanged();  // if the app is open it drains right away
        } catch (RuntimeException e) {
            DiagLog.error(context, "action receiver", e);
        }
    }

    private static void handleLog(Context context, Intent intent, long now) {
        // Values come from the button the user actually saw (captured when the widget was drawn).
        final Staple staple = new Staple(
                intent.getStringExtra(WidgetIntents.EXTRA_STAPLE_ID),
                intent.getStringExtra(WidgetIntents.EXTRA_STAPLE_NAME),
                intent.getIntExtra(WidgetIntents.EXTRA_PROTEIN, -1),
                intent.getIntExtra(WidgetIntents.EXTRA_CALORIES, -1),
                intent.getIntExtra(WidgetIntents.EXTRA_CARBS, 0),
                intent.getIntExtra(WidgetIntents.EXTRA_FATS, 0));
        final String today = DateKey.of(now, TimeZone.getDefault()); // the day of the TAP, not of the later drain
        final String actionId = UUID.randomUUID().toString();
        final long at = now;
        final OutboxLogic.TapOutcome[] outcome = new OutboxLogic.TapOutcome[1];
        OutboxStore.update(context, new OutboxStore.Mutation() {
            @Override
            public OutboxState apply(OutboxState current) {
                OutboxLogic.TapResult r = OutboxLogic.tap(current, staple, actionId, today, at);
                outcome[0] = r.outcome;
                return r.state;
            }
        });
        if (outcome[0] == OutboxLogic.TapOutcome.INVALID || outcome[0] == OutboxLogic.TapOutcome.FULL) {
            DiagLog.error(context, "quick log tap", new IllegalStateException("tap refused: " + outcome[0]));
        }
    }

    private static void handleUndo(Context context, Intent intent, long now) {
        final String forAction = intent.getStringExtra(WidgetIntents.EXTRA_FOR_ACTION);
        final String undoId = UUID.randomUUID().toString();
        final long at = now;
        OutboxStore.update(context, new OutboxStore.Mutation() {
            @Override
            public OutboxState apply(OutboxState current) {
                return OutboxLogic.undo(current, forAction, undoId, at).state;
            }
        });
    }
}

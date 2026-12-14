package com.recompos.tracker.widget;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;

import com.recompos.tracker.MainActivity;
import com.recompos.tracker.widget.core.IdRules;
import com.recompos.tracker.widget.core.LaunchTarget;
import com.recompos.tracker.widget.core.Staple;

/** Builds the PendingIntents used by widgets. Always immutable, always explicit, always distinct per target and widget. */
final class WidgetIntents {
    static final String EXTRA_TARGET = "com.recompos.tracker.widget.EXTRA_TARGET";
    static final String ACTION_OPEN = "com.recompos.tracker.widget.OPEN";
    static final String ACTION_REFRESH = "com.recompos.tracker.widget.REFRESH";
    static final String ACTION_STEP_TICK = "com.recompos.tracker.widget.STEP_TICK";
    static final String ACTION_REMINDER = "com.recompos.tracker.widget.REMINDER";
    static final String EXTRA_NOTIF_ID = "com.recompos.tracker.widget.EXTRA_NOTIF_ID";
    static final String ACTION_LOG = "com.recompos.tracker.widget.LOG";
    static final String ACTION_UNDO = "com.recompos.tracker.widget.UNDO";
    static final String EXTRA_TEMPLATE_ID = "com.recompos.tracker.widget.EXTRA_TEMPLATE_ID";
    static final String EXTRA_STAPLE_ID = "com.recompos.tracker.widget.EXTRA_STAPLE_ID";
    static final String EXTRA_STAPLE_NAME = "com.recompos.tracker.widget.EXTRA_STAPLE_NAME";
    static final String EXTRA_PROTEIN = "com.recompos.tracker.widget.EXTRA_PROTEIN";
    static final String EXTRA_CALORIES = "com.recompos.tracker.widget.EXTRA_CALORIES";
    static final String EXTRA_CARBS = "com.recompos.tracker.widget.EXTRA_CARBS";
    static final String EXTRA_FATS = "com.recompos.tracker.widget.EXTRA_FATS";
    static final String EXTRA_FOR_ACTION = "com.recompos.tracker.widget.EXTRA_FOR_ACTION";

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
        return open(c, target, widgetId, "");
    }

    /** @param templateId optional workout template to preselect (validated again by the plugin and by the app). */
    static PendingIntent open(Context c, String target, int widgetId, String templateId) {
        String valid = LaunchTarget.validate(target);
        if (valid == null) valid = LaunchTarget.DASHBOARD;
        String tpl = IdRules.isValid(templateId) ? templateId : "";
        Intent i = new Intent(c, MainActivity.class)
                .setAction(ACTION_OPEN)
                .setData(Uri.parse("recompos-widget://open/" + valid + "/" + widgetId + (tpl.isEmpty() ? "" : "/" + tpl)))
                .putExtra(EXTRA_TARGET, valid)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (!tpl.isEmpty()) i.putExtra(EXTRA_TEMPLATE_ID, tpl);
        int requestCode = (valid + tpl).hashCode() * 31 + widgetId;
        return PendingIntent.getActivity(c, requestCode, i, PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag());
    }

    /**
     * One quick-log button. The food's values are baked into the intent when the widget is drawn, so a tap logs
     * exactly what the button showed. A distinct data URI + request code per (widget, slot) keeps buttons from
     * sharing one PendingIntent; FLAG_UPDATE_CURRENT refreshes the extras on every redraw.
     */
    static PendingIntent log(Context c, int widgetId, int slot, Staple st) {
        Intent i = new Intent(c, WidgetActionReceiver.class)
                .setAction(ACTION_LOG)
                .setData(Uri.parse("recompos-widget://log/" + widgetId + "/" + slot))
                .putExtra(EXTRA_STAPLE_ID, st.id)
                .putExtra(EXTRA_STAPLE_NAME, st.name)
                .putExtra(EXTRA_PROTEIN, st.protein)
                .putExtra(EXTRA_CALORIES, st.calories)
                .putExtra(EXTRA_CARBS, st.carbs)
                .putExtra(EXTRA_FATS, st.fats);
        return PendingIntent.getBroadcast(c, 31 * (widgetId * 7 + slot) + 11, i, PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag());
    }

    /** Undo tied to the exact action the button was drawn for, so a stale button can never revert a newer meal. */
    /** The "Log <food>" button on a protein check-in notification: the very same log action the widget buttons use. */
    static PendingIntent logFromNotification(Context c, Staple st, int notifId) {
        Intent i = new Intent(c, WidgetActionReceiver.class)
                .setAction(ACTION_LOG)
                .setData(Uri.parse("recompos-widget://log/notification/" + notifId))
                .putExtra(EXTRA_STAPLE_ID, st.id)
                .putExtra(EXTRA_STAPLE_NAME, st.name)
                .putExtra(EXTRA_PROTEIN, st.protein)
                .putExtra(EXTRA_CALORIES, st.calories)
                .putExtra(EXTRA_CARBS, st.carbs)
                .putExtra(EXTRA_FATS, st.fats)
                .putExtra(EXTRA_NOTIF_ID, notifId);
        return PendingIntent.getBroadcast(c, 51 * notifId + 3, i, PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag());
    }

    /** The protein check-in alarm: its own action and request code so it never replaces the midnight or step alarms. */
    static PendingIntent reminder(Context c) {
        Intent i = new Intent(c, WidgetRefreshReceiver.class).setAction(ACTION_REMINDER);
        return PendingIntent.getBroadcast(c, 2, i, PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag());
    }

    static PendingIntent undo(Context c, int widgetId, String forActionId) {
        Intent i = new Intent(c, WidgetActionReceiver.class)
                .setAction(ACTION_UNDO)
                .setData(Uri.parse("recompos-widget://undo/" + widgetId))
                .putExtra(EXTRA_FOR_ACTION, forActionId);
        return PendingIntent.getBroadcast(c, 31 * widgetId + 97, i, PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag());
    }

    /** The periodic, non-waking step refresh. A different action from the midnight alarm so the two never replace each other. */
    static PendingIntent stepTick(Context c) {
        Intent i = new Intent(c, WidgetRefreshReceiver.class).setAction(ACTION_STEP_TICK);
        return PendingIntent.getBroadcast(c, 1, i, PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag());
    }

    /** Explicit broadcast to our own non-exported refresh receiver (used by the midnight alarm). */
    static PendingIntent refresh(Context c) {
        Intent i = new Intent(c, WidgetRefreshReceiver.class).setAction(ACTION_REFRESH);
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag());
    }
}

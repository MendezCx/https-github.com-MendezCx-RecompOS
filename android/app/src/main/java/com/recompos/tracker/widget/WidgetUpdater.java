package com.recompos.tracker.widget;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.widget.RemoteViews;

import com.recompos.tracker.widget.core.DashboardExtras;
import com.recompos.tracker.widget.core.DashboardExtrasBuilder;
import com.recompos.tracker.widget.core.DateKey;
import com.recompos.tracker.widget.core.OutboxLogic;
import com.recompos.tracker.widget.core.OutboxState;
import com.recompos.tracker.widget.core.ProgressBuilder;
import com.recompos.tracker.widget.core.QuickLogBuilder;
import com.recompos.tracker.widget.core.SizeClass;
import com.recompos.tracker.widget.core.Snapshot;
import com.recompos.tracker.widget.core.StepState;
import com.recompos.tracker.widget.core.ViewModelBuilder;
import com.recompos.tracker.widget.core.WorkoutBuilder;

import java.util.TimeZone;

/**
 * The single place that turns "stored snapshot + the phone's clock right now" into widget pixels.
 * It never throws: a widget problem must not crash or block the app.
 */
final class WidgetUpdater {
    static final String TAG = "RecompOSWidget";

    /** Every widget kind. The midnight alarm lives while ANY of them is on a home screen. */
    private static final Class<?>[] PROVIDERS = {
            ProteinWidgetProvider.class, DashboardWidgetProvider.class,
            WorkoutWidgetProvider.class, ProgressWidgetProvider.class, QuickLogWidgetProvider.class};

    private WidgetUpdater() {}

    /** Instances across ALL providers (onDisabled fires per provider, so alarms are decided on the total). */
    static int totalWidgets(Context c) {
        try {
            AppWidgetManager m = AppWidgetManager.getInstance(c);
            int total = 0;
            for (Class<?> cls : PROVIDERS) total += m.getAppWidgetIds(new ComponentName(c, cls)).length;
            return total;
        } catch (RuntimeException e) {
            DiagLog.error(c, "count widgets", e);
            return 0;
        }
    }

    /** Instances of one provider. */
    static int count(Context c, Class<?> provider) {
        try {
            return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, provider)).length;
        } catch (RuntimeException e) {
            DiagLog.error(c, "count", e);
            return -1;
        }
    }

    static void updateAll(Context c) {
        try {
            AppWidgetManager m = AppWidgetManager.getInstance(c);
            for (Class<?> cls : PROVIDERS) {
                int[] ids = m.getAppWidgetIds(new ComponentName(c, cls));
                if (ids.length > 0) render(c, m, cls, ids);
            }
        } catch (RuntimeException e) {
            DiagLog.error(c, "updateAll", e);
        }
    }

    static void render(Context c, AppWidgetManager m, Class<?> provider, int[] ids) {
        try {
            // The date comes from the device clock NOW, never from when the snapshot was published.
            long now = System.currentTimeMillis();
            String today = DateKey.of(now, TimeZone.getDefault());
            Snapshot snap = SnapshotStore.read(c);
            OutboxState outbox = OutboxStore.load(c);
            // Widget taps the app has not applied yet are added on top so every widget updates instantly, offline.
            int[] pending = snap == null ? new int[] {0, 0} : OutboxLogic.pendingTotals(outbox, today, snap.applied);

            String pref = snap == null ? "auto" : snap.layout;
            StepState steps = StepStore.load(c);
            boolean sensor = false;
            boolean permitted = false;
            if (provider == DashboardWidgetProvider.class && snap != null && snap.steps != null && snap.steps.enabled) {
                sensor = StepSampler.hasSensor(c);
                permitted = StepSampler.permitted(c);
            }

            for (int id : ids) {
                RemoteViews views;
                if (provider == ProteinWidgetProvider.class) {
                    // The 2x2 is the combined "today" widget (protein + calories); the class keeps its old name so an existing widget upgrades in place.
                    SizeClass.Layout layout = WidgetSizes.layout(c, m, id, pref, SizeClass.TODAY_ROOMY_DP);
                    views = WidgetRenderer.today(c, id, ViewModelBuilder.build(snap, today, pending[0], pending[1]), layout);
                } else if (provider == DashboardWidgetProvider.class) {
                    SizeClass.Layout layout = WidgetSizes.layout(c, m, id, pref, SizeClass.DASHBOARD_ROOMY_DP);
                    DashboardExtras extras = layout == SizeClass.Layout.ROOMY
                            ? DashboardExtrasBuilder.build(snap, today, outbox, steps, sensor, permitted, now) : null;
                    views = WidgetRenderer.dashboard(c, id, ViewModelBuilder.build(snap, today, pending[0], pending[1]), layout, extras);
                } else if (provider == WorkoutWidgetProvider.class) {
                    views = WidgetRenderer.workout(c, id, WorkoutBuilder.build(snap));
                } else if (provider == ProgressWidgetProvider.class) {
                    views = WidgetRenderer.progress(c, id, ProgressBuilder.build(snap, today));
                } else {
                    views = WidgetRenderer.quickLog(c, id, QuickLogBuilder.build(snap, today, pending[0], pending[1], outbox, now));
                }
                m.updateAppWidget(id, views);
            }
        } catch (RuntimeException e) {
            DiagLog.error(c, "render", e);
        }
    }
}

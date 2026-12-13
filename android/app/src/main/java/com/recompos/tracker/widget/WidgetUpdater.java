package com.recompos.tracker.widget;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.widget.RemoteViews;

import com.recompos.tracker.widget.core.DateKey;
import com.recompos.tracker.widget.core.ViewModelBuilder;
import com.recompos.tracker.widget.core.WidgetViewModel;

import java.util.TimeZone;

/**
 * The single place that turns "stored snapshot + the phone's clock right now" into widget pixels.
 * It never throws: a widget problem must not crash or block the app.
 */
final class WidgetUpdater {
    static final String TAG = "RecompOSWidget";

    private static final Class<?>[] PROVIDERS = {ProteinWidgetProvider.class, DashboardWidgetProvider.class};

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
            String today = DateKey.of(System.currentTimeMillis(), TimeZone.getDefault());
            WidgetViewModel vm = ViewModelBuilder.build(SnapshotStore.read(c), today);
            for (int id : ids) {
                RemoteViews views = provider == ProteinWidgetProvider.class
                        ? WidgetRenderer.protein(c, id, vm)
                        : WidgetRenderer.dashboard(c, id, vm);
                m.updateAppWidget(id, views);
            }
        } catch (RuntimeException e) {
            DiagLog.error(c, "render", e);
        }
    }
}

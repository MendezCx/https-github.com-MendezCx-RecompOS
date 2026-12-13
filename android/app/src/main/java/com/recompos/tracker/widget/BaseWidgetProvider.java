package com.recompos.tracker.widget;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;

/** Shared lifecycle: render from the stored snapshot, and keep the midnight alarm in step with how many widgets exist. */
public abstract class BaseWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        WidgetUpdater.render(context, manager, getClass(), ids);
        AlarmScheduler.reconcile(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle newOptions) {
        WidgetUpdater.render(context, manager, getClass(), new int[] {id}); // launcher resized the widget
    }

    @Override
    public void onEnabled(Context context) {
        AlarmScheduler.reconcile(context);
    }

    @Override
    public void onDeleted(Context context, int[] ids) {
        AlarmScheduler.reconcile(context);
    }

    @Override
    public void onDisabled(Context context) {
        AlarmScheduler.reconcile(context); // cancels only when NO widget of any provider remains
    }
}

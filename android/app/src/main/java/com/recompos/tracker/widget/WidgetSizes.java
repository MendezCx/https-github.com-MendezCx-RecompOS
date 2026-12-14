package com.recompos.tracker.widget;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.res.Configuration;
import android.os.Bundle;

import com.recompos.tracker.widget.core.SizeClass;

/** Reads the size the launcher actually gave a widget instance and picks the layout (or honours the user's forced choice). */
final class WidgetSizes {
    private WidgetSizes() {}

    static SizeClass.Layout layout(Context c, AppWidgetManager m, int widgetId, String pref, int neededDp) {
        int h = 0;
        try {
            Bundle o = m.getAppWidgetOptions(widgetId);
            if (o != null) {
                boolean portrait = c.getResources().getConfiguration().orientation != Configuration.ORIENTATION_LANDSCAPE;
                h = SizeClass.heightDp(portrait, o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0), o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0));
            }
        } catch (RuntimeException e) {
            DiagLog.error(c, "widget size", e);
        }
        return SizeClass.choose(pref, h, neededDp);
    }
}

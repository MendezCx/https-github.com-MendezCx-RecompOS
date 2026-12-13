package com.recompos.tracker.widget;

import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;

import androidx.core.content.ContextCompat;

import com.recompos.tracker.R;
import com.recompos.tracker.widget.core.LaunchTarget;
import com.recompos.tracker.widget.core.WidgetViewModel;

/** Copies an already-decided WidgetViewModel onto RemoteViews. No logic lives here. */
final class WidgetRenderer {
    private WidgetRenderer() {}

    static RemoteViews protein(Context c, int widgetId, WidgetViewModel vm) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_protein);
        v.setOnClickPendingIntent(R.id.rc_root, WidgetIntents.open(c, LaunchTarget.NUTRITION, widgetId));
        v.setContentDescription(R.id.rc_root, vm.contentDescription);

        boolean numbers = vm.showsNumbers();
        v.setViewVisibility(R.id.rc_content, numbers ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.rc_empty, numbers ? View.GONE : View.VISIBLE);
        if (!numbers) {
            v.setTextViewText(R.id.rc_empty, vm.emptyMessage);
            return v;
        }
        v.setTextViewText(R.id.rc_protein_value, vm.proteinText);
        v.setTextViewText(R.id.rc_protein_target, vm.proteinTargetText);
        v.setProgressBar(R.id.rc_protein_bar, 100, vm.proteinPct, false);
        v.setTextViewText(R.id.rc_protein_badge, vm.proteinBadge);
        v.setTextColor(R.id.rc_protein_badge, color(c, vm.proteinHit ? R.color.rc_emerald : R.color.rc_amber));
        return v;
    }

    static RemoteViews dashboard(Context c, int widgetId, WidgetViewModel vm) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_dashboard);
        v.setOnClickPendingIntent(R.id.rc_root, WidgetIntents.open(c, LaunchTarget.DASHBOARD, widgetId));
        v.setContentDescription(R.id.rc_root, vm.contentDescription);

        String sub = vm.dateLabel;
        if (!vm.dayType.isEmpty()) sub = sub.isEmpty() ? vm.dayType : sub + " \u00B7 " + vm.dayType;
        v.setTextViewText(R.id.rc_header_date, sub);

        boolean numbers = vm.showsNumbers();
        v.setViewVisibility(R.id.rc_content, numbers ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.rc_empty, numbers ? View.GONE : View.VISIBLE);
        if (!numbers) {
            v.setTextViewText(R.id.rc_empty, vm.emptyMessage);
            return v;
        }

        v.setTextViewText(R.id.rc_protein_value, vm.proteinText);
        v.setTextViewText(R.id.rc_protein_target, vm.proteinTargetText);
        v.setProgressBar(R.id.rc_protein_bar, 100, vm.proteinPct, false);
        v.setTextViewText(R.id.rc_protein_badge, vm.proteinBadge);
        v.setTextColor(R.id.rc_protein_badge, color(c, vm.proteinHit ? R.color.rc_emerald : R.color.rc_amber));

        v.setTextViewText(R.id.rc_cal_value, vm.caloriesText);
        v.setTextViewText(R.id.rc_cal_target, vm.caloriesTargetText);
        // RemoteViews cannot swap a progress drawable, so two bars are stacked and one is shown.
        v.setViewVisibility(R.id.rc_cal_bar_sky, vm.caloriesOver ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.rc_cal_bar_amber, vm.caloriesOver ? View.VISIBLE : View.GONE);
        v.setProgressBar(R.id.rc_cal_bar_sky, 100, vm.caloriesPct, false);
        v.setProgressBar(R.id.rc_cal_bar_amber, 100, vm.caloriesPct, false);
        v.setTextViewText(R.id.rc_cal_badge, vm.caloriesBadge);
        v.setTextColor(R.id.rc_cal_badge, color(c, vm.caloriesOver ? R.color.rc_amber : R.color.rc_muted));
        return v;
    }

    private static int color(Context c, int resId) {
        return ContextCompat.getColor(c, resId);
    }
}

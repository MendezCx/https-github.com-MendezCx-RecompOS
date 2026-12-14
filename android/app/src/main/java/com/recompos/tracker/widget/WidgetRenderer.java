package com.recompos.tracker.widget;

import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;

import androidx.core.content.ContextCompat;

import com.recompos.tracker.R;
import com.recompos.tracker.widget.core.DashboardExtras;
import com.recompos.tracker.widget.core.LaunchTarget;
import com.recompos.tracker.widget.core.ProgressViewModel;
import com.recompos.tracker.widget.core.QuickLogViewModel;
import com.recompos.tracker.widget.core.SizeClass;
import com.recompos.tracker.widget.core.WidgetViewModel;
import com.recompos.tracker.widget.core.WorkoutViewModel;

/** Copies an already-decided WidgetViewModel onto RemoteViews. No logic lives here. */
final class WidgetRenderer {
    private WidgetRenderer() {}

    // ---------------------------------------------------------------- shared nutrition rows
    private static void bindProtein(Context c, RemoteViews v, WidgetViewModel vm) {
        v.setTextViewText(R.id.rc_protein_value, vm.proteinText);
        v.setTextViewText(R.id.rc_protein_target, vm.proteinTargetText);
        v.setProgressBar(R.id.rc_protein_bar, 100, vm.proteinPct, false);
        v.setTextViewText(R.id.rc_protein_badge, vm.proteinBadge);
        v.setTextColor(R.id.rc_protein_badge, color(c, vm.proteinHit ? R.color.rc_emerald : R.color.rc_amber));
    }

    private static void bindCalories(Context c, RemoteViews v, WidgetViewModel vm) {
        v.setTextViewText(R.id.rc_cal_value, vm.caloriesText);
        v.setTextViewText(R.id.rc_cal_target, vm.caloriesTargetText);
        // RemoteViews cannot swap a progress drawable, so two bars are stacked and one is shown.
        v.setViewVisibility(R.id.rc_cal_bar_sky, vm.caloriesOver ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.rc_cal_bar_amber, vm.caloriesOver ? View.VISIBLE : View.GONE);
        v.setProgressBar(R.id.rc_cal_bar_sky, 100, vm.caloriesPct, false);
        v.setProgressBar(R.id.rc_cal_bar_amber, 100, vm.caloriesPct, false);
        v.setTextViewText(R.id.rc_cal_badge, vm.caloriesBadge);
        v.setTextColor(R.id.rc_cal_badge, color(c, vm.caloriesOver ? R.color.rc_amber : R.color.rc_muted));
    }

    // ---------------------------------------------------------------- 2x2 today (protein + calories)
    static RemoteViews today(Context c, int widgetId, WidgetViewModel vm, SizeClass.Layout layout) {
        RemoteViews v = new RemoteViews(c.getPackageName(), layout == SizeClass.Layout.ROOMY ? R.layout.widget_today : R.layout.widget_today_compact);
        v.setOnClickPendingIntent(R.id.rc_root, WidgetIntents.open(c, LaunchTarget.NUTRITION, widgetId));
        v.setContentDescription(R.id.rc_root, vm.contentDescription);

        boolean numbers = vm.showsNumbers();
        v.setViewVisibility(R.id.rc_content, numbers ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.rc_empty, numbers ? View.GONE : View.VISIBLE);
        if (!numbers) {
            v.setTextViewText(R.id.rc_empty, vm.emptyMessage);
            return v;
        }
        bindProtein(c, v, vm);
        bindCalories(c, v, vm);
        return v;
    }

    // ---------------------------------------------------------------- 4x2 dashboard
    /** @param extras only used (and only non-null) for the roomy layout. */
    static RemoteViews dashboard(Context c, int widgetId, WidgetViewModel vm, SizeClass.Layout layout, DashboardExtras extras) {
        boolean roomy = layout == SizeClass.Layout.ROOMY;
        RemoteViews v = new RemoteViews(c.getPackageName(), roomy ? R.layout.widget_dashboard_roomy : R.layout.widget_dashboard);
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
        bindProtein(c, v, vm);
        bindCalories(c, v, vm);
        if (roomy && extras != null) bindExtras(c, v, extras);
        return v;
    }

    private static void bindExtras(Context c, RemoteViews v, DashboardExtras x) {
        v.setTextViewText(R.id.rc_steps_value, x.stepsValue);
        v.setTextViewText(R.id.rc_steps_target, x.stepsTarget);
        v.setProgressBar(R.id.rc_steps_bar, 100, x.stepsPct, false);
        v.setTextViewText(R.id.rc_steps_note, x.stepsNote);
        boolean problem = x.stepsMode == DashboardExtras.StepsMode.NEEDS_PERMISSION || x.stepsMode == DashboardExtras.StepsMode.NO_SENSOR;
        v.setTextColor(R.id.rc_steps_note, color(c, problem ? R.color.rc_amber : R.color.rc_muted));
        v.setTextViewText(R.id.rc_wt_value, x.weightValue);
        v.setTextViewText(R.id.rc_wt_note, x.weightNote);
        v.setTextViewText(R.id.rc_lastmeal, x.lastMeal);
    }

    // ---------------------------------------------------------------- workout companion
    private static final int[] WK_ROW = {R.id.rc_wk0, R.id.rc_wk1, R.id.rc_wk2, R.id.rc_wk3};
    private static final int[] WK_NAME = {R.id.rc_wk0_name, R.id.rc_wk1_name, R.id.rc_wk2_name, R.id.rc_wk3_name};
    private static final int[] WK_LAST = {R.id.rc_wk0_last, R.id.rc_wk1_last, R.id.rc_wk2_last, R.id.rc_wk3_last};
    private static final int[] WK_HINT = {R.id.rc_wk0_hint, R.id.rc_wk1_hint, R.id.rc_wk2_hint, R.id.rc_wk3_hint};

    static RemoteViews workout(Context c, int widgetId, WorkoutViewModel vm) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_workout);
        v.setContentDescription(R.id.rc_root, vm.contentDescription);
        boolean ready = vm.state == WorkoutViewModel.State.READY;
        // Tapping opens Workout with the shown template preselected.
        v.setOnClickPendingIntent(R.id.rc_root, WidgetIntents.open(c, LaunchTarget.WORKOUT, widgetId, ready ? vm.templateId : ""));
        v.setViewVisibility(R.id.rc_content, ready ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.rc_empty, ready ? View.GONE : View.VISIBLE);
        if (!ready) {
            v.setTextViewText(R.id.rc_empty, vm.emptyMessage);
            return v;
        }
        v.setTextViewText(R.id.rc_title, vm.title);
        for (int i = 0; i < 4; i++) {
            boolean has = i < vm.names.length;
            v.setViewVisibility(WK_ROW[i], has ? View.VISIBLE : View.GONE);
            if (!has) continue;
            v.setTextViewText(WK_NAME[i], vm.names[i]);
            v.setTextViewText(WK_LAST[i], vm.lasts[i]);
            v.setTextViewText(WK_HINT[i], vm.hints[i]);
        }
        return v;
    }

    // ---------------------------------------------------------------- progress / trend weight
    static RemoteViews progress(Context c, int widgetId, ProgressViewModel vm) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_progress);
        v.setOnClickPendingIntent(R.id.rc_root, WidgetIntents.open(c, LaunchTarget.PROGRESS, widgetId));
        v.setContentDescription(R.id.rc_root, vm.contentDescription);
        boolean ready = vm.state == ProgressViewModel.State.READY;
        v.setViewVisibility(R.id.rc_content, ready ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.rc_empty, ready ? View.GONE : View.VISIBLE);
        if (!ready) {
            v.setTextViewText(R.id.rc_empty, vm.emptyMessage);
            return v;
        }
        v.setTextViewText(R.id.rc_pg_value, vm.trendText);
        v.setTextViewText(R.id.rc_pg_rate, vm.rateText);
        v.setTextViewText(R.id.rc_pg_goal, vm.goalText);
        v.setTextViewText(R.id.rc_pg_scale, vm.staleText.isEmpty() ? vm.scaleText : vm.scaleText + " \u00B7 " + vm.staleText);
        v.setImageViewBitmap(R.id.rc_chart, ChartRenderer.render(vm.px, vm.py, color(c, R.color.rc_emerald), color(c, R.color.rc_stroke)));
        return v;
    }

    // ---------------------------------------------------------------- quick log
    private static final int[] QL_BTN = {R.id.rc_btn0, R.id.rc_btn1, R.id.rc_btn2, R.id.rc_btn3};
    private static final int[] QL_NAME = {R.id.rc_btn0_name, R.id.rc_btn1_name, R.id.rc_btn2_name, R.id.rc_btn3_name};
    private static final int[] QL_MACRO = {R.id.rc_btn0_macro, R.id.rc_btn1_macro, R.id.rc_btn2_macro, R.id.rc_btn3_macro};

    static RemoteViews quickLog(Context c, int widgetId, QuickLogViewModel vm) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_quicklog);
        v.setOnClickPendingIntent(R.id.rc_root, WidgetIntents.open(c, LaunchTarget.NUTRITION, widgetId));
        v.setContentDescription(R.id.rc_root, vm.contentDescription);
        boolean ready = vm.state == QuickLogViewModel.State.READY;
        v.setViewVisibility(R.id.rc_content, ready ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.rc_empty, ready ? View.GONE : View.VISIBLE);
        if (!ready) {
            v.setTextViewText(R.id.rc_empty, vm.emptyMessage);
            return v;
        }
        v.setTextViewText(R.id.rc_ql_summary, vm.summary);
        for (int i = 0; i < 4; i++) {
            boolean has = i < vm.buttons.length;
            v.setViewVisibility(QL_BTN[i], has ? View.VISIBLE : View.INVISIBLE);
            if (!has) continue;
            QuickLogViewModel.Button b = vm.buttons[i];
            v.setTextViewText(QL_NAME[i], b.name);
            v.setTextViewText(QL_MACRO[i], b.macros);
            v.setContentDescription(QL_BTN[i], "Log " + b.staple.name + ", " + b.staple.protein + " grams protein, " + b.staple.calories + " calories");
            v.setOnClickPendingIntent(QL_BTN[i], WidgetIntents.log(c, widgetId, i, b.staple));
        }
        v.setTextViewText(R.id.rc_ql_status, vm.status);
        v.setTextColor(R.id.rc_ql_status, color(c, vm.showUndo ? R.color.rc_emerald : R.color.rc_muted));
        v.setViewVisibility(R.id.rc_ql_undo, vm.showUndo ? View.VISIBLE : View.GONE);
        if (vm.showUndo) {
            v.setOnClickPendingIntent(R.id.rc_ql_undo, WidgetIntents.undo(c, widgetId, vm.undoForActionId));
            v.setContentDescription(R.id.rc_ql_undo, "Undo the last logged food");
        }
        return v;
    }

    private static int color(Context c, int resId) {
        return ContextCompat.getColor(c, resId);
    }
}

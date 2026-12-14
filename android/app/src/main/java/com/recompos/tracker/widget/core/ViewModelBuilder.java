package com.recompos.tracker.widget.core;

import java.util.Locale;

/**
 * Turns the stored snapshot plus the device's CURRENT date into what a widget shows.
 * Number semantics deliberately mirror src/derived.js dayStats() so widgets and app always agree:
 *   protein bar = protein / proteinMax, badge "HIT {floor}g+" once protein >= floor, else "{n}g left"
 *   calorie bar = calories / calMax, "{n} left" never negative, bar turns amber when over calMax
 */
public final class ViewModelBuilder {
    private ViewModelBuilder() {}

    public static WidgetViewModel build(Snapshot snap, String nowDate) {
        return build(snap, nowDate, 0, 0);
    }

    /**
     * @param pendingProtein/pendingCalories widget-logged meals the app has not applied yet (see OutboxLogic.pendingTotals),
     *                                       added so every widget reflects a tap immediately, even with the app closed.
     */
    public static WidgetViewModel build(Snapshot snap, String nowDate, int pendingProtein, int pendingCalories) {
        WidgetViewModel vm = new WidgetViewModel();
        boolean haveNow = DateKey.isValid(nowDate);
        vm.dateLabel = haveNow ? DateKey.shortLabel(nowDate) : "";

        if (snap == null || SnapshotValidator.validate(snap) != null) {
            vm.state = WidgetViewModel.State.UNINITIALIZED;
            vm.emptyMessage = "Open RecompOS to set up this widget";
            vm.contentDescription = "RecompOS widget. Open the app to set it up.";
            return vm;
        }
        if (snap.hidden) {
            vm.state = WidgetViewModel.State.HIDDEN;
            vm.emptyMessage = "Nutrition hidden. Tap to open";
            vm.contentDescription = "RecompOS widget. Nutrition numbers are hidden. Tap to open the app.";
            return vm;
        }

        // Any date mismatch (midnight passed, or the clock was moved either way) means these numbers
        // are not "today's". Show an empty new day with the last known targets instead of stale totals.
        boolean sameDay = haveNow && snap.date.equals(nowDate);
        vm.state = sameDay ? WidgetViewModel.State.READY : WidgetViewModel.State.NEW_DAY;
        vm.dayType = snap.dayType;

        vm.protein = Math.max(0, (sameDay ? snap.protein : 0) + pendingProtein);
        vm.calories = Math.max(0, (sameDay ? snap.calories : 0) + pendingCalories);

        int proteinMax = Math.max(1, snap.proteinMax);
        int calMax = Math.max(1, snap.calMax);

        vm.proteinText = String.valueOf(vm.protein);
        vm.proteinTargetText = "/ " + snap.proteinMax + "g";
        vm.proteinPct = pct(vm.protein, proteinMax);
        vm.proteinHit = vm.protein >= snap.proteinFloor;
        vm.proteinBadge = vm.proteinHit
                ? "HIT " + snap.proteinFloor + "g+"
                : Math.max(0, snap.proteinFloor - vm.protein) + "g left";

        vm.caloriesText = grouped(vm.calories);
        vm.caloriesTargetText = "/ " + grouped(snap.calMax);
        vm.caloriesPct = pct(vm.calories, calMax);
        vm.caloriesOver = vm.calories > snap.calMax;
        vm.caloriesBadge = grouped(Math.max(0, snap.calMax - vm.calories)) + " left";

        vm.contentDescription = "RecompOS. Protein " + vm.protein + " of " + snap.proteinMax + " grams, "
                + vm.proteinBadge + ". Calories " + vm.calories + " of " + snap.calMax + ", " + vm.caloriesBadge
                + (sameDay ? "." : ". New day, nothing logged yet.");
        return vm;
    }

    private static int pct(int value, int max) {
        long p = Math.round((double) value / (double) max * 100.0);
        return (int) Math.max(0L, Math.min(100L, p));
    }

    private static String grouped(int n) {
        return String.format(Locale.US, "%,d", n);
    }
}

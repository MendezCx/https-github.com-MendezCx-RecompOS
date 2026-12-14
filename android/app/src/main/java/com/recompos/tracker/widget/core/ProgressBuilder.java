package com.recompos.tracker.widget.core;

public final class ProgressBuilder {
    private ProgressBuilder() {}

    public static ProgressViewModel build(Snapshot snap, String nowDate) {
        ProgressViewModel vm = new ProgressViewModel();
        if (snap == null || SnapshotValidator.validate(snap) != null) {
            vm.state = ProgressViewModel.State.UNINITIALIZED;
            vm.emptyMessage = "Open RecompOS to set up this widget";
            vm.contentDescription = "RecompOS progress widget. Open the app to set it up.";
            return vm;
        }
        if (snap.hidden) {
            vm.state = ProgressViewModel.State.HIDDEN;
            vm.emptyMessage = "Weight hidden. Tap to open";
            vm.contentDescription = "RecompOS progress widget. Weight is hidden. Tap to open the app.";
            return vm;
        }
        ProgressInfo p = snap.progress;
        if (p == null) {
            vm.state = ProgressViewModel.State.EMPTY;
            vm.emptyMessage = "Log your weight in the app to see a trend";
            vm.contentDescription = "RecompOS progress widget. Log your weight in the app to see a trend.";
            return vm;
        }
        vm.state = ProgressViewModel.State.READY;
        vm.trendText = Fmt.tenths(p.trend10);
        vm.rateText = p.hasRate ? Fmt.signedHundredths(p.rate100) + " lb/week" : "trend needs a week of data";
        int delta = p.trend10 - p.goal10;
        if (p.goal10 > 0) {
            vm.goalText = Math.abs(delta) < 5
                    ? "at your " + Fmt.tenths(p.goal10) + " lb goal"
                    : Fmt.tenths(Math.abs(delta)) + " lb " + (delta > 0 ? "above " : "below ") + Fmt.tenths(p.goal10);
        }
        String when = "";
        if (DateKey.isValid(p.scaleDate) && DateKey.isValid(nowDate)) {
            int ago = DateKey.daysBetween(p.scaleDate, nowDate);
            when = ago <= 0 ? "today" : ago == 1 ? "yesterday" : ago + " days ago";
        }
        vm.scaleText = "scale " + Fmt.tenths(p.scale10) + (when.isEmpty() ? "" : " \u00B7 " + when);
        if (DateKey.isValid(nowDate) && !snap.date.equals(nowDate)) vm.staleText = "as of " + DateKey.shortLabel(snap.date);
        vm.px = p.px;
        vm.py = p.py;
        vm.contentDescription = "RecompOS trend weight " + vm.trendText + " pounds. " + (p.hasRate ? vm.rateText + ". " : "")
                + vm.goalText + ". " + vm.scaleText + ".";
        return vm;
    }
}

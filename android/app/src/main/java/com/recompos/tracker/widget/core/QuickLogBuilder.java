package com.recompos.tracker.widget.core;

public final class QuickLogBuilder {
    private QuickLogBuilder() {}

    public static QuickLogViewModel build(Snapshot snap, String nowDate, int pendingProtein, int pendingCalories,
                                          OutboxState outbox, long nowMs) {
        QuickLogViewModel vm = new QuickLogViewModel();
        WidgetViewModel base = ViewModelBuilder.build(snap, nowDate, pendingProtein, pendingCalories);
        vm.dateLabel = base.dateLabel;

        if (base.state == WidgetViewModel.State.UNINITIALIZED) {
            vm.state = QuickLogViewModel.State.UNINITIALIZED;
            vm.emptyMessage = base.emptyMessage;
            vm.contentDescription = base.contentDescription;
            return vm;
        }
        if (base.state == WidgetViewModel.State.HIDDEN) {
            vm.state = QuickLogViewModel.State.HIDDEN;
            vm.emptyMessage = "Quick log hidden. Tap to open";
            vm.contentDescription = "RecompOS quick log. Hidden. Tap to open the app.";
            return vm;
        }
        if (snap.staples.length == 0) {
            vm.state = QuickLogViewModel.State.NO_FOODS;
            vm.emptyMessage = "Save foods in the app to log them here";
            vm.contentDescription = "RecompOS quick log. No saved foods yet. Tap to open the app.";
            return vm;
        }

        vm.state = QuickLogViewModel.State.READY;
        int n = Math.min(4, snap.staples.length);
        vm.buttons = new QuickLogViewModel.Button[n];
        for (int i = 0; i < n; i++) vm.buttons[i] = new QuickLogViewModel.Button(snap.staples[i]);
        vm.summary = base.protein + "g P \u00B7 " + base.caloriesText + " kcal";

        LastAction last = outbox.last;
        if (last != null && nowMs - last.at <= OutboxLogic.UNDO_WINDOW_MS && nowMs - last.at >= 0) {
            vm.status = "\u2713 Logged " + Fmt.clip(last.name, 20) + " \u00B7 " + last.protein + "g \u00B7 " + Fmt.grouped(last.calories) + " kcal";
            vm.showUndo = true;
            vm.undoForActionId = last.id;
        } else {
            vm.status = "Tap a food to log it";
        }
        StringBuilder d = new StringBuilder("RecompOS quick log. Today ").append(vm.summary).append(". Foods: ");
        for (int i = 0; i < n; i++) d.append(vm.buttons[i].name).append(i + 1 < n ? ", " : ".");
        vm.contentDescription = d.toString();
        return vm;
    }
}

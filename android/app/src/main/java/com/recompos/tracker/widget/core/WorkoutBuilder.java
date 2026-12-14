package com.recompos.tracker.widget.core;

public final class WorkoutBuilder {
    private WorkoutBuilder() {}

    public static WorkoutViewModel build(Snapshot snap) {
        WorkoutViewModel vm = new WorkoutViewModel();
        if (snap == null || SnapshotValidator.validate(snap) != null) {
            vm.state = WorkoutViewModel.State.UNINITIALIZED;
            vm.emptyMessage = "Open RecompOS to set up this widget";
            vm.contentDescription = "RecompOS workout widget. Open the app to set it up.";
            return vm;
        }
        // Workout numbers are not nutrition or weight, so "hide sensitive" does not blank this widget.
        if (snap.workout == null || snap.workout.items.length == 0) {
            vm.state = WorkoutViewModel.State.EMPTY;
            vm.emptyMessage = snap.workout == null ? "Open RecompOS to load your workout" : "Add exercises to this template in the app";
            vm.contentDescription = "RecompOS workout widget. " + vm.emptyMessage + ".";
            return vm;
        }
        WorkoutPlan w = snap.workout;
        int n = Math.min(4, w.items.length);
        vm.state = WorkoutViewModel.State.READY;
        vm.title = "Next: " + Fmt.clip(w.templateName, 22);
        vm.templateId = w.templateId;
        vm.names = new String[n];
        vm.lasts = new String[n];
        vm.hints = new String[n];
        StringBuilder d = new StringBuilder("RecompOS next workout, ").append(w.templateName).append(". ");
        for (int i = 0; i < n; i++) {
            WorkoutPlan.Item it = w.items[i];
            vm.names[i] = Fmt.clip(it.name, 22);
            vm.lasts[i] = Fmt.clip(it.last, 30);
            vm.hints[i] = Fmt.clip(it.hint, 16);
            d.append(it.name).append(", last ").append(it.last).append(it.hint.isEmpty() ? "" : ", try " + it.hint).append(". ");
        }
        vm.contentDescription = d.toString();
        return vm;
    }
}

package com.recompos.tracker.widget;

import android.content.Context;
import android.content.SharedPreferences;

import com.recompos.tracker.widget.core.LastMeal;
import com.recompos.tracker.widget.core.ProgressInfo;
import com.recompos.tracker.widget.core.RemindersConfig;
import com.recompos.tracker.widget.core.Snapshot;
import com.recompos.tracker.widget.core.SnapshotGate;
import com.recompos.tracker.widget.core.SnapshotValidator;
import com.recompos.tracker.widget.core.Staple;
import com.recompos.tracker.widget.core.StepsConfig;
import com.recompos.tracker.widget.core.WorkoutPlan;

import java.util.ArrayList;
import java.util.List;

/**
 * Persists the latest snapshot in SharedPreferences as plain typed keys (no JSON on the native side).
 * This file is excluded from Android backup and device transfer (see res/xml/backup_rules.xml).
 * All access is serialized by one lock; a write replaces every key in a single atomic commit.
 */
final class SnapshotStore {
    static final String FILE = "recompos_widget_snapshot_v1";
    private static final Object LOCK = new Object();

    private SnapshotStore() {}

    /** @return the stored snapshot, or null if none/invalid (widgets then show the uninitialized state). */
    static Snapshot read(Context context) {
        synchronized (LOCK) {
            SharedPreferences p = context.getSharedPreferences(FILE, Context.MODE_PRIVATE);
            if (!p.contains("schemaVersion")) return null;

            int stapleCount = Math.max(0, Math.min(4, p.getInt("stc", 0)));
            Staple[] staples = new Staple[stapleCount];
            for (int i = 0; i < stapleCount; i++) {
                staples[i] = new Staple(p.getString("st" + i + "_id", ""), p.getString("st" + i + "_n", ""),
                        p.getInt("st" + i + "_p", 0), p.getInt("st" + i + "_c", 0),
                        p.getInt("st" + i + "_cb", 0), p.getInt("st" + i + "_f", 0));
            }

            WorkoutPlan workout = null;
            if (p.getBoolean("wk", false)) {
                int n = Math.max(0, Math.min(5, p.getInt("wkN", 0)));
                WorkoutPlan.Item[] items = new WorkoutPlan.Item[n];
                for (int i = 0; i < n; i++) {
                    items[i] = new WorkoutPlan.Item(p.getString("wk" + i + "_n", ""), p.getString("wk" + i + "_l", ""), p.getString("wk" + i + "_h", ""));
                }
                workout = new WorkoutPlan(p.getString("wkId", ""), p.getString("wkName", ""), items);
            }

            ProgressInfo progress = null;
            if (p.getBoolean("pg", false)) {
                progress = new ProgressInfo(p.getInt("pgTrend", 0), p.getInt("pgScale", 0), p.getString("pgScaleDate", ""),
                        p.getBoolean("pgHasRate", false), p.getInt("pgRate", 0), p.getInt("pgGoal", 0),
                        ints(p.getString("pgPx", "")), ints(p.getString("pgPy", "")));
            }

            LastMeal lastMeal = p.getBoolean("lm", false)
                    ? new LastMeal(p.getString("lmN", ""), p.getInt("lmP", 0), p.getInt("lmC", 0), p.getString("lmT", "")) : null;
            StepsConfig steps = p.getBoolean("stCfg", false) ? new StepsConfig(p.getBoolean("stEn", false), p.getInt("stGoal", 8000)) : null;

            RemindersConfig reminders = p.getBoolean("rmCfg", false) ? new RemindersConfig(p.getBoolean("rmEn", false), p.getInt("rmStart", 12), p.getInt("rmEnd", 20)) : null;

            Snapshot s = new Snapshot(
                    p.getInt("schemaVersion", 0),
                    p.getString("sessionId", ""),
                    p.getLong("seq", 0L),
                    p.getString("date", ""),
                    p.getBoolean("hidden", false),
                    p.getString("dayType", ""),
                    p.getInt("protein", 0),
                    p.getInt("proteinFloor", 0),
                    p.getInt("proteinMax", 1),
                    p.getInt("calories", 0),
                    p.getInt("calMin", 0),
                    p.getInt("calMax", 1),
                    strings(p.getString("applied", "")), staples, workout, progress,
                    lastMeal, steps, p.getString("layout", "auto"), reminders);
            return SnapshotValidator.validate(s) == null ? s : null;
        }
    }

    /** @return true if the snapshot was accepted and stored, false if it was invalid or stale. */
    static boolean writeIfNewer(Context context, Snapshot in) {
        if (SnapshotValidator.validate(in) != null) return false;
        synchronized (LOCK) {
            SharedPreferences p = context.getSharedPreferences(FILE, Context.MODE_PRIVATE);
            String storedSession = p.getString("sessionId", null);
            long storedSeq = p.getLong("seq", 0L);
            if (!SnapshotGate.accept(storedSession, storedSeq, in.sessionId, in.seq)) return false;

            SharedPreferences.Editor e = p.edit().clear()
                    .putInt("schemaVersion", in.schemaVersion)
                    .putString("sessionId", in.sessionId)
                    .putLong("seq", in.seq)
                    .putString("date", in.date)
                    .putBoolean("hidden", in.hidden)
                    .putString("dayType", in.dayType)
                    .putInt("protein", in.protein)
                    .putInt("proteinFloor", in.proteinFloor)
                    .putInt("proteinMax", in.proteinMax)
                    .putInt("calories", in.calories)
                    .putInt("calMin", in.calMin)
                    .putInt("calMax", in.calMax)
                    .putString("layout", in.layout)
                    .putString("applied", join(in.applied))
                    .putInt("stc", in.staples.length);
            for (int i = 0; i < in.staples.length; i++) {
                Staple s = in.staples[i];
                e.putString("st" + i + "_id", s.id).putString("st" + i + "_n", s.name).putInt("st" + i + "_p", s.protein)
                        .putInt("st" + i + "_c", s.calories).putInt("st" + i + "_cb", s.carbs).putInt("st" + i + "_f", s.fats);
            }
            if (in.workout != null) {
                e.putBoolean("wk", true).putString("wkId", in.workout.templateId).putString("wkName", in.workout.templateName)
                        .putInt("wkN", in.workout.items.length);
                for (int i = 0; i < in.workout.items.length; i++) {
                    WorkoutPlan.Item it = in.workout.items[i];
                    e.putString("wk" + i + "_n", it.name).putString("wk" + i + "_l", it.last).putString("wk" + i + "_h", it.hint);
                }
            }
            if (in.reminders != null) e.putBoolean("rmCfg", true).putBoolean("rmEn", in.reminders.enabled).putInt("rmStart", in.reminders.startHour).putInt("rmEnd", in.reminders.endHour);
            if (in.steps != null) e.putBoolean("stCfg", true).putBoolean("stEn", in.steps.enabled).putInt("stGoal", in.steps.goal);
            if (in.lastMeal != null) {
                e.putBoolean("lm", true).putString("lmN", in.lastMeal.name).putInt("lmP", in.lastMeal.protein)
                        .putInt("lmC", in.lastMeal.calories).putString("lmT", in.lastMeal.time);
            }
            if (in.progress != null) {
                ProgressInfo g = in.progress;
                e.putBoolean("pg", true).putInt("pgTrend", g.trend10).putInt("pgScale", g.scale10).putString("pgScaleDate", g.scaleDate)
                        .putBoolean("pgHasRate", g.hasRate).putInt("pgRate", g.rate100).putInt("pgGoal", g.goal10)
                        .putString("pgPx", join(g.px)).putString("pgPy", join(g.py));
            }
            return e.commit();
        }
    }

    private static String join(String[] a) {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < a.length; i++) b.append(i == 0 ? "" : ",").append(a[i]);
        return b.toString();
    }

    private static String join(int[] a) {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < a.length; i++) b.append(i == 0 ? "" : ",").append(a[i]);
        return b.toString();
    }

    private static String[] strings(String csv) {
        if (csv == null || csv.isEmpty()) return new String[0];
        return csv.split(",");
    }

    private static int[] ints(String csv) {
        if (csv == null || csv.isEmpty()) return new int[0];
        String[] parts = csv.split(",");
        List<Integer> out = new ArrayList<Integer>();
        for (String s : parts) {
            try {
                out.add(Integer.parseInt(s.trim()));
            } catch (NumberFormatException e) {
                return new int[0]; // damaged: validation will treat the progress block as invalid
            }
        }
        int[] r = new int[out.size()];
        for (int i = 0; i < r.length; i++) r[i] = out.get(i);
        return r;
    }
}

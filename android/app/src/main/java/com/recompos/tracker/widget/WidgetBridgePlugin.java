package com.recompos.tracker.widget;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.recompos.tracker.widget.core.DateKey;
import com.recompos.tracker.widget.core.IdRules;
import com.recompos.tracker.widget.core.ReminderSchedule;
import com.recompos.tracker.widget.core.ReminderState;
import com.recompos.tracker.widget.core.RemindersConfig;
import com.recompos.tracker.widget.core.LastMeal;
import com.recompos.tracker.widget.core.LaunchTarget;
import com.recompos.tracker.widget.core.OutboxEntry;
import com.recompos.tracker.widget.core.OutboxLogic;
import com.recompos.tracker.widget.core.OutboxState;
import com.recompos.tracker.widget.core.ProgressInfo;
import com.recompos.tracker.widget.core.Snapshot;
import com.recompos.tracker.widget.core.SnapshotValidator;
import com.recompos.tracker.widget.core.Staple;
import com.recompos.tracker.widget.core.StepState;
import com.recompos.tracker.widget.core.StepTracker;
import com.recompos.tracker.widget.core.StepsConfig;
import com.recompos.tracker.widget.core.WorkoutPlan;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.lang.ref.WeakReference;
import java.util.HashSet;
import java.util.Set;
import java.util.TimeZone;

/**
 * Capacitor bridge between the React app and native widgets. Widget failures are contained here and must
 * never break the app.
 *
 *   publishSnapshot      app -> native, one way. Resolves {accepted, reason?, widgets}; never rejects for widget problems.
 *   consumeLaunchTarget  native -> app. The pending validated screen (and optional workout template), once.
 *   readOutbox / ackOutbox / clearOutbox   widget-logged meals. The app reads them, applies them to its OWN data,
 *                        and only then acknowledges them; a restore clears them.
 *   stepsStatus / requestStepPermission / sampleSteps / readSteps   the phone's step counter (only when the user turns it on)
 *   events: "launchTarget" (a widget opened the running app), "outboxChanged" (a widget logged a meal).
 */
@CapacitorPlugin(
        name = "WidgetBridge",
        permissions = {
                @Permission(alias = "activity", strings = {"android.permission.ACTIVITY_RECOGNITION"}),
                @Permission(alias = "notifications", strings = {"android.permission.POST_NOTIFICATIONS"})
        })
public class WidgetBridgePlugin extends Plugin {
    private static final Object LOCK = new Object();
    private static WeakReference<WidgetBridgePlugin> live;
    private String pendingTarget;
    private String pendingTemplate;

    @Override
    public void load() {
        Log.i(WidgetUpdater.TAG, "WidgetBridge plugin loaded");
        live = new WeakReference<WidgetBridgePlugin>(this);
        // Cold start: the activity was launched by a widget tap.
        Activity a = getActivity();
        if (a != null) stash(a.getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        // Warm start: app already running (singleTask). Works even if the WebView never fires visibilitychange.
        if (stash(intent)) notifyListeners("launchTarget", new JSObject(), true);
    }

    /** Called by the tap receiver when a widget logged something while the app process is alive. */
    static void notifyOutboxChanged() {
        final WidgetBridgePlugin p = live == null ? null : live.get();
        if (p == null) return;
        new Handler(Looper.getMainLooper()).post(new Runnable() {
            @Override
            public void run() {
                p.notifyListeners("outboxChanged", new JSObject(), false);
            }
        });
    }

    private boolean stash(Intent intent) {
        if (intent == null) return false;
        String target = LaunchTarget.validate(intent.getStringExtra(WidgetIntents.EXTRA_TARGET));
        if (target == null) return false;
        String template = intent.getStringExtra(WidgetIntents.EXTRA_TEMPLATE_ID);
        synchronized (LOCK) {
            pendingTarget = target;
            pendingTemplate = IdRules.isValid(template) ? template : null;
        }
        return true;
    }

    @PluginMethod
    public void consumeLaunchTarget(PluginCall call) {
        String target;
        String template;
        synchronized (LOCK) {
            target = pendingTarget;
            template = pendingTemplate;
            pendingTarget = null;
            pendingTemplate = null;
        }
        // Clear it from the activity's intent too, so a config-change recreate cannot re-navigate.
        Activity a = getActivity();
        if (a != null && a.getIntent() != null) {
            a.getIntent().removeExtra(WidgetIntents.EXTRA_TARGET);
            a.getIntent().removeExtra(WidgetIntents.EXTRA_TEMPLATE_ID);
        }
        JSObject ret = new JSObject();
        if (target != null) ret.put("target", target);
        if (target != null && template != null) ret.put("templateId", template);
        call.resolve(ret);
    }

    // ------------------------------------------------------------------ snapshot

    @PluginMethod
    public void publishSnapshot(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            Snapshot s = parse(call.getData());
            String problem = SnapshotValidator.validate(s);
            if (problem != null) {
                ret.put("accepted", false);
                ret.put("reason", problem);
                call.resolve(ret);
                return;
            }
            Context app = getContext().getApplicationContext();
            boolean accepted = SnapshotStore.writeIfNewer(app, s);
            if (accepted) {
                WidgetUpdater.updateAll(app);
                AlarmScheduler.reconcile(app);
            }
            ret.put("accepted", accepted);
            if (!accepted) ret.put("reason", "stale");
            ret.put("widgets", WidgetUpdater.totalWidgets(app));
        } catch (JSONException e) {
            ret.put("accepted", false);
            ret.put("reason", "malformed");
        } catch (RuntimeException e) {
            DiagLog.error(getContext().getApplicationContext(), "publishSnapshot", e);
            ret.put("accepted", false);
            ret.put("reason", "native-error");
        }
        call.resolve(ret);
    }

    // ------------------------------------------------------------------ outbox

    @PluginMethod
    public void readOutbox(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            OutboxState s = OutboxStore.load(getContext().getApplicationContext());
            JSArray actions = new JSArray();
            for (OutboxEntry e : s.entries) {
                JSObject o = new JSObject();
                o.put("id", e.id);
                o.put("type", e.type);
                o.put("date", e.date);
                o.put("at", e.at);
                o.put("name", e.name);
                o.put("protein", e.protein);
                o.put("calories", e.calories);
                o.put("carbs", e.carbs);
                o.put("fats", e.fats);
                o.put("undoOf", e.undoOf);
                actions.put(o);
            }
            ret.put("actions", actions);
        } catch (RuntimeException e) {
            DiagLog.error(getContext().getApplicationContext(), "readOutbox", e);
            ret.put("error", String.valueOf(e));
        }
        call.resolve(ret);
    }

    /** The app confirms it PERSISTED and PUBLISHED these actions; only now are they removed. */
    @PluginMethod
    public void ackOutbox(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            final Set<String> ids = new HashSet<String>();
            JSONArray arr = call.getData().optJSONArray("ids");
            if (arr != null) {
                for (int i = 0; i < arr.length() && i < 500; i++) {
                    String id = arr.optString(i, "");
                    if (IdRules.isValid(id)) ids.add(id);
                }
            }
            Context app = getContext().getApplicationContext();
            OutboxState next = OutboxStore.update(app, new OutboxStore.Mutation() {
                @Override
                public OutboxState apply(OutboxState current) {
                    return OutboxLogic.ack(current, ids);
                }
            });
            WidgetUpdater.updateAll(app);
            ret.put("remaining", next.entries.size());
        } catch (RuntimeException e) {
            DiagLog.error(getContext().getApplicationContext(), "ackOutbox", e);
            ret.put("error", String.valueOf(e));
        }
        call.resolve(ret);
    }

    /** Backup restore replaces everything, so pending widget actions from before it are discarded. */
    @PluginMethod
    public void clearOutbox(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            Context app = getContext().getApplicationContext();
            OutboxStore.update(app, new OutboxStore.Mutation() {
                @Override
                public OutboxState apply(OutboxState current) {
                    return OutboxLogic.clearForRestore(current, System.currentTimeMillis());
                }
            });
            WidgetUpdater.updateAll(app);
            ret.put("cleared", true);
        } catch (RuntimeException e) {
            DiagLog.error(getContext().getApplicationContext(), "clearOutbox", e);
            ret.put("error", String.valueOf(e));
        }
        call.resolve(ret);
    }

    // ------------------------------------------------------------------ rest timer notification

    /** Schedules one alarm for the rest end time. Resolves {scheduled}. Never throws to the app. */
    @PluginMethod
    public void scheduleRest(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            Context app = getContext().getApplicationContext();
            Double endsAt = call.getDouble("endsAt");
            boolean ok = endsAt != null && RestAlert.schedule(app, endsAt.longValue());
            ret.put("scheduled", ok);
        } catch (RuntimeException e) {
            DiagLog.error(getContext().getApplicationContext(), "scheduleRest", e);
            ret.put("scheduled", false);
            ret.put("error", String.valueOf(e));
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelRest(PluginCall call) {
        try {
            RestAlert.cancel(getContext().getApplicationContext());
        } catch (RuntimeException e) {
            DiagLog.error(getContext().getApplicationContext(), "cancelRest", e);
        }
        JSObject ret = new JSObject();
        ret.put("cancelled", true);
        call.resolve(ret);
    }

    // ------------------------------------------------------------------ protein check-ins

    @PluginMethod
    public void notificationStatus(PluginCall call) {
        JSObject ret = new JSObject();
        Context app = getContext().getApplicationContext();
        ret.put("permitted", ReminderNotifier.allowed(app));
        ret.put("needsPermission", Build.VERSION.SDK_INT >= 33);
        call.resolve(ret);
    }

    /** Asks for the notification permission (Android 13+). Older Android needs no prompt. Resolves {granted}. */
    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        Context app = getContext().getApplicationContext();
        try {
            if (ReminderNotifier.allowed(app) || Build.VERSION.SDK_INT < 33) {
                JSObject ret = new JSObject();
                ret.put("granted", ReminderNotifier.allowed(app));
                call.resolve(ret);
                return;
            }
            requestPermissionForAlias("notifications", call, "notificationPermissionCallback");
        } catch (RuntimeException e) {
            DiagLog.error(app, "requestNotificationPermission", e);
            JSObject ret = new JSObject();
            ret.put("granted", false);
            ret.put("error", String.valueOf(e));
            call.resolve(ret);
        }
    }

    @PermissionCallback
    private void notificationPermissionCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", ReminderNotifier.allowed(getContext().getApplicationContext()));
        call.resolve(ret);
    }

    /** Shows a sample check-in right now so you can see the notification, the channel and the Log button work. */
    @PluginMethod
    public void sendTestReminder(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("posted", ReminderService.sendTest(getContext().getApplicationContext()));
        call.resolve(ret);
    }

    // ------------------------------------------------------------------ steps

    /** Can this phone count steps, and may we? No side effects. */
    @PluginMethod
    public void stepsStatus(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            Context app = getContext().getApplicationContext();
            ret.put("sensor", StepSampler.hasSensor(app));
            ret.put("permitted", StepSampler.permitted(app));
            ret.put("needsPermission", Build.VERSION.SDK_INT >= 29);
        } catch (RuntimeException e) {
            ret.put("error", String.valueOf(e));
        }
        call.resolve(ret);
    }

    /** Asks for the Android "physical activity" permission (Android 10+). Resolves {granted, sensor}. */
    @PluginMethod
    public void requestStepPermission(PluginCall call) {
        try {
            Context app = getContext().getApplicationContext();
            if (!StepSampler.hasSensor(app)) {
                JSObject ret = new JSObject();
                ret.put("granted", false);
                ret.put("sensor", false);
                call.resolve(ret);
                return;
            }
            if (StepSampler.permitted(app)) {
                JSObject ret = new JSObject();
                ret.put("granted", true);
                ret.put("sensor", true);
                call.resolve(ret);
                return;
            }
            requestPermissionForAlias("activity", call, "stepPermissionCallback");
        } catch (RuntimeException e) {
            DiagLog.error(getContext().getApplicationContext(), "requestStepPermission", e);
            JSObject ret = new JSObject();
            ret.put("granted", false);
            ret.put("error", String.valueOf(e));
            call.resolve(ret);
        }
    }

    @PermissionCallback
    private void stepPermissionCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", StepSampler.permitted(getContext().getApplicationContext()));
        ret.put("sensor", true);
        call.resolve(ret);
    }

    /** Takes a step reading right now (the app asked, so the user's switch is already on) and returns today's total plus recent days. */
    @PluginMethod
    public void sampleSteps(final PluginCall call) {
        final Context app = getContext().getApplicationContext();
        try {
            StepService.sample(app, false, 8000L, new StepService.Done() {
                @Override
                public void onDone(boolean ok) {
                    try {
                        WidgetUpdater.updateAll(app);
                    } catch (RuntimeException ignored) {
                        // the reading itself is what matters here
                    }
                    call.resolve(stepsReport(app, ok));
                }
            });
        } catch (RuntimeException e) {
            DiagLog.error(app, "sampleSteps", e);
            call.resolve(stepsReport(app, false));
        }
    }

    /** What is stored, without taking a new reading. */
    @PluginMethod
    public void readSteps(PluginCall call) {
        call.resolve(stepsReport(getContext().getApplicationContext(), true));
    }

    private static JSObject stepsReport(Context app, boolean ok) {
        JSObject ret = new JSObject();
        try {
            StepState s = StepStore.load(app);
            String today = DateKey.of(System.currentTimeMillis(), TimeZone.getDefault());
            ret.put("ok", ok);
            ret.put("sensor", StepSampler.hasSensor(app));
            ret.put("permitted", StepSampler.permitted(app));
            ret.put("date", today);
            ret.put("steps", StepTracker.stepsFor(s, today));
            ret.put("lastAt", s.lastAt); // when native last took a reading (ms), 0 if never
            JSArray history = new JSArray();
            for (int i = 0; i < s.histDays.length; i++) {
                JSObject h = new JSObject();
                h.put("date", s.histDays[i]);
                h.put("steps", s.histSteps[i]);
                history.put(h);
            }
            ret.put("history", history);
        } catch (RuntimeException e) {
            ret.put("ok", false);
            ret.put("error", String.valueOf(e));
        }
        return ret;
    }

    // ------------------------------------------------------------------ diagnostics

    /** What native can see right now. Used by the in-app diagnostics card. */
    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            Context app = getContext().getApplicationContext();
            ret.put("sdk", Build.VERSION.SDK_INT);
            ret.put("proteinWidgets", WidgetUpdater.count(app, ProteinWidgetProvider.class));
            ret.put("dashboardWidgets", WidgetUpdater.count(app, DashboardWidgetProvider.class));
            ret.put("workoutWidgets", WidgetUpdater.count(app, WorkoutWidgetProvider.class));
            ret.put("progressWidgets", WidgetUpdater.count(app, ProgressWidgetProvider.class));
            ret.put("quickLogWidgets", WidgetUpdater.count(app, QuickLogWidgetProvider.class));
            ret.put("today", DateKey.of(System.currentTimeMillis(), TimeZone.getDefault()));
            ret.put("alarmArmed", AlarmScheduler.isArmed(app));
            ret.put("outboxPending", OutboxStore.load(app).entries.size());
            ret.put("notificationsAllowed", ReminderNotifier.allowed(app));
            ret.put("reminderArmed", AlarmScheduler.isReminderArmed(app));
            ReminderState rs = ReminderStore.load(app);
            ret.put("reminderLast", rs.lastReason);
            ret.put("reminderLastCheckAt", rs.lastCheckAt);
            ret.put("reminderSentToday", rs.sentOn(DateKey.of(System.currentTimeMillis(), TimeZone.getDefault())));
            Snapshot sn = SnapshotStore.read(app);
            if (sn != null && sn.reminders != null && sn.reminders.enabled) {
                ret.put("reminderNext", ReminderSchedule.nextCheck(System.currentTimeMillis(), TimeZone.getDefault(), sn.reminders.startHour, sn.reminders.endHour));
            }
            ret.put("stepsSensor", StepSampler.hasSensor(app));
            ret.put("stepsPermitted", StepSampler.permitted(app));
            ret.put("stepTickArmed", AlarmScheduler.isTickArmed(app));
            ret.put("stepsToday", StepTracker.stepsFor(StepStore.load(app), DateKey.of(System.currentTimeMillis(), TimeZone.getDefault())));
            String err = DiagLog.last(app);
            if (err != null) ret.put("lastError", err);
            Snapshot s = SnapshotStore.read(app);
            if (s != null) {
                JSObject o = new JSObject();
                o.put("date", s.date);
                o.put("seq", s.seq);
                o.put("hidden", s.hidden);
                o.put("staples", s.staples.length);
                o.put("hasWorkout", s.workout != null);
                o.put("hasProgress", s.progress != null);
                o.put("stepsEnabled", s.steps != null && s.steps.enabled);
                o.put("remindersEnabled", s.reminders != null && s.reminders.enabled);
                o.put("layout", s.layout);
                if (!s.hidden) {
                    o.put("protein", s.protein);
                    o.put("calories", s.calories);
                }
                ret.put("snapshot", o);
            }
        } catch (RuntimeException e) {
            ret.put("error", String.valueOf(e));
        }
        call.resolve(ret);
    }

    // ------------------------------------------------------------------ parsing

    private static Snapshot parse(JSONObject o) throws JSONException {
        boolean hidden = o.optBoolean("hidden", false);
        // Blocks are parsed even in hidden mode so the validator can REJECT a hidden snapshot that carries data.
        return new Snapshot(
                reqInt(o, "schemaVersion"),
                o.optString("sessionId", ""),
                o.getLong("seq"),
                o.optString("date", ""),
                hidden,
                hidden ? "" : o.optString("dayType", ""),
                hidden ? 0 : reqInt(o, "protein"),
                hidden ? 0 : reqInt(o, "proteinFloor"),
                hidden ? 1 : reqInt(o, "proteinMax"),
                hidden ? 0 : reqInt(o, "calories"),
                hidden ? 0 : reqInt(o, "calMin"),
                hidden ? 1 : reqInt(o, "calMax"),
                parseStrings(o.optJSONArray("applied")),
                parseStaples(o.optJSONArray("staples")),
                parseWorkout(o.optJSONObject("workout")),
                parseProgress(o.optJSONObject("progress")),
                parseLastMeal(o.optJSONObject("lastMeal")),
                parseSteps(o.optJSONObject("steps")),
                o.optString("layout", "auto"),
                parseReminders(o.optJSONObject("reminders")));
    }

    private static RemindersConfig parseReminders(JSONObject r) throws JSONException {
        if (r == null) return null;
        return new RemindersConfig(r.optBoolean("enabled", false), reqInt(r, "startHour"), reqInt(r, "endHour"));
    }

    private static LastMeal parseLastMeal(JSONObject m) throws JSONException {
        if (m == null) return null;
        return new LastMeal(m.optString("name", ""), reqInt(m, "protein"), reqInt(m, "calories"), m.optString("time", ""));
    }

    private static StepsConfig parseSteps(JSONObject s) throws JSONException {
        if (s == null) return null;
        return new StepsConfig(s.optBoolean("enabled", false), reqInt(s, "goal"));
    }

    private static String[] parseStrings(JSONArray arr) throws JSONException {
        if (arr == null) return new String[0];
        if (arr.length() > 100) throw new JSONException("list too long");
        String[] out = new String[arr.length()];
        for (int i = 0; i < out.length; i++) out[i] = arr.getString(i);
        return out;
    }

    private static Staple[] parseStaples(JSONArray arr) throws JSONException {
        if (arr == null) return new Staple[0];
        if (arr.length() > 100) throw new JSONException("list too long");
        Staple[] out = new Staple[arr.length()];
        for (int i = 0; i < out.length; i++) {
            JSONObject s = arr.getJSONObject(i);
            out[i] = new Staple(s.optString("id", ""), s.optString("name", ""),
                    reqInt(s, "protein"), reqInt(s, "calories"), reqInt(s, "carbs"), reqInt(s, "fats"));
        }
        return out;
    }

    private static WorkoutPlan parseWorkout(JSONObject w) throws JSONException {
        if (w == null) return null;
        JSONArray arr = w.optJSONArray("items");
        if (arr != null && arr.length() > 100) throw new JSONException("list too long");
        int n = arr == null ? 0 : arr.length();
        WorkoutPlan.Item[] items = new WorkoutPlan.Item[n];
        for (int i = 0; i < n; i++) {
            JSONObject it = arr.getJSONObject(i);
            items[i] = new WorkoutPlan.Item(it.optString("name", ""), it.optString("last", ""), it.optString("hint", ""));
        }
        return new WorkoutPlan(w.optString("templateId", ""), w.optString("templateName", ""), items);
    }

    private static ProgressInfo parseProgress(JSONObject p) throws JSONException {
        if (p == null) return null;
        return new ProgressInfo(reqInt(p, "trend10"), reqInt(p, "scale10"), p.optString("scaleDate", ""),
                p.optBoolean("hasRate", false), reqInt(p, "rate100"), reqInt(p, "goal10"),
                parseInts(p.optJSONArray("px")), parseInts(p.optJSONArray("py")));
    }

    private static int[] parseInts(JSONArray arr) throws JSONException {
        if (arr == null) return new int[0];
        if (arr.length() > 100) throw new JSONException("list too long");
        int[] out = new int[arr.length()];
        for (int i = 0; i < out.length; i++) out[i] = arr.getInt(i);
        return out;
    }

    /** A missing or non-numeric field is an error, never a silent zero. */
    private static int reqInt(JSONObject o, String key) throws JSONException {
        if (!o.has(key) || o.isNull(key) || !(o.get(key) instanceof Number)) throw new JSONException("missing " + key);
        return ((Number) o.get(key)).intValue();
    }
}

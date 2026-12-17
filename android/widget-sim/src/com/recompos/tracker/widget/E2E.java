package com.recompos.tracker.widget;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.hardware.SensorManager;
import android.app.Notification;
import android.app.NotificationManager;
import androidx.core.app.NotificationManagerCompat;
import android.os.Handler;
import android.widget.RemoteViews;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import com.recompos.tracker.R;
import com.recompos.tracker.LayoutIds;
import com.recompos.tracker.widget.core.DateKey;
import com.recompos.tracker.widget.core.StepState;
import org.json.JSONArray;
import org.json.JSONObject;

import java.util.*;

/** Runs the REAL glue (plugin, stores, receiver, renderer) against functional fakes of Android. */
public class E2E {
    static class FakeCtx extends Context {
        final Map<String, Map<String, Object>> files = new HashMap<>();
        final android.app.AlarmManager alarm = new android.app.AlarmManager();
        public SharedPreferences getSharedPreferences(String n, int m) {
            final Map<String, Object> d = files.computeIfAbsent(n, k -> new HashMap<>());
            return new SharedPreferences() {
                public boolean contains(String k) { return d.containsKey(k); }
                public int getInt(String k, int def) { Object v = d.get(k); return v == null ? def : (Integer) v; }
                public String getString(String k, String def) { Object v = d.get(k); return v == null ? def : (String) v; }
                public long getLong(String k, long def) { Object v = d.get(k); return v == null ? def : (Long) v; }
                public boolean getBoolean(String k, boolean def) { Object v = d.get(k); return v == null ? def : (Boolean) v; }
                public Editor edit() {
                    return new Editor() {
                        boolean clear; final Map<String, Object> pend = new LinkedHashMap<>();
                        public Editor clear() { clear = true; return this; }
                        public Editor putInt(String k, int v) { pend.put(k, v); return this; }
                        public Editor putString(String k, String v) { pend.put(k, v); return this; }
                        public Editor putLong(String k, long v) { pend.put(k, v); return this; }
                        public Editor putBoolean(String k, boolean v) { pend.put(k, v); return this; }
                        public boolean commit() { if (clear) d.clear(); d.putAll(pend); return true; }
                        public void apply() { commit(); }
                    };
                }
            };
        }
        final SensorManager sensors = new SensorManager();
        final NotificationManager notifications = new NotificationManager();
        public Object getSystemService(String n) { return Context.SENSOR_SERVICE.equals(n) ? sensors : Context.NOTIFICATION_SERVICE.equals(n) ? notifications : alarm; }
    }

    static int fails = 0, passes = 0;
    static void check(String name, boolean ok) { if (!ok) { fails++; System.out.println("  FAIL: " + name); } else { passes++; } }
    static void eq(String name, Object exp, Object act) { boolean ok = exp == null ? act == null : exp.equals(act); if (!ok) { fails++; System.out.println("  FAIL: " + name + "  expected=<" + exp + "> actual=<" + act + ">"); } else passes++; }

    static FakeCtx ctx;
    static AppWidgetManager mgr;
    static WidgetBridgePlugin plugin;
    static int seq = 0;
    static final String SESSION = "3f0c8a52-77a1-4e5b-9c1e-0a6f2c9d1b11";
    static String today;
    static String extra = ""; // extra top-level JSON fields (e.g. steps config, layout preference, last meal)
    static String layoutName(RemoteViews v) { return LayoutIds.NAMES.get(v.layout); }

    static String snapshotJson(int protein, int calories, String applied, boolean hidden, boolean staples) {
        seq++;
        StringBuilder b = new StringBuilder("{\"schemaVersion\":1,\"date\":\"" + today + "\",\"hidden\":" + hidden + ",\"sessionId\":\"" + SESSION + "\",\"seq\":" + seq);
        if (!hidden) {
            b.append(",\"dayType\":\"Single Session\",\"protein\":" + protein + ",\"proteinFloor\":130,\"proteinMax\":150,\"calories\":" + calories + ",\"calMin\":1700,\"calMax\":1900");
            b.append(",\"applied\":[" + applied + "]");
            b.append(",\"staples\":[" + (staples ? "{\"id\":\"food-1\",\"name\":\"Greek yogurt\",\"protein\":14,\"calories\":90,\"carbs\":6,\"fats\":0},{\"id\":\"food-2\",\"name\":\"ON Whey (1 Scoop)\",\"protein\":24,\"calories\":120,\"carbs\":3,\"fats\":1}" : "") + "]");
            b.append(",\"progress\":{\"trend10\":1614,\"scale10\":1618,\"scaleDate\":\"" + today + "\",\"hasRate\":true,\"rate100\":-42,\"goal10\":1610,\"px\":[-6,-3,0],\"py\":[1625,1620,1614]}");
        }
        b.append(",\"workout\":{\"templateId\":\"tpl-push-a\",\"templateName\":\"Push A\",\"items\":[{\"name\":\"Bench Press\",\"last\":\"140x8 \\u00b7 140x8\",\"hint\":\"\\u2191 145 x 6-10\"},{\"name\":\"Pec Fly Machine\",\"last\":\"first time\",\"hint\":\"3x10-15\"}]}");
        b.append(extra).append("}");
        return b.toString();
    }

    static JSObject publish(String json) throws Exception {
        PluginCall c = new PluginCall(new JSObject(json));
        plugin.publishSnapshot(c);
        return c.resolved;
    }
    static JSObject call(String method, String json) throws Exception {
        PluginCall c = new PluginCall(new JSObject(json));
        switch (method) {
            case "readOutbox": plugin.readOutbox(c); break;
            case "ackOutbox": plugin.ackOutbox(c); break;
            case "clearOutbox": plugin.clearOutbox(c); break;
            case "getStatus": plugin.getStatus(c); break;
            case "consume": plugin.consumeLaunchTarget(c); break;
            case "sampleSteps": plugin.sampleSteps(c); break;
            case "readSteps": plugin.readSteps(c); break;
            case "requestStepPermission": plugin.requestStepPermission(c); break;
            case "stepsStatus": plugin.stepsStatus(c); break;
            case "sendTestReminder": plugin.sendTestReminder(c); break;
            case "scheduleRest": plugin.scheduleRest(c); break;
            case "cancelRest": plugin.cancelRest(c); break;
            case "notificationStatus": plugin.notificationStatus(c); break;
            case "requestNotificationPermission": plugin.requestNotificationPermission(c); break;
            default: throw new IllegalArgumentException(method);
        }
        return c.resolved;
    }
    static RemoteViews view(int id) { return mgr.shown.get(id); }
    static int outboxSize() { return OutboxStore.load(ctx).entries.size(); }
    static void tap(int widgetId, int viewId) {
        android.app.PendingIntent pi = view(widgetId).clicks.get(viewId);
        check("view " + viewId + " is tappable", pi != null);
        if (pi == null) return;
        new WidgetActionReceiver().onReceive(ctx, pi.intent);
    }
    static JSONArray actions() throws Exception { return call("readOutbox", "{}").optJSONArray("actions"); }
    static String idOf(int index) throws Exception { return actions().getJSONObject(index).optString("id", ""); }

    public static void main(String[] a) throws Exception {
        ctx = new FakeCtx();
        today = DateKey.of(System.currentTimeMillis(), TimeZone.getDefault());
        mgr = AppWidgetManager.getInstance(ctx);
        mgr.registry.put(ProteinWidgetProvider.class, new int[] {11});
        mgr.registry.put(DashboardWidgetProvider.class, new int[] {22});
        mgr.registry.put(WorkoutWidgetProvider.class, new int[] {33});
        mgr.registry.put(ProgressWidgetProvider.class, new int[] {44});
        mgr.registry.put(QuickLogWidgetProvider.class, new int[] {55});
        plugin = new WidgetBridgePlugin();
        plugin.ctx = ctx;
        plugin.load();

        System.out.println("A. all five widgets added before the app ever publishes");
        new ProteinWidgetProvider().onUpdate(ctx, mgr, new int[] {11});
        new DashboardWidgetProvider().onUpdate(ctx, mgr, new int[] {22});
        new WorkoutWidgetProvider().onUpdate(ctx, mgr, new int[] {33});
        new ProgressWidgetProvider().onUpdate(ctx, mgr, new int[] {44});
        new QuickLogWidgetProvider().onUpdate(ctx, mgr, new int[] {55});
        for (int id : new int[] {11, 22, 33, 44, 55}) {
            eq("widget " + id + " says open the app", "Open RecompOS to set up this widget", view(id).text.get(R.id.rc_empty));
            check("widget " + id + " is tappable (opens the app)", view(id).clicks.containsKey(R.id.rc_root));
        }
        check("midnight alarm armed (5 widgets)", ctx.alarm.at("REFRESH") > 0);

        System.out.println("B. first publish from the app (the exact payload shape the JS sends)");
        JSObject r = publish(snapshotJson(87, 1200, "", false, true));
        eq("accepted", "true", String.valueOf(r.optBoolean("accepted", false)));
        eq("5 widgets reported", "5", r.optString("widgets", ""));
        eq("protein widget", "87", view(11).text.get(R.id.rc_protein_value));
        eq("dashboard calories", "1,200", view(22).text.get(R.id.rc_cal_value));
        eq("workout title", "Next: Push A", view(33).text.get(R.id.rc_title));
        eq("workout row 0 name", "Bench Press", view(33).text.get(R.id.rc_wk0_name));
        eq("workout row 0 last", "140x8 \u00b7 140x8", view(33).text.get(R.id.rc_wk0_last));
        eq("workout row 0 suggestion", "\u2191 145 x 6-10", view(33).text.get(R.id.rc_wk0_hint));
        eq("workout row 1 first time", "first time", view(33).text.get(R.id.rc_wk1_last));
        eq("workout row 2 hidden (only 2 exercises)", Integer.valueOf(8), view(33).vis.get(R.id.rc_wk2));
        eq("workout tap opens the template", "tpl-push-a", view(33).clicks.get(R.id.rc_root).intent.getStringExtra(WidgetIntents.EXTRA_TEMPLATE_ID));
        eq("workout tap opens Workout", "workout", view(33).clicks.get(R.id.rc_root).intent.getStringExtra(WidgetIntents.EXTRA_TARGET));
        eq("progress trend", "161.4", view(44).text.get(R.id.rc_pg_value));
        eq("progress rate", "-0.42 lb/week", view(44).text.get(R.id.rc_pg_rate));
        check("progress sparkline bitmap was drawn", view(44).images.get(R.id.rc_chart) != null && android.graphics.Canvas.paths > 0);
        check("progress bitmap stays small (<1 MB)", view(44).images.get(R.id.rc_chart).bytes() < 1_000_000);
        eq("quick log button 0 name", "Greek yogurt", view(55).text.get(R.id.rc_btn0_name));
        eq("quick log button 1 macros", "24g \u00b7 120 kcal", view(55).text.get(R.id.rc_btn1_macro));
        eq("quick log buttons 2,3 hidden", Integer.valueOf(4), view(55).vis.get(R.id.rc_btn2));
        eq("quick log summary", "87g P \u00b7 1,200 kcal", view(55).text.get(R.id.rc_ql_summary));
        check("quick log has no undo yet", Integer.valueOf(8).equals(view(55).vis.get(R.id.rc_ql_undo)));

        System.out.println("C. tap a staple with the app CLOSED (no publish, no plugin call)");
        plugin.events.clear();
        tap(55, R.id.rc_btn0);
        eq("one pending action", 1, outboxSize());
        eq("every widget reflects it: protein", "101", view(11).text.get(R.id.rc_protein_value));
        eq("dashboard protein", "101", view(22).text.get(R.id.rc_protein_value));
        eq("dashboard calories", "1,290", view(22).text.get(R.id.rc_cal_value));
        eq("quick log summary", "101g P \u00b7 1,290 kcal", view(55).text.get(R.id.rc_ql_summary));
        eq("quick log says what it logged", "\u2713 Logged Greek yogurt \u00b7 14g \u00b7 90 kcal", view(55).text.get(R.id.rc_ql_status));
        eq("undo is offered", Integer.valueOf(0), view(55).vis.get(R.id.rc_ql_undo));
        check("the running app was told (outboxChanged)", plugin.events.contains("outboxChanged"));
        JSONArray acts = actions();
        eq("outbox action type", "meal", acts.getJSONObject(0).optString("type", ""));
        eq("outbox captured the values shown on the button", "90", acts.getJSONObject(0).optString("calories", ""));
        eq("outbox stamped with today", today, acts.getJSONObject(0).optString("date", ""));
        String firstId = idOf(0);
        check("action id is a UUID", firstId.length() == 36);

        System.out.println("D. duplicate protection");
        tap(55, R.id.rc_btn0); // same button, milliseconds later
        eq("double tap did not add a second entry", 1, outboxSize());
        tap(55, R.id.rc_btn1); // different food
        eq("a different food is logged", 2, outboxSize());
        eq("protein now 125", "125", view(11).text.get(R.id.rc_protein_value));
        Thread.sleep(1700);
        tap(55, R.id.rc_btn1); // same food after the debounce window = a real second serving
        eq("same food after the window is a real second serving", 3, outboxSize());
        eq("ids are all distinct", 3, new HashSet<>(Arrays.asList(idOf(0), idOf(1), idOf(2))).size());

        System.out.println("E. the app drains: apply -> publish (with applied ids) -> acknowledge");
        String id0 = idOf(0), id1 = idOf(1), id2 = idOf(2);
        // the app applied all three: its totals now include them and it lists them as applied
        publish(snapshotJson(87 + 14 + 24 + 24, 1200 + 90 + 120 + 120, "\"" + id0 + "\",\"" + id1 + "\",\"" + id2 + "\"", false, true));
        eq("no double counting while applied-but-not-yet-acked: protein", "149", view(11).text.get(R.id.rc_protein_value));
        eq("no double counting: calories", "1,530", view(22).text.get(R.id.rc_cal_value));
        eq("ack removes exactly the confirmed ids", "1", call("ackOutbox", "{\"ids\":[\"" + id0 + "\",\"" + id1 + "\"]}").optString("remaining", ""));
        eq("still no double counting with one left (applied)", "149", view(11).text.get(R.id.rc_protein_value));
        call("ackOutbox", "{\"ids\":[\"" + id2 + "\",\"not-a-real-id\",\"bad id!\"]}");
        eq("outbox empty after ack", 0, outboxSize());
        eq("totals unchanged after the ack (snapshot already has them)", "149", view(11).text.get(R.id.rc_protein_value));
        eq("ack of nothing is harmless", "0", call("ackOutbox", "{\"ids\":[]}").optString("remaining", ""));

        System.out.println("F. undo while the meal is still pending");
        Thread.sleep(1700);
        tap(55, R.id.rc_btn0);
        eq("logged", 1, outboxSize());
        String pendingId = idOf(0);
        tap(55, R.id.rc_ql_undo);
        eq("undo removed the pending meal (it will never be applied)", 0, outboxSize());
        eq("widgets back to the snapshot totals", "149", view(11).text.get(R.id.rc_protein_value));
        check("undo button hidden afterwards", Integer.valueOf(8).equals(view(55).vis.get(R.id.rc_ql_undo)));
        android.app.PendingIntent staleUndo = null;

        System.out.println("G. undo AFTER the app already applied and acknowledged the meal");
        Thread.sleep(1700);
        tap(55, R.id.rc_btn1);
        String appliedId = idOf(0);
        publish(snapshotJson(149 + 24, 1530 + 120, "\"" + appliedId + "\"", false, true)); // app applied it
        call("ackOutbox", "{\"ids\":[\"" + appliedId + "\"]}");
        eq("acknowledged", 0, outboxSize());
        eq("widget shows the applied total", "173", view(11).text.get(R.id.rc_protein_value));
        check("undo still offered for the last widget meal", Integer.valueOf(0).equals(view(55).vis.get(R.id.rc_ql_undo)));
        Intent undoIntent = view(55).clicks.get(R.id.rc_ql_undo).intent;
        eq("undo button is tied to that exact action", appliedId, undoIntent.getStringExtra(WidgetIntents.EXTRA_FOR_ACTION));
        tap(55, R.id.rc_ql_undo);
        eq("an exact undo entry was queued", 1, outboxSize());
        JSONObject u = actions().getJSONObject(0);
        eq("undo entry type", "undo", u.optString("type", ""));
        eq("undo references the exact meal action", appliedId, u.optString("undoOf", ""));
        eq("widgets subtract the meal immediately", "149", view(11).text.get(R.id.rc_protein_value));
        check("the undo button disappears once used", Integer.valueOf(8).equals(view(55).vis.get(R.id.rc_ql_undo)));
        new WidgetActionReceiver().onReceive(ctx, undoIntent); // a stale launcher view pressing it again
        eq("pressing undo again does not queue another", 1, outboxSize());
        String undoId = idOf(0);
        publish(snapshotJson(149, 1530, "\"" + undoId + "\"", false, true)); // app applied the undo
        eq("applied undo is not subtracted twice", "149", view(11).text.get(R.id.rc_protein_value));
        call("ackOutbox", "{\"ids\":[\"" + undoId + "\"]}");

        System.out.println("H. a stale Undo button can never revert a newer meal");
        Thread.sleep(1700);
        tap(55, R.id.rc_btn0);
        String oldId = idOf(0);
        Intent oldUndo = new Intent(ctx, WidgetActionReceiver.class).setAction(WidgetIntents.ACTION_UNDO).putExtra(WidgetIntents.EXTRA_FOR_ACTION, oldId);
        Thread.sleep(1700);
        tap(55, R.id.rc_btn1);
        eq("two pending", 2, outboxSize());
        new WidgetActionReceiver().onReceive(ctx, oldUndo);
        eq("stale undo changed nothing", 2, outboxSize());

        System.out.println("I. backup restore clears the outbox");
        call("clearOutbox", "{}");
        eq("outbox cleared", 0, outboxSize());
        check("undo no longer offered", Integer.valueOf(8).equals(view(55).vis.get(R.id.rc_ql_undo)));
        Thread.sleep(1700);
        tap(55, R.id.rc_btn0);
        eq("a tap AFTER the restore is kept", 1, outboxSize());

        System.out.println("J. privacy: hidden snapshot");
        JSObject hid = publish(snapshotJson(0, 0, "", true, false));
        eq("hidden accepted", "true", String.valueOf(hid.optBoolean("accepted", false)));
        eq("quick log hidden", "Quick log hidden. Tap to open", view(55).text.get(R.id.rc_empty));
        eq("progress hidden", "Weight hidden. Tap to open", view(44).text.get(R.id.rc_empty));
        eq("dashboard hidden", "Nutrition hidden. Tap to open", view(22).text.get(R.id.rc_empty));
        eq("workout still shown (not sensitive)", "Next: Push A", view(33).text.get(R.id.rc_title));
        check("no quick-log buttons are tappable while hidden", !view(55).clicks.containsKey(R.id.rc_btn0));
        // a hidden snapshot that carries staples must be REJECTED, not silently displayed
        seq++;
        String leaky = "{\"schemaVersion\":1,\"date\":\"" + today + "\",\"hidden\":true,\"sessionId\":\"" + SESSION + "\",\"seq\":" + seq + ",\"staples\":[{\"id\":\"f\",\"name\":\"Secret\",\"protein\":1,\"calories\":1,\"carbs\":0,\"fats\":0}]}";
        JSObject rej = publish(leaky);
        eq("hidden + data is rejected", "hidden-with-data", rej.optString("reason", ""));

        System.out.println("K. validation of hostile or damaged input");
        seq++;
        eq("malformed staple rejected", "false", String.valueOf(publish("{\"schemaVersion\":1,\"date\":\"" + today + "\",\"hidden\":false,\"dayType\":\"x\",\"protein\":1,\"proteinFloor\":1,\"proteinMax\":1,\"calories\":1,\"calMin\":1,\"calMax\":1,\"sessionId\":\"" + SESSION + "\",\"seq\":" + seq + ",\"staples\":[{\"id\":\"a|b\",\"name\":\"x\",\"protein\":1,\"calories\":1,\"carbs\":0,\"fats\":0}]}").optBoolean("accepted", true)));
        seq++;
        eq("missing staple field rejected as malformed", "malformed", publish("{\"schemaVersion\":1,\"date\":\"" + today + "\",\"hidden\":false,\"dayType\":\"x\",\"protein\":1,\"proteinFloor\":1,\"proteinMax\":1,\"calories\":1,\"calMin\":1,\"calMax\":1,\"sessionId\":\"" + SESSION + "\",\"seq\":" + seq + ",\"staples\":[{\"id\":\"a\",\"name\":\"x\",\"protein\":1}]}").optString("reason", ""));
        // a forged tap with absurd values never reaches the outbox
        int before = outboxSize();
        Intent forged = new Intent(ctx, WidgetActionReceiver.class).setAction(WidgetIntents.ACTION_LOG)
                .putExtra(WidgetIntents.EXTRA_STAPLE_ID, "x").putExtra(WidgetIntents.EXTRA_STAPLE_NAME, "Hack").putExtra(WidgetIntents.EXTRA_PROTEIN, 99999999).putExtra(WidgetIntents.EXTRA_CALORIES, 5);
        new WidgetActionReceiver().onReceive(ctx, forged);
        eq("forged tap with absurd values is refused", before, outboxSize());
        new WidgetActionReceiver().onReceive(ctx, new Intent().setAction("some.other.action"));
        eq("unknown action ignored", before, outboxSize());

        System.out.println("L. deep links");
        Intent open = view(33).clicks.get(R.id.rc_root).intent;
        plugin.events.clear();
        plugin.handleOnNewIntent(open);
        check("warm start fires the launch event", plugin.events.contains("launchTarget"));
        JSObject got = call("consume", "{}");
        eq("target", "workout", got.optString("target", ""));
        eq("template id", "tpl-push-a", got.optString("templateId", ""));
        eq("consumed once", "", call("consume", "{}").optString("target", ""));
        Intent evil = new Intent().putExtra(WidgetIntents.EXTRA_TARGET, "export");
        plugin.events.clear();
        plugin.handleOnNewIntent(evil);
        check("unknown screen ignored", !plugin.events.contains("launchTarget"));
        Intent badTpl = new Intent().putExtra(WidgetIntents.EXTRA_TARGET, "workout").putExtra(WidgetIntents.EXTRA_TEMPLATE_ID, "../etc/passwd");
        plugin.handleOnNewIntent(badTpl);
        JSObject got2 = call("consume", "{}");
        eq("bad template id dropped but screen kept", "workout", got2.optString("target", ""));
        eq("bad template id not passed on", "", got2.optString("templateId", ""));

        System.out.println("M. status for the diagnostics card");
        // restore a normal snapshot first
        publish(snapshotJson(50, 500, "", false, true));
        JSObject st = call("getStatus", "{}");
        eq("counts: quick log widgets", "1", st.optString("quickLogWidgets", ""));
        eq("counts: workout widgets", "1", st.optString("workoutWidgets", ""));
        eq("counts: progress widgets", "1", st.optString("progressWidgets", ""));
        check("status sees the outbox", st.optString("outboxPending", "").length() > 0);
        check("status sees the alarm", "true".equals(st.optString("alarmArmed", "")));


        System.out.println("O. the combined 2x2 'today' widget adapts to the size the launcher gives it");
        call("clearOutbox", "{}"); // start these scenarios from an empty outbox (earlier sections leave a pending tap)
        extra = "";
        mgr.setSize(11, 183, 183);
        publish(snapshotJson(87, 1200, "", false, true));
        eq("tall widget gets the roomy layout", "widget_today", layoutName(view(11)));
        eq("roomy: protein", "87", view(11).text.get(R.id.rc_protein_value));
        eq("roomy: protein target", "/ 150g", view(11).text.get(R.id.rc_protein_target));
        eq("roomy: protein badge", "43g left", view(11).text.get(R.id.rc_protein_badge));
        eq("roomy: calories", "1,200", view(11).text.get(R.id.rc_cal_value));
        eq("roomy: calories target", "/ 1,900", view(11).text.get(R.id.rc_cal_target));
        eq("roomy: calories badge", "700 left", view(11).text.get(R.id.rc_cal_badge));
        eq("roomy: protein bar", Integer.valueOf(58), view(11).progress.get(R.id.rc_protein_bar));
        eq("roomy: calorie bar", Integer.valueOf(63), view(11).progress.get(R.id.rc_cal_bar_sky));
        eq("roomy: tap still opens Nutrition", "nutrition", view(11).clicks.get(R.id.rc_root).intent.getStringExtra(WidgetIntents.EXTRA_TARGET));
        mgr.setSize(11, 110, 110);
        new ProteinWidgetProvider().onAppWidgetOptionsChanged(ctx, mgr, 11, new android.os.Bundle());
        eq("small widget gets the compact layout", "widget_today_compact", layoutName(view(11)));
        eq("compact: same numbers (protein)", "87", view(11).text.get(R.id.rc_protein_value));
        eq("compact: same numbers (calories)", "1,200", view(11).text.get(R.id.rc_cal_value));
        android.content.res.Resources.INSTANCE.configuration.orientation = android.content.res.Configuration.ORIENTATION_LANDSCAPE;
        mgr.setSize(11, 110, 183); // landscape: height is the MIN
        new ProteinWidgetProvider().onAppWidgetOptionsChanged(ctx, mgr, 11, new android.os.Bundle());
        eq("landscape uses the min height (compact)", "widget_today_compact", layoutName(view(11)));
        android.content.res.Resources.INSTANCE.configuration.orientation = android.content.res.Configuration.ORIENTATION_PORTRAIT;
        new ProteinWidgetProvider().onAppWidgetOptionsChanged(ctx, mgr, 11, new android.os.Bundle());
        eq("portrait uses the max height (roomy)", "widget_today", layoutName(view(11)));
        extra = ",\"layout\":\"compact\"";
        publish(snapshotJson(87, 1200, "", false, true));
        eq("forced compact beats a tall widget", "widget_today_compact", layoutName(view(11)));
        mgr.setSize(11, 90, 90);
        extra = ",\"layout\":\"roomy\"";
        publish(snapshotJson(87, 1200, "", false, true));
        eq("forced roomy beats a tiny widget", "widget_today", layoutName(view(11)));
        mgr.setSize(11, 183, 183);
        extra = "";
        publish(snapshotJson(87, 1200, "", false, true));
        mgr.options.remove(11);
        new ProteinWidgetProvider().onAppWidgetOptionsChanged(ctx, mgr, 11, new android.os.Bundle());
        eq("a launcher that reports no size gets the safe compact layout", "widget_today_compact", layoutName(view(11)));
        mgr.setSize(11, 183, 183);
        new ProteinWidgetProvider().onAppWidgetOptionsChanged(ctx, mgr, 11, new android.os.Bundle());
        // calories over target: amber bar and badge
        publish(snapshotJson(87, 2500, "", false, true));
        eq("over target: amber bar shown", Integer.valueOf(0), view(11).vis.get(R.id.rc_cal_bar_amber));
        eq("over target: sky bar hidden", Integer.valueOf(8), view(11).vis.get(R.id.rc_cal_bar_sky));
        publish(snapshotJson(87, 1200, "", false, true));

        System.out.println("P. the roomy 4x2 dashboard: protein, calories, steps, trend weight, last meal");
        mgr.setSize(22, 183, 183);
        extra = ",\"steps\":{\"enabled\":false,\"goal\":8000},\"lastMeal\":{\"name\":\"Greek yogurt\",\"protein\":14,\"calories\":90,\"time\":\"2:41 PM\"}";
        publish(snapshotJson(87, 1200, "", false, true));
        eq("tall dashboard gets the roomy layout", "widget_dashboard_roomy", layoutName(view(22)));
        eq("dashboard: protein still shown", "87", view(22).text.get(R.id.rc_protein_value));
        eq("dashboard: calories still shown", "1,200", view(22).text.get(R.id.rc_cal_value));
        eq("dashboard: steps off wording", "Off \u00b7 turn on in the app", view(22).text.get(R.id.rc_steps_note));
        eq("dashboard: trend weight", "161.4", view(22).text.get(R.id.rc_wt_value));
        eq("dashboard: weight rate", "-0.42 lb/wk", view(22).text.get(R.id.rc_wt_note));
        eq("dashboard: last meal", "Greek yogurt \u00b7 14g \u00b7 90 kcal \u00b7 2:41 PM", view(22).text.get(R.id.rc_lastmeal));
        mgr.setSize(22, 110, 110);
        new DashboardWidgetProvider().onAppWidgetOptionsChanged(ctx, mgr, 22, new android.os.Bundle());
        eq("small dashboard keeps the compact layout", "widget_dashboard", layoutName(view(22)));
        check("compact dashboard has no extra rows to clip", view(22).text.get(R.id.rc_steps_value) == null && view(22).text.get(R.id.rc_lastmeal) == null);
        eq("compact dashboard still shows protein", "87", view(22).text.get(R.id.rc_protein_value));
        mgr.setSize(22, 183, 183);
        new DashboardWidgetProvider().onAppWidgetOptionsChanged(ctx, mgr, 22, new android.os.Bundle());
        eq("back to roomy", "widget_dashboard_roomy", layoutName(view(22)));

        System.out.println("Q. step counter: permission, sensor readings, ticks, timeouts, disabling");
        SensorManager.present = true;
        SensorManager.cumulative = 10_000;
        androidx.core.content.ContextCompat.granted = true;
        extra = ",\"steps\":{\"enabled\":true,\"goal\":8000}";
        publish(snapshotJson(87, 1200, "", false, true));
        check("step tick armed while tracking is on and a dashboard exists", ctx.alarm.at("STEP_TICK") > 0);
        eq("tick is non-waking", Integer.valueOf(android.app.AlarmManager.RTC), Integer.valueOf(ctx.alarm.typeOf("STEP_TICK")));
        eq("midnight alarm now wakes (one wake-up a day, for an accurate baseline)", Integer.valueOf(android.app.AlarmManager.RTC_WAKEUP), Integer.valueOf(ctx.alarm.typeOf("REFRESH")));
        eq("before any reading: waiting", "counting from the first reading", view(22).text.get(R.id.rc_steps_note));

        JSObject r1 = call("sampleSteps", "{}");
        eq("first reading ok", "true", String.valueOf(r1.optBoolean("ok", false)));
        eq("first reading starts counting at zero", "0", r1.optString("steps", ""));
        SensorManager.cumulative = 10_450;
        JSObject r2 = call("sampleSteps", "{}");
        eq("next reading adds the difference", "450", r2.optString("steps", ""));
        eq("dashboard shows steps", "450", view(22).text.get(R.id.rc_steps_value));
        eq("dashboard shows the goal", "/ 8,000", view(22).text.get(R.id.rc_steps_target));
        eq("dashboard steps note", "7,550 to go", view(22).text.get(R.id.rc_steps_note));
        eq("dashboard steps bar", Integer.valueOf(6), view(22).progress.get(R.id.rc_steps_bar));
        eq("the sensor listener is always released", SensorManager.registers, SensorManager.unregisters);

        SensorManager.cumulative = 11_000;
        BroadcastReceiverHelper.reset();
        long tickBefore = ctx.alarm.at("STEP_TICK");
        new WidgetRefreshReceiver().onReceive(ctx, new Intent(ctx, WidgetRefreshReceiver.class).setAction(WidgetIntents.ACTION_STEP_TICK));
        eq("tick takes a reading and the dashboard follows", "1,000", view(22).text.get(R.id.rc_steps_value));
        eq("tick finishes the async receiver exactly once", 1, BroadcastReceiverHelper.finished());
        check("tick re-arms itself for the next interval", ctx.alarm.at("STEP_TICK") >= tickBefore);
        eq("listener released after the tick", SensorManager.registers, SensorManager.unregisters);

        // a sensor that never answers must not hang the receiver
        SensorManager.silent = true;
        BroadcastReceiverHelper.reset();
        new WidgetRefreshReceiver().onReceive(ctx, new Intent(ctx, WidgetRefreshReceiver.class).setAction(WidgetIntents.ACTION_STEP_TICK));
        eq("receiver still waiting for the sensor", 0, BroadcastReceiverHelper.finished());
        Handler.fireDelayed(); // the 2.5 s timeout
        eq("timeout finishes the receiver", 1, BroadcastReceiverHelper.finished());
        eq("steps unchanged after a failed reading", "1,000", view(22).text.get(R.id.rc_steps_value));
        eq("listener released after a timeout", SensorManager.registers, SensorManager.unregisters);
        SensorManager.silent = false;
        SensorManager.rejectRegister = true;
        BroadcastReceiverHelper.reset();
        new WidgetRefreshReceiver().onReceive(ctx, new Intent(ctx, WidgetRefreshReceiver.class).setAction(WidgetIntents.ACTION_REFRESH));
        eq("a sensor that refuses registration cannot hang or crash anything", 1, BroadcastReceiverHelper.finished());
        SensorManager.rejectRegister = false;

        // the midnight alarm also takes a reading
        SensorManager.cumulative = 11_300;
        BroadcastReceiverHelper.reset();
        new WidgetRefreshReceiver().onReceive(ctx, new Intent(ctx, WidgetRefreshReceiver.class).setAction(WidgetIntents.ACTION_REFRESH));
        eq("midnight refresh also reads the counter", "1,300", view(22).text.get(R.id.rc_steps_value));

        // goal reached wording
        SensorManager.cumulative = 10_000 + 8_500;
        call("sampleSteps", "{}");
        eq("goal reached", "goal reached", view(22).text.get(R.id.rc_steps_note));
        eq("bar clamps", Integer.valueOf(100), view(22).progress.get(R.id.rc_steps_bar));

        // THE FIELD BUG: the widget's background readings built up a total, then the app's own read does not get an answer.
        // The app must still be handed the saved total (it used to throw it away).
        SensorManager.cumulative = 18_500 + 2_000; // the counter last read 18,500; two thousand more steps since
        call("sampleSteps", "{}"); // a successful reading builds a total in native
        eq("setup: native holds a total", "10,500", view(22).text.get(R.id.rc_steps_value));
        SensorManager.silent = true;
        Handler.delays.clear();
        PluginCall slow = new PluginCall(new JSObject("{}"));
        plugin.sampleSteps(slow);
        check("the app-initiated read waits longer than a background read", Handler.delays.contains(8000L));
        eq("still waiting for the sensor", null, slow.resolved);
        Handler.fireDelayed();
        eq("after the timeout the plugin answers", "false", String.valueOf(slow.resolved.optBoolean("ok", true)));
        eq("but the saved total is still in the answer", "10500", slow.resolved.optString("steps", ""));
        check("and says when native last read the sensor", Long.parseLong(slow.resolved.optString("lastAt", "0")) > 0);
        SensorManager.silent = false;
        Handler.delays.clear();
        BroadcastReceiverHelper.reset();
        SensorManager.silent = true;
        new WidgetRefreshReceiver().onReceive(ctx, new Intent(ctx, WidgetRefreshReceiver.class).setAction(WidgetIntents.ACTION_STEP_TICK));
        check("a background read gives up sooner", Handler.delays.contains(5000L) && !Handler.delays.contains(8000L));
        Handler.fireDelayed();
        SensorManager.silent = false;

        // permission flow through the plugin
        androidx.core.content.ContextCompat.granted = false;
        com.getcapacitor.Plugin.userGrants = true;
        com.getcapacitor.Plugin.requestedAliases.clear();
        JSObject g = call("requestStepPermission", "{}");
        eq("permission dialog asked for the 'activity' permission", "[activity]", com.getcapacitor.Plugin.requestedAliases.toString());
        eq("granting resolves granted", "true", String.valueOf(g.optBoolean("granted", false)));
        androidx.core.content.ContextCompat.granted = false;
        com.getcapacitor.Plugin.userGrants = false;
        JSObject d = call("requestStepPermission", "{}");
        eq("denying resolves not granted", "false", String.valueOf(d.optBoolean("granted", true)));
        eq("denied: sensor is still reported", "true", String.valueOf(d.optBoolean("sensor", false)));
        androidx.core.content.ContextCompat.granted = true;
        int dialogs = com.getcapacitor.Plugin.requestedAliases.size();
        call("requestStepPermission", "{}");
        eq("already granted: no dialog", dialogs, com.getcapacitor.Plugin.requestedAliases.size());

        // permission revoked later: widget explains, nothing tries to read
        androidx.core.content.ContextCompat.granted = false;
        publish(snapshotJson(87, 1200, "", false, true));
        eq("revoked permission is explained on the widget", "Allow activity access in the app", view(22).text.get(R.id.rc_steps_note));
        int regs = SensorManager.registers;
        BroadcastReceiverHelper.reset();
        new WidgetRefreshReceiver().onReceive(ctx, new Intent(ctx, WidgetRefreshReceiver.class).setAction(WidgetIntents.ACTION_STEP_TICK));
        eq("without permission the sensor is never touched", regs, SensorManager.registers);
        eq("and the receiver still finishes", 1, BroadcastReceiverHelper.finished());
        JSObject np = call("sampleSteps", "{}");
        eq("explicit sample without permission reports not ok", "false", String.valueOf(np.optBoolean("ok", true)));
        androidx.core.content.ContextCompat.granted = true;

        // phone with no step sensor
        SensorManager.present = false;
        publish(snapshotJson(87, 1200, "", false, true));
        eq("no sensor is explained", "No step sensor on this phone", view(22).text.get(R.id.rc_steps_note));
        JSObject ns = call("requestStepPermission", "{}");
        eq("no sensor: nothing to grant", "false", String.valueOf(ns.optBoolean("granted", true)));
        eq("no sensor: reported", "false", String.valueOf(ns.optBoolean("sensor", true)));
        SensorManager.present = true;

        // rollover with history, using the real clock
        String yesterday = DateKey.of(System.currentTimeMillis() - 86_400_000L, java.util.TimeZone.getDefault());
        final long midnightish = System.currentTimeMillis() - 3 * 3_600_000L;
        StepStore.update(ctx, new StepStore.Mutation() {
            public StepState apply(StepState cur) { return new StepState(yesterday, 0L, 0L, 5000L, midnightish - 86_400_000L, new String[0], new long[0]); }
        });
        SensorManager.cumulative = 5600;
        JSObject roll = call("sampleSteps", "{}");
        JSONArray hist = roll.optJSONArray("history");
        eq("yesterday was finished and kept", yesterday, hist.getJSONObject(0).optString("date", ""));
        long histSteps = Long.parseLong(hist.getJSONObject(0).optString("steps", "0"));
        long todaySteps = Long.parseLong(roll.optString("steps", "0"));
        eq("no step is lost or double counted across the day change", 5600L, histSteps + todaySteps);
        eq("readSteps returns the stored history without reading the sensor", yesterday, call("readSteps", "{}").optJSONArray("history").getJSONObject(0).optString("date", ""));

        // turning tracking off stops everything
        extra = ",\"steps\":{\"enabled\":false,\"goal\":8000}";
        publish(snapshotJson(87, 1200, "", false, true));
        eq("tick cancelled when tracking is off", Long.valueOf(-1), Long.valueOf(ctx.alarm.at("STEP_TICK")));
        eq("midnight alarm goes back to non-waking", Integer.valueOf(android.app.AlarmManager.RTC), Integer.valueOf(ctx.alarm.typeOf("REFRESH")));
        regs = SensorManager.registers;
        BroadcastReceiverHelper.reset();
        new WidgetRefreshReceiver().onReceive(ctx, new Intent(ctx, WidgetRefreshReceiver.class).setAction(WidgetIntents.ACTION_REFRESH));
        eq("off means the sensor is never read in the background", regs, SensorManager.registers);
        eq("off still finishes the receiver", 1, BroadcastReceiverHelper.finished());
        eq("dashboard shows steps off again", "Off \u00b7 turn on in the app", view(22).text.get(R.id.rc_steps_note));

        System.out.println("R. the roomy dashboard shows a widget-logged meal immediately");
        extra = ",\"steps\":{\"enabled\":false,\"goal\":8000},\"lastMeal\":{\"name\":\"Eggs\",\"protein\":12,\"calories\":150,\"time\":\"8:00 AM\"}";
        publish(snapshotJson(87, 1200, "", false, true));
        eq("starts with the app's last meal", "Eggs \u00b7 12g \u00b7 150 kcal \u00b7 8:00 AM", view(22).text.get(R.id.rc_lastmeal));
        Thread.sleep(1700);
        tap(55, R.id.rc_btn0);
        String shown = view(22).text.get(R.id.rc_lastmeal);
        check("a tap makes it the last meal at once", shown.startsWith("Greek yogurt") && shown.contains("just now"));
        call("ackOutbox", "{\"ids\":[\"" + idOf(0) + "\"]}");

        System.out.println("S. privacy: hidden mode with the new blocks");
        extra = ",\"steps\":{\"enabled\":true,\"goal\":8000}";
        JSObject hid2 = publish(snapshotJson(0, 0, "", true, false));
        eq("hidden snapshot may carry the step config", "true", String.valueOf(hid2.optBoolean("accepted", false)));
        eq("hidden dashboard shows nothing sensitive", "Nutrition hidden. Tap to open", view(22).text.get(R.id.rc_empty));
        check("hidden dashboard draws no steps, weight or meal", view(22).text.get(R.id.rc_wt_value) == null && view(22).text.get(R.id.rc_lastmeal) == null);
        extra = ",\"lastMeal\":{\"name\":\"Secret\",\"protein\":1,\"calories\":1,\"time\":\"\"}";
        eq("hidden + last meal is rejected", "hidden-with-data", publish(snapshotJson(0, 0, "", true, false)).optString("reason", ""));
        extra = ",\"layout\":\"gigantic\"";
        eq("an unknown layout preference is rejected", "bad-layout", publish(snapshotJson(87, 1200, "", false, true)).optString("reason", ""));
        extra = ",\"steps\":{\"enabled\":true,\"goal\":0}";
        eq("a zero step goal is rejected", "bad-step-goal", publish(snapshotJson(87, 1200, "", false, true)).optString("reason", ""));
        extra = "";
        publish(snapshotJson(50, 500, "", false, true));

        System.out.println("T. status for the diagnostics card now covers steps");
        JSObject st2 = call("getStatus", "{}");
        eq("status: sensor", "true", st2.optString("stepsSensor", ""));
        eq("status: permission", "true", st2.optString("stepsPermitted", ""));
        check("status: tick flag present", st2.optString("stepTickArmed", "").length() > 0);
        check("status: steps today present", st2.optString("stepsToday", "").length() > 0);

        System.out.println("U. every view id the code set exists in the layout it chose");
        for (String m : RemoteViews.missing) System.out.println("   MISSING: " + m);
        check("no view id was set on a layout that does not contain it", RemoteViews.missing.isEmpty());


        System.out.println("V. protein check-ins: schedule, pace, the notification, one-tap log, permission, hidden mode, reboot");
        call("clearOutbox", "{}");
        NotificationManagerCompat.showing.clear();
        NotificationManagerCompat.everPosted.clear();
        NotificationManagerCompat.cancelled.clear();
        NotificationManagerCompat.enabled = true;
        ReminderStore.save(ctx, com.recompos.tracker.widget.core.ReminderState.EMPTY);
        extra = "";
        publish(snapshotJson(0, 0, "", false, true));
        eq("no reminder alarm while the feature is off", Long.valueOf(-1), Long.valueOf(ctx.alarm.at("REMINDER")));
        Intent fireReminder = new Intent(ctx, WidgetRefreshReceiver.class).setAction(WidgetIntents.ACTION_REMINDER);
        new WidgetRefreshReceiver().onReceive(ctx, fireReminder);
        eq("off means nothing is ever posted", 0, NotificationManagerCompat.everPosted.size());

        // hours 0-23 so the real clock is always inside them; a 400 g floor so a nudge is always due with nothing logged
        extra = ",\"reminders\":{\"enabled\":true,\"startHour\":0,\"endHour\":23}";
        publish(snapshotJson(0, 0, "", false, true).replace("\"proteinFloor\":130", "\"proteinFloor\":400"));
        long nowMs = System.currentTimeMillis();
        long armed = ctx.alarm.at("REMINDER");
        check("reminder alarm is armed at the next check time", armed > nowMs && armed - nowMs <= 3 * 3_600_000L + 60_000L);
        eq("reminder alarm wakes the phone so it arrives on time", Integer.valueOf(android.app.AlarmManager.RTC_WAKEUP), Integer.valueOf(ctx.alarm.typeOf("REMINDER")));
        BroadcastReceiverHelper.reset();
        new WidgetRefreshReceiver().onReceive(ctx, fireReminder);
        eq("a check with nothing logged posts one notification", 1, NotificationManagerCompat.showing.size());
        Notification n = NotificationManagerCompat.showing.get(ReminderNotifier.NOTIF_ID);
        eq("title", "Protein check-in", n.title);
        check("says what is going on", n.text.startsWith("Nothing logged yet") || n.text.startsWith("Last call"));
        check("suggests a saved food", n.text.contains("Try ") || n.text.contains("A start: "));
        eq("body and bigText match", n.text, n.bigText);
        eq("uses the notification icon", Integer.valueOf(R.drawable.ic_stat_protein), Integer.valueOf(n.icon));
        check("tapping it dismisses it", n.autoCancel);
        eq("tapping it opens Nutrition", "nutrition", n.contentIntent.intent.getStringExtra(WidgetIntents.EXTRA_TARGET));
        eq("one action button", 1, n.actionTitles.size());
        check("the button names a saved food", n.actionTitles.get(0).startsWith("Log ") && n.text.contains(n.actionTitles.get(0).substring(4)));
        NotificationManager nmgr = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        check("the channel exists with a readable name", nmgr.channels.containsKey("recompos_protein") && "Protein check-ins".equals(String.valueOf(nmgr.channels.get("recompos_protein").name)));
        eq("the notification is on that channel", "recompos_protein", n.channel);
        eq("the send is counted", 1, ReminderStore.load(ctx).sentOn(today));
        new WidgetRefreshReceiver().onReceive(ctx, fireReminder);
        eq("a second check right away is too soon and posts nothing", 1, NotificationManagerCompat.everPosted.size());
        JSObject rst = call("getStatus", "{}");
        eq("status: alarm armed", "true", rst.optString("reminderArmed", ""));
        eq("status: sent today", "1", rst.optString("reminderSentToday", ""));
        eq("status: why the last check was silent", "one was sent very recently", rst.optString("reminderLast", ""));
        check("status: next check is in the future", Long.parseLong(rst.optString("reminderNext", "0")) > nowMs);
        eq("status: notifications allowed", "true", rst.optString("notificationsAllowed", ""));

        // the notification's own Log button is the widget's log action
        new WidgetActionReceiver().onReceive(ctx, n.actionIntents.get(0).intent);
        eq("the button logs a meal into the outbox, even with the app closed", 1, actions().length());
        String shownName = n.actionTitles.get(0).substring(4).replace("\u2026", "");
        check("and the logged food is the one the button named", actions().getJSONObject(0).optString("name", "").startsWith(shownName));
        check("the check-in dismisses itself after it was used", NotificationManagerCompat.cancelled.contains(ReminderNotifier.NOTIF_ID) && NotificationManagerCompat.showing.isEmpty());
        call("clearOutbox", "{}");

        // blocked notifications: no crash, no false "sent", and the reason is recorded
        NotificationManagerCompat.enabled = false;
        ReminderStore.save(ctx, com.recompos.tracker.widget.core.ReminderState.EMPTY);
        int postedBefore = NotificationManagerCompat.everPosted.size();
        new WidgetRefreshReceiver().onReceive(ctx, fireReminder);
        eq("blocked: nothing posted", postedBefore, NotificationManagerCompat.everPosted.size());
        eq("blocked: not counted as sent", 0, ReminderStore.load(ctx).sentOn(today));
        eq("blocked: the reason is kept for diagnostics", "notifications are blocked", call("getStatus", "{}").optString("reminderLast", ""));
        eq("blocked: the test button says it could not post", "false", call("sendTestReminder", "{}").optString("posted", ""));
        eq("blocked: status says so", "false", call("notificationStatus", "{}").optString("permitted", ""));

        // the permission flow (Android 13+)
        com.getcapacitor.Plugin.requestedAliases.clear();
        com.getcapacitor.Plugin.userGrants = false;
        eq("denying the permission resolves not granted", "false", call("requestNotificationPermission", "{}").optString("granted", "true"));
        eq("it asked for the 'notifications' permission", "[notifications]", com.getcapacitor.Plugin.requestedAliases.toString());
        com.getcapacitor.Plugin.userGrants = true;
        eq("granting resolves granted", "true", call("requestNotificationPermission", "{}").optString("granted", ""));
        int dialogs2 = com.getcapacitor.Plugin.requestedAliases.size();
        call("requestNotificationPermission", "{}");
        eq("already allowed: no dialog", dialogs2, com.getcapacitor.Plugin.requestedAliases.size());
        androidx.core.content.ContextCompat.granted = true;

        // the test button shows a sample without touching counts or pace
        ReminderStore.save(ctx, com.recompos.tracker.widget.core.ReminderState.EMPTY);
        NotificationManagerCompat.showing.clear();
        eq("test: posts", "true", call("sendTestReminder", "{}").optString("posted", ""));
        check("test: is labelled as a test", NotificationManagerCompat.showing.get(ReminderNotifier.NOTIF_ID).title.contains("(test)"));
        eq("test: changes no counts", 0, ReminderStore.load(ctx).sentOn(today));

        // snapshots with bad reminder hours are refused
        extra = ",\"reminders\":{\"enabled\":true,\"startHour\":20,\"endHour\":12}";
        eq("end before start is refused", "bad-reminder-order", publish(snapshotJson(0, 0, "", false, true)).optString("reason", ""));
        extra = ",\"reminders\":{\"enabled\":true,\"startHour\":-3,\"endHour\":12}";
        eq("an impossible hour is refused", "bad-reminder-hours", publish(snapshotJson(0, 0, "", false, true)).optString("reason", ""));

        // hidden mode: no nutrition numbers exist, so check-ins are silent and not even scheduled
        extra = ",\"reminders\":{\"enabled\":true,\"startHour\":0,\"endHour\":23}";
        publish(snapshotJson(0, 0, "", true, false));
        eq("hidden: the alarm is cancelled", Long.valueOf(-1), Long.valueOf(ctx.alarm.at("REMINDER")));
        NotificationManagerCompat.everPosted.clear();
        ReminderStore.save(ctx, com.recompos.tracker.widget.core.ReminderState.EMPTY);
        new WidgetRefreshReceiver().onReceive(ctx, fireReminder);
        eq("hidden: a stray check posts nothing", 0, NotificationManagerCompat.everPosted.size());

        // switching it off cancels the alarm
        publish(snapshotJson(0, 0, "", false, true).replace("\"proteinFloor\":130", "\"proteinFloor\":400"));
        check("back on: armed again", ctx.alarm.at("REMINDER") > 0);
        extra = ",\"reminders\":{\"enabled\":false,\"startHour\":0,\"endHour\":23}";
        publish(snapshotJson(0, 0, "", false, true));
        eq("turned off: the alarm is cancelled", Long.valueOf(-1), Long.valueOf(ctx.alarm.at("REMINDER")));
        ReminderStore.save(ctx, com.recompos.tracker.widget.core.ReminderState.EMPTY);
        new WidgetRefreshReceiver().onReceive(ctx, fireReminder);
        eq("turned off: a stray check posts nothing", 0, NotificationManagerCompat.everPosted.size());

        // after a reboot the alarms are gone; the boot broadcast puts the check-in back
        extra = ",\"reminders\":{\"enabled\":true,\"startHour\":0,\"endHour\":23}";
        publish(snapshotJson(0, 0, "", false, true).replace("\"proteinFloor\":130", "\"proteinFloor\":400"));
        ctx.alarm.times.clear();
        ctx.alarm.types.clear();
        eq("simulated reboot: no alarm left", Long.valueOf(-1), Long.valueOf(ctx.alarm.at("REMINDER")));
        new WidgetRefreshReceiver().onReceive(ctx, new Intent(ctx, WidgetRefreshReceiver.class).setAction("android.intent.action.BOOT_COMPLETED"));
        check("boot: the check-in is armed again", ctx.alarm.at("REMINDER") > 0);
        ctx.alarm.times.clear();
        ctx.alarm.types.clear();
        new WidgetRefreshReceiver().onReceive(ctx, new Intent(ctx, WidgetRefreshReceiver.class).setAction("android.intent.action.TIMEZONE_CHANGED"));
        check("time zone change: re-armed for the new local hours", ctx.alarm.at("REMINDER") > 0);


        System.out.println("W. rest timer notification: one alarm at the rest end, moved, cancelled, posts once");
        NotificationManagerCompat.showing.clear();
        NotificationManagerCompat.enabled = true;
        long restEnd = System.currentTimeMillis() + 90_000L;
        eq("rest: scheduled", "true", call("scheduleRest", "{\"endsAt\":" + restEnd + "}").optString("scheduled", ""));
        eq("rest: alarm set for the rest end", Long.valueOf(restEnd), Long.valueOf(ctx.alarm.at("REST_DONE")));
        eq("rest: a wake-up alarm so it is on time", Integer.valueOf(android.app.AlarmManager.RTC_WAKEUP), Integer.valueOf(ctx.alarm.typeOf("REST_DONE")));
        long moved = restEnd + 15_000L;
        call("scheduleRest", "{\"endsAt\":" + moved + "}");
        eq("rest: adding 15s moves the same alarm", Long.valueOf(moved), Long.valueOf(ctx.alarm.at("REST_DONE")));
        new RestAlertReceiver().onReceive(ctx, new Intent(ctx, RestAlertReceiver.class).setAction(RestAlert.ACTION_REST_DONE));
        eq("rest: the notification is posted", "Rest over", NotificationManagerCompat.showing.get(RestAlert.NOTIF_ID) == null ? "" : NotificationManagerCompat.showing.get(RestAlert.NOTIF_ID).title);
        check("rest: it opens the Workout tab", NotificationManagerCompat.showing.get(RestAlert.NOTIF_ID).contentIntent.intent.getStringExtra(WidgetIntents.EXTRA_TARGET).equals("workout"));
        call("cancelRest", "{}");
        eq("rest: stopping cancels the alarm", Long.valueOf(-1), Long.valueOf(ctx.alarm.at("REST_DONE")));
        eq("rest: a time already passed schedules nothing", "false", call("scheduleRest", "{\"endsAt\":" + (System.currentTimeMillis() - 1000) + "}").optString("scheduled", "true"));
        NotificationManagerCompat.enabled = false;
        eq("rest: blocked notifications schedule nothing", "false", call("scheduleRest", "{\"endsAt\":" + (System.currentTimeMillis() + 60000) + "}").optString("scheduled", "true"));
        NotificationManagerCompat.enabled = true;
        check("rest: no alarm left after cancel", ctx.alarm.at("REST_DONE") == -1);

        System.out.println("N. removing every widget cancels the alarm");
        mgr.registry.clear();
        new QuickLogWidgetProvider().onDisabled(ctx);
        eq("alarm cancelled", Long.valueOf(-1), Long.valueOf(ctx.alarm.at("REFRESH")));
        eq("step tick cancelled too", Long.valueOf(-1), Long.valueOf(ctx.alarm.at("STEP_TICK")));
        check("protein check-ins keep going with NO widgets on screen", ctx.alarm.at("REMINDER") > 0);

        System.out.println("\nE2E: " + passes + " checks passed, " + fails + " failed");
        System.exit(fails == 0 ? 0 : 1);
    }
}

/** Counts how many times the async broadcast receivers were released. */
class BroadcastReceiverHelper {
    static void reset() { android.content.BroadcastReceiver.PendingResult.finished = 0; }
    static int finished() { return android.content.BroadcastReceiver.PendingResult.finished; }
}

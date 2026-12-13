package com.recompos.tracker.widget;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.recompos.tracker.widget.core.LaunchTarget;
import com.recompos.tracker.widget.core.Snapshot;
import com.recompos.tracker.widget.core.SnapshotValidator;

import com.recompos.tracker.widget.core.DateKey;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.TimeZone;

/**
 * Capacitor bridge between the React app and native widgets.
 *   publishSnapshot      React -> native (one way). Resolves {accepted, reason?}; never rejects for widget problems.
 *   consumeLaunchTarget  native -> React. Returns the pending validated screen once, then clears it.
 *   "launchTarget" event fired (retained until a listener exists) when a widget opens the already-running app.
 * Widget failures are contained here and must never break the app.
 */
@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridgePlugin extends Plugin {
    private static final Object LOCK = new Object();
    private String pendingTarget;

    @Override
    public void load() {
        // Cold start: the activity was launched by a widget tap.
        Log.i(WidgetUpdater.TAG, "WidgetBridge plugin loaded");
        Activity a = getActivity();
        if (a != null) stash(a.getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        // Warm start: app already running (singleTask). Works even if the WebView never fires visibilitychange.
        if (stash(intent)) notifyListeners("launchTarget", new JSObject(), true);
    }

    private boolean stash(Intent intent) {
        if (intent == null) return false;
        String target = LaunchTarget.validate(intent.getStringExtra(WidgetIntents.EXTRA_TARGET));
        if (target == null) return false;
        synchronized (LOCK) {
            pendingTarget = target;
        }
        return true;
    }

    @PluginMethod
    public void consumeLaunchTarget(PluginCall call) {
        String target;
        synchronized (LOCK) {
            target = pendingTarget;
            pendingTarget = null;
        }
        // Clear it from the activity's intent too, so a config-change recreate cannot re-navigate.
        Activity a = getActivity();
        if (a != null && a.getIntent() != null) a.getIntent().removeExtra(WidgetIntents.EXTRA_TARGET);
        JSObject ret = new JSObject();
        if (target != null) ret.put("target", target);
        call.resolve(ret);
    }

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

    /** What native can see right now. Used by the in-app diagnostics card. */
    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            Context app = getContext().getApplicationContext();
            ret.put("sdk", Build.VERSION.SDK_INT);
            ret.put("proteinWidgets", WidgetUpdater.count(app, ProteinWidgetProvider.class));
            ret.put("dashboardWidgets", WidgetUpdater.count(app, DashboardWidgetProvider.class));
            ret.put("today", DateKey.of(System.currentTimeMillis(), TimeZone.getDefault()));
            ret.put("alarmArmed", AlarmScheduler.isArmed(app));
            String err = DiagLog.last(app);
            if (err != null) ret.put("lastError", err);
            Snapshot s = SnapshotStore.read(app);
            if (s != null) {
                JSObject o = new JSObject();
                o.put("date", s.date);
                o.put("seq", s.seq);
                o.put("hidden", s.hidden);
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

    private static Snapshot parse(JSONObject o) throws JSONException {
        boolean hidden = o.optBoolean("hidden", false);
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
                hidden ? 1 : reqInt(o, "calMax"));
    }

    /** A missing or non-numeric field is an error, never a silent zero. */
    private static int reqInt(JSONObject o, String key) throws JSONException {
        if (!o.has(key) || o.isNull(key) || !(o.get(key) instanceof Number)) throw new JSONException("missing " + key);
        return ((Number) o.get(key)).intValue();
    }
}

package com.recompos.tracker.widget;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import com.recompos.tracker.widget.core.AlarmPolicy;
import com.recompos.tracker.widget.core.NextMidnight;
import com.recompos.tracker.widget.core.ReminderSchedule;
import com.recompos.tracker.widget.core.Snapshot;

import java.util.TimeZone;

/**
 * Three inexact alarms (the first two are cancelled when the last widget goes; the third only while check-ins are on):
 *  1. MIDNIGHT: refreshes widgets for the new day. Non-waking normally; waking (one wake-up a day) while step tracking is on,
 *     so the step baseline is taken near midnight and the rollover is on time.
 *  2. STEP TICK: every ~30 minutes, NON-waking (delivered when you next wake the phone), only while tracking is on and a
 *     widget that shows steps exists. It reads the step counter once and stops listening.
 *  3. PROTEIN CHECK-IN: the next of your chosen check times, waking the phone (a few times a day at most), only while turned on and not hidden.
 * All use setAndAllowWhileIdle: inexact (Android may deliver up to about an hour late; more in Doze), no exact-alarm permission.
 */
final class AlarmScheduler {
    private static final long OFFSET_MS = 5_000L;

    private AlarmScheduler() {}

    /** Arms or cancels everything so it matches what is on screen. Safe to call from any lifecycle callback. */
    static void reconcile(Context c) {
        try {
            int total = WidgetUpdater.totalWidgets(c);
            Snapshot snap = SnapshotStore.read(c);
            boolean steps = snap != null && snap.steps != null && snap.steps.enabled;
            if (AlarmPolicy.shouldRemainArmed(total)) armMidnight(c, AlarmPolicy.midnightShouldWake(steps));
            else cancelMidnight(c);
            if (AlarmPolicy.shouldTickSteps(steps, WidgetUpdater.count(c, DashboardWidgetProvider.class))) armTick(c);
            else cancelTick(c);
            if (snap != null && snap.reminders != null && AlarmPolicy.shouldRemind(snap.reminders.enabled, snap.hidden)) armReminder(c, snap.reminders.startHour, snap.reminders.endHour);
            else cancelReminder(c);
        } catch (RuntimeException e) {
            DiagLog.error(c, "alarm reconcile", e);
        }
    }

    /** Approximate: true while our midnight PendingIntent exists (created on arm, cancelled with the last widget). */
    static boolean isArmed(Context c) {
        return exists(c, WidgetIntents.ACTION_REFRESH);
    }

    static boolean isReminderArmed(Context c) {
        return exists(c, WidgetIntents.ACTION_REMINDER);
    }

    static boolean isTickArmed(Context c) {
        return exists(c, WidgetIntents.ACTION_STEP_TICK);
    }

    private static boolean exists(Context c, String action) {
        try {
            Intent i = new Intent(c, WidgetRefreshReceiver.class).setAction(action);
            int request = WidgetIntents.ACTION_STEP_TICK.equals(action) ? 1 : WidgetIntents.ACTION_REMINDER.equals(action) ? 2 : 0;
            return PendingIntent.getBroadcast(c, request, i, PendingIntent.FLAG_NO_CREATE | WidgetIntents.immutableFlag()) != null;
        } catch (RuntimeException e) {
            DiagLog.error(c, "isArmed", e);
            return false;
        }
    }

    private static void set(AlarmManager am, int type, long at, PendingIntent pi) {
        if (Build.VERSION.SDK_INT >= 23) am.setAndAllowWhileIdle(type, at, pi);
        else am.set(type, at, pi);
    }

    private static void armMidnight(Context c, boolean wake) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        long at = NextMidnight.compute(System.currentTimeMillis(), TimeZone.getDefault(), OFFSET_MS);
        set(am, wake ? AlarmManager.RTC_WAKEUP : AlarmManager.RTC, at, WidgetIntents.refresh(c));
    }

    private static void cancelMidnight(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = WidgetIntents.refresh(c);
        if (am != null) am.cancel(pi);
        pi.cancel();
    }

    private static void armTick(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        set(am, AlarmManager.RTC, System.currentTimeMillis() + AlarmPolicy.STEP_TICK_MS, WidgetIntents.stepTick(c));
    }

    /** Next protein check-in. Wakes the phone (three or four wake-ups a day at most) so it arrives on time, like any reminder. */
    private static void armReminder(Context c, int start, int end) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        set(am, AlarmManager.RTC_WAKEUP, ReminderSchedule.nextCheck(System.currentTimeMillis(), TimeZone.getDefault(), start, end), WidgetIntents.reminder(c));
    }

    private static void cancelReminder(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = WidgetIntents.reminder(c);
        if (am != null) am.cancel(pi);
        pi.cancel();
    }

    private static void cancelTick(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = WidgetIntents.stepTick(c);
        if (am != null) am.cancel(pi);
        pi.cancel();
    }
}

package com.recompos.tracker.widget;

import android.content.Context;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import androidx.core.content.ContextCompat;

/**
 * Reads the phone's built-in step counter ONCE and stops listening, so it costs essentially no battery:
 * the counter itself runs in low-power hardware all day; we just ask for its current total now and then.
 */
final class StepSampler {
    interface Callback {
        void onDone(boolean ok, long cumulative);
    }

    private StepSampler() {}

    private static Sensor counter(Context c) {
        SensorManager sm = (SensorManager) c.getSystemService(Context.SENSOR_SERVICE);
        return sm == null ? null : sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
    }

    static boolean hasSensor(Context c) {
        try {
            return counter(c) != null;
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** Android 10+ needs the "physical activity" runtime permission; older versions need none. */
    static boolean permitted(Context c) {
        if (Build.VERSION.SDK_INT < 29) return true;
        return ContextCompat.checkSelfPermission(c, "android.permission.ACTIVITY_RECOGNITION") == PackageManager.PERMISSION_GRANTED;
    }

    /** Takes one reading. Always calls back exactly once (a timeout reports failure instead of hanging). */
    static void sampleOnce(final Context c, long timeoutMs, final Callback cb) {
        final SensorManager sm = (SensorManager) c.getSystemService(Context.SENSOR_SERVICE);
        final Sensor sensor = sm == null ? null : sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (sensor == null || !permitted(c)) {
            cb.onDone(false, 0L);
            return;
        }
        final boolean[] done = {false};
        final Handler handler = new Handler(Looper.getMainLooper());
        final SensorEventListener[] holder = new SensorEventListener[1];
        final Runnable timeout = new Runnable() {
            @Override
            public void run() {
                if (done[0]) return;
                done[0] = true;
                sm.unregisterListener(holder[0]);
                cb.onDone(false, 0L);
            }
        };
        holder[0] = new SensorEventListener() {
            @Override
            public void onSensorChanged(SensorEvent event) {
                if (done[0]) return;
                done[0] = true;
                sm.unregisterListener(this);
                handler.removeCallbacks(timeout);
                cb.onDone(true, (long) event.values[0]);
            }

            @Override
            public void onAccuracyChanged(Sensor s, int accuracy) {
                // not needed
            }
        };
        boolean registered;
        try {
            registered = sm.registerListener(holder[0], sensor, SensorManager.SENSOR_DELAY_NORMAL);
        } catch (RuntimeException e) {
            registered = false;
        }
        if (!registered) {
            done[0] = true;
            cb.onDone(false, 0L);
            return;
        }
        handler.postDelayed(timeout, timeoutMs);
    }
}

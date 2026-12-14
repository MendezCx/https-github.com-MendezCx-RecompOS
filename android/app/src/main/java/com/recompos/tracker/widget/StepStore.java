package com.recompos.tracker.widget;

import android.content.Context;
import android.content.SharedPreferences;

import com.recompos.tracker.widget.core.StepCodec;
import com.recompos.tracker.widget.core.StepState;

/** Persists what native needs to turn the phone's step counter into "steps today". Excluded from Android backup. */
final class StepStore {
    static final String FILE = "recompos_widget_steps_v1";
    private static final String KEY = "state";
    private static final Object LOCK = new Object();

    interface Mutation {
        StepState apply(StepState current);
    }

    private StepStore() {}

    static StepState load(Context c) {
        synchronized (LOCK) {
            return StepCodec.decode(c.getSharedPreferences(FILE, Context.MODE_PRIVATE).getString(KEY, ""));
        }
    }

    static StepState update(Context c, Mutation m) {
        synchronized (LOCK) {
            SharedPreferences p = c.getSharedPreferences(FILE, Context.MODE_PRIVATE);
            StepState next = m.apply(StepCodec.decode(p.getString(KEY, "")));
            String encoded = StepCodec.encode(next);
            if (!encoded.equals(p.getString(KEY, ""))) p.edit().putString(KEY, encoded).commit();
            return next;
        }
    }
}

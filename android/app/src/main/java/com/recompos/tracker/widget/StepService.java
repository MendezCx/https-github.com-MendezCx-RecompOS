package com.recompos.tracker.widget;

import android.content.Context;

import com.recompos.tracker.widget.core.Snapshot;
import com.recompos.tracker.widget.core.StepState;
import com.recompos.tracker.widget.core.StepTracker;

import java.util.TimeZone;

/** Takes a step reading (if tracking is on and possible) and folds it into the stored state. */
final class StepService {
    interface Done {
        void onDone(boolean ok);
    }

    private StepService() {}

    /** @param needEnabled true for background refreshes (honour the user's switch); false when the app asks explicitly. */
    /** @param timeoutMs how long to wait for the phone to answer: longer when you are looking at the app, shorter in the background. */
    static void sample(final Context c, boolean needEnabled, final long timeoutMs, final Done done) {
        try {
            if (needEnabled) {
                Snapshot snap = SnapshotStore.read(c);
                if (snap == null || snap.steps == null || !snap.steps.enabled) {
                    done.onDone(false);
                    return;
                }
            }
            if (!StepSampler.hasSensor(c) || !StepSampler.permitted(c)) {
                done.onDone(false);
                return;
            }
            StepSampler.sampleOnce(c, timeoutMs, new StepSampler.Callback() {
                @Override
                public void onDone(boolean ok, final long cumulative) {
                    if (ok) {
                        final long now = System.currentTimeMillis();
                        StepStore.update(c, new StepStore.Mutation() {
                            @Override
                            public StepState apply(StepState current) {
                                return StepTracker.sample(current, cumulative, now, TimeZone.getDefault());
                            }
                        });
                    }
                    done.onDone(ok);
                }
            });
        } catch (RuntimeException e) {
            DiagLog.error(c, "step sample", e);
            done.onDone(false);
        }
    }
}

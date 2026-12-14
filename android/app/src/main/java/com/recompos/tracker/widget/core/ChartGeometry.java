package com.recompos.tracker.widget.core;

/** Turns a weight series into pixel coordinates for the sparkline. Pure maths, so it is tested without a screen. */
public final class ChartGeometry {
    private ChartGeometry() {}

    /** @return {xs, ys}: pixel coordinates inside [pad, size-pad]; y grows downward. Empty arrays for an empty series. */
    public static float[][] compute(int[] px, int[] py, int width, int height, int pad) {
        int n = Math.min(px.length, py.length);
        float[] xs = new float[n];
        float[] ys = new float[n];
        if (n == 0) return new float[][] {xs, ys};

        int minX = px[0], maxX = px[0], minY = py[0], maxY = py[0];
        for (int i = 1; i < n; i++) {
            if (px[i] < minX) minX = px[i];
            if (px[i] > maxX) maxX = px[i];
            if (py[i] < minY) minY = py[i];
            if (py[i] > maxY) maxY = py[i];
        }
        // A flat series (or a single point) would divide by zero: give it a fixed vertical span of 1 lb.
        float yLo = minY;
        float yHi = maxY;
        if (yHi - yLo < 1f) {
            yLo -= 5f;
            yHi += 5f;
        } else {
            float margin = (yHi - yLo) * 0.1f;
            yLo -= margin;
            yHi += margin;
        }
        float w = Math.max(1, width - 2 * pad);
        float h = Math.max(1, height - 2 * pad);
        for (int i = 0; i < n; i++) {
            xs[i] = maxX == minX ? width - pad : pad + (px[i] - minX) * w / (float) (maxX - minX);
            ys[i] = pad + (yHi - py[i]) * h / (yHi - yLo);
        }
        return new float[][] {xs, ys};
    }
}

package com.recompos.tracker.widget;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;

import com.recompos.tracker.widget.core.ChartGeometry;

/**
 * Draws the trend-weight sparkline into a small bitmap (RemoteViews cannot draw). The size is fixed and small
 * (about 220 KB) to stay far below the system limit for bitmaps inside widgets. Geometry is computed by the
 * tested ChartGeometry; this class only paints.
 */
final class ChartRenderer {
    static final int WIDTH = 300;
    static final int HEIGHT = 190;
    private static final int PAD = 14;

    private ChartRenderer() {}

    static Bitmap render(int[] px, int[] py, int lineColor, int gridColor) {
        Bitmap bmp = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bmp);
        float[][] g = ChartGeometry.compute(px, py, WIDTH, HEIGHT, PAD);
        float[] xs = g[0];
        float[] ys = g[1];
        if (xs.length == 0) return bmp;

        Paint grid = new Paint(Paint.ANTI_ALIAS_FLAG);
        grid.setColor(gridColor);
        grid.setStrokeWidth(2f);
        canvas.drawLine(PAD, HEIGHT - PAD, WIDTH - PAD, HEIGHT - PAD, grid);

        Paint line = new Paint(Paint.ANTI_ALIAS_FLAG);
        line.setColor(lineColor);
        line.setStyle(Paint.Style.STROKE);
        line.setStrokeWidth(6f);
        line.setStrokeCap(Paint.Cap.ROUND);
        line.setStrokeJoin(Paint.Join.ROUND);
        if (xs.length > 1) {
            Path path = new Path();
            path.moveTo(xs[0], ys[0]);
            for (int i = 1; i < xs.length; i++) path.lineTo(xs[i], ys[i]);
            canvas.drawPath(path, line);
        }
        Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG);
        dot.setColor(lineColor);
        dot.setStyle(Paint.Style.FILL);
        canvas.drawCircle(xs[xs.length - 1], ys[ys.length - 1], 9f, dot);
        return bmp;
    }
}

package com.recompos.tracker.widget.core;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;

/**
 * Which saved foods would close a protein gap. A faithful port of the app's proteinGapSuggestions (src/logic/foods.js),
 * so the notification suggests exactly what the Nutrition tab's "Protein gap" card would.
 */
public final class GapSuggest {
    public static final class Suggestion {
        public final Staple[] items;
        public final int protein;
        public final int calories;
        public final boolean fitsCalories;
        public final boolean partial;

        Suggestion(Staple[] items, int protein, int calories, boolean fitsCalories, boolean partial) {
            this.items = items;
            this.protein = protein;
            this.calories = calories;
            this.fitsCalories = fitsCalories;
            this.partial = partial;
        }

        double ratio() {
            return protein == 0 ? Double.MAX_VALUE : (double) calories / (double) protein;
        }
    }

    private GapSuggest() {}

    public static List<Suggestion> pick(Staple[] foods, int gap, int calRoom, int limit) {
        List<Suggestion> out = new ArrayList<Suggestion>();
        if (gap <= 0 || foods == null) return out;
        List<Staple> pool = new ArrayList<Staple>();
        for (Staple f : foods) if (f.protein >= 8) pool.add(f);

        List<Suggestion> viable = new ArrayList<Suggestion>();
        for (int i = 0; i < pool.size(); i++) {
            Staple a = pool.get(i);
            consider(viable, new Staple[] {a}, a.protein, a.calories, gap, calRoom);
            for (int j = i + 1; j < pool.size(); j++) {
                Staple b = pool.get(j);
                consider(viable, new Staple[] {a, b}, a.protein + b.protein, a.calories + b.calories, gap, calRoom);
            }
        }
        if (!viable.isEmpty()) {
            Collections.sort(viable, new Comparator<Suggestion>() { // stable, like JS sort
                @Override
                public int compare(Suggestion x, Suggestion y) {
                    int fit = Boolean.compare(y.fitsCalories, x.fitsCalories);
                    if (fit != 0) return fit;
                    int n = Integer.compare(x.items.length, y.items.length);
                    if (n != 0) return n;
                    return Double.compare(x.ratio(), y.ratio());
                }
            });
            return new ArrayList<Suggestion>(viable.subList(0, Math.min(limit, viable.size())));
        }
        // Nothing closes the whole gap: the most protein-dense single foods, as partial help.
        List<Suggestion> partial = new ArrayList<Suggestion>();
        for (Staple f : pool) partial.add(new Suggestion(new Staple[] {f}, f.protein, f.calories, f.calories <= calRoom + 100, true));
        Collections.sort(partial, new Comparator<Suggestion>() {
            @Override
            public int compare(Suggestion x, Suggestion y) {
                return Double.compare(x.ratio(), y.ratio());
            }
        });
        return new ArrayList<Suggestion>(partial.subList(0, Math.min(limit, partial.size())));
    }

    private static void consider(List<Suggestion> viable, Staple[] items, int protein, int calories, int gap, int calRoom) {
        if (protein >= gap * 0.85 && protein <= gap * 1.5 + 10) {
            viable.add(new Suggestion(items, protein, calories, calories <= calRoom + 100, false));
        }
    }
}

// Carb and fat totals, and the gap to optional daily goals. Protein's logic lives elsewhere; this follows the same pattern.
export const sumMacro = (meals, key) => meals.reduce((a, m) => a + (Number(m[key]) || 0), 0);

export const macroTotals = (meals) => ({
  protein: sumMacro(meals, 'protein'),
  carbs: sumMacro(meals, 'carbs'),
  fats: sumMacro(meals, 'fats'),
  calories: sumMacro(meals, 'calories')
});

// A goal of 0 or empty means "no goal": the macro is still shown, but no gap or target is.
export const normGoal = (v) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 && n <= 1000 ? n : 0;
};

export function macroGap(total, goal) {
  const g = normGoal(goal);
  if (!g) return null;
  return { goal: g, total, remaining: Math.max(0, g - total), over: Math.max(0, total - g), pct: Math.round((total / g) * 100) };
}

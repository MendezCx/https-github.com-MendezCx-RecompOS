export const foodKey = (n) => String(n || '').trim().toLowerCase();
const uid = () => `f-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const macros = (i) => ({
  protein: Math.round(Number(i.protein) || 0),
  calories: Math.round(Number(i.calories) || 0),
  carbs: Math.round(Number(i.carbs) || 0),
  fats: Math.round(Number(i.fats) || 0)
});

// "Personal food memory": every logged food is remembered; re-logging with a correction updates what the app remembers.
export function upsertFood(foods, item, date) {
  const k = foodKey(item.name);
  if (!k) return foods;
  const i = foods.findIndex((f) => foodKey(f.name) === k);
  if (i >= 0) {
    return foods.map((f, j) => (j === i ? { ...f, ...macros(item), uses: (f.uses || 0) + 1, lastUsed: date } : f));
  }
  return [...foods, { id: uid(), name: String(item.name).trim(), kind: 'food', ...macros(item), uses: 1, lastUsed: date }];
}

export const frequentFoods = (foods, n = 8) =>
  [...foods]
    .sort((a, b) => (b.uses || 0) - (a.uses || 0) || String(b.lastUsed || '').localeCompare(String(a.lastUsed || '')))
    .slice(0, n);

// Suggest one or two saved foods that close the protein gap without blowing the calorie budget.
export function proteinGapSuggestions(foods, gap, calRoom, limit = 3) {
  if (gap <= 0) return [];
  const pool = foods.filter((f) => f.protein >= 8);
  const combos = [];
  pool.forEach((a, i) => {
    combos.push({ items: [a], protein: a.protein, calories: a.calories });
    pool.forEach((b, j) => {
      if (j > i) combos.push({ items: [a, b], protein: a.protein + b.protein, calories: a.calories + b.calories });
    });
  });
  const viable = combos
    .filter((c) => c.protein >= gap * 0.85 && c.protein <= gap * 1.5 + 10)
    .map((c) => ({ ...c, fitsCalories: c.calories <= calRoom + 100, ratio: c.calories / c.protein }));
  viable.sort((a, b) => Number(b.fitsCalories) - Number(a.fitsCalories) || a.items.length - b.items.length || a.ratio - b.ratio);
  if (viable.length) return viable.slice(0, limit);
  // Nothing closes the whole gap: show the most protein-dense single foods as partial help.
  return pool
    .map((f) => ({ items: [f], protein: f.protein, calories: f.calories, fitsCalories: f.calories <= calRoom + 100, ratio: f.calories / f.protein, partial: true }))
    .sort((a, b) => a.ratio - b.ratio)
    .slice(0, limit);
}

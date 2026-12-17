// Meal groups ("plates"). Each meal may carry an optional `group` name. Meals without one are ungrouped and behave exactly as before.
export const MAX_GROUP_NAME = 40;

export const cleanGroup = (v) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, MAX_GROUP_NAME);

// Next default name for a new plate: "Meal 1", "Meal 2", ... skipping names already used that day.
export function nextMealName(existingGroups) {
  const used = new Set(existingGroups.map((g) => g.toLowerCase()));
  let n = 1;
  while (used.has(`meal ${n}`)) n++;
  return `Meal ${n}`;
}

// Groups a day's meals for display, keeping the order they were logged. Ungrouped meals each stand alone.
export function groupMeals(meals) {
  const out = [];
  const byName = {};
  meals.forEach((m) => {
    const g = cleanGroup(m.group);
    if (!g) {
      out.push({ kind: 'single', key: m.id, meals: [m] });
      return;
    }
    if (!byName[g]) {
      byName[g] = { kind: 'group', key: `g:${g}`, name: g, meals: [] };
      out.push(byName[g]);
    }
    byName[g].meals.push(m);
  });
  return out;
}

export const groupTotals = (ms) => ms.reduce((a, m) => ({
  protein: a.protein + (Number(m.protein) || 0),
  carbs: a.carbs + (Number(m.carbs) || 0),
  fats: a.fats + (Number(m.fats) || 0),
  calories: a.calories + (Number(m.calories) || 0)
}), { protein: 0, carbs: 0, fats: 0, calories: 0 });

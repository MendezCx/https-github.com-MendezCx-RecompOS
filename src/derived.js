// Derived numbers for the day being viewed, shared by several tabs.
export function dayStats(app) {
  const { day, settings, days } = app;
  const sum = (arr, f) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);
  const calories = sum(day.meals, (m) => m.calories);
  const protein = sum(day.meals, (m) => m.protein);
  const names = Object.keys(settings.dayTypes);
  const targetWindow = settings.dayTypes[day.dayType] || settings.dayTypes[names[0]];
  const proteinFloor = Number(settings.proteinFloor) || 0;
  const proteinMax = Number(settings.proteinMax) || 1;
  const sessionVol = sum(day.sets, (s) => s.volume);
  const all = Object.values(days);
  return {
    meals: day.meals,
    calories,
    protein,
    targetWindow,
    proteinFloor,
    proteinMax,
    proteinHit: protein >= proteinFloor,
    proteinPct: Math.min(100, Math.round((protein / proteinMax) * 100)),
    calPct: Math.min(100, Math.round((calories / (targetWindow.maxCal || 1)) * 100)),
    sessionSets: day.sets.length,
    sessionVol,
    cumulativeVol: (Number(settings.baseVol) || 0) + sum(all, (d) => sum(d.sets, (s) => s.volume)),
    cumulativeSets: (Number(settings.baseSets) || 0) + sum(all, (d) => d.sets.length)
  };
}

// Lifetime tonnage up to and including `date` (your starting baseline plus every set logged on or before that day).
// The single-day export row needs this: for a past day it must not include later training.
export function cumulativeVolAsOf(settings, days, date) {
  const sum = (arr, f) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);
  return (Number(settings.baseVol) || 0) + Object.keys(days).filter((d) => d <= date).reduce((a, d) => a + sum(days[d].sets, (x) => x.volume), 0);
}

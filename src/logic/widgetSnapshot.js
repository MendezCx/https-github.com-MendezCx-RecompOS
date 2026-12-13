import { emptyDay } from '../storage';

// What home-screen widgets are allowed to know. Deliberately tiny: no meal names, no weight (Phase 1),
// no photos, no API keys. Numbers mirror dayStats() in src/derived.js so widgets and app never disagree.
export const SNAPSHOT_SCHEMA = 1;
export const WIDGET_TARGETS = ['dashboard', 'nutrition', 'workout', 'progress'];

const clampInt = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)));
const sum = (arr, f) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);

// `today` MUST be the phone's real current day (todayStr()), never the day being browsed in the app.
export function buildSnapshot(store, today) {
  const { days, settings } = store;
  if (settings.widgetHideSensitive) {
    return { schemaVersion: SNAPSHOT_SCHEMA, date: today, hidden: true };
  }
  const day = days[today] || emptyDay();
  const names = Object.keys(settings.dayTypes);
  const window = settings.dayTypes[day.dayType] || settings.dayTypes[names[0]];
  return {
    schemaVersion: SNAPSHOT_SCHEMA,
    date: today,
    hidden: false,
    dayType: String(day.dayType || '').slice(0, 40),
    protein: clampInt(sum(day.meals, (m) => m.protein), 0, 20000),
    proteinFloor: clampInt(settings.proteinFloor, 0, 5000),
    proteinMax: clampInt(settings.proteinMax, 1, 5000),
    calories: clampInt(sum(day.meals, (m) => m.calories), 0, 100000),
    calMin: clampInt(window?.minCal, 0, 100000),
    calMax: clampInt(window?.maxCal, 1, 100000)
  };
}

// Exact match only, same rule as the native allowlist.
export const validateLaunchTarget = (t) => (typeof t === 'string' && WIDGET_TARGETS.includes(t) ? t : null);

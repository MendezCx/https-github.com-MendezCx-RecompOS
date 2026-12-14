import { emptyDay } from '../storage';
import { addDays, range } from './dates';

// Native counts steps with the phone's step sensor and reports "today" plus the days it finished.
// The app only ever RAISES a day's total (steps never go down), so repeating or reordering reports is harmless.
export const MAX_STEPS = 200000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// `report.ok` only says whether a FRESH sensor reading just happened. The totals in the report come from what native has
// already saved (e.g. from the widget's background readings), so they are valid and used even when the fresh read failed.
export function mergeSteps(store, report) {
  if (!report) return store;
  const entries = [{ date: report.date, steps: report.steps }, ...(Array.isArray(report.history) ? report.history : [])];
  let days = store.days;
  let changed = false;
  for (const e of entries) {
    if (!e || !DATE_RE.test(String(e.date)) || !Number.isFinite(Number(e.steps))) continue;
    const n = Math.round(Number(e.steps));
    if (n <= 0 || n > MAX_STEPS) continue; // never create an empty day for 0, never accept nonsense
    const day = days[e.date] || emptyDay();
    if (n > (Number(day.steps) || 0)) {
      days = { ...days, [e.date]: { ...day, steps: n } };
      changed = true;
    }
  }
  return changed ? { ...store, days } : store;
}

// Average over the last `n` days (ending today) that have a step count.
export function averageSteps(days, today, n = 7) {
  const counted = range(addDays(today, -(n - 1)), today).map((d) => Number(days[d]?.steps) || 0).filter((v) => v > 0);
  return counted.length ? Math.round(counted.reduce((a, b) => a + b, 0) / counted.length) : null;
}

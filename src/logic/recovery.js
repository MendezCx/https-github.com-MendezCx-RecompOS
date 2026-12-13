import { addDays, diffDays } from './dates';

// Heuristic only: days since you trained a group, scaled by how much you did and how sore you said you were.
// It is NOT a physiological measurement, so it reports categories, not percentages.
export const BASE_RECOVERY_DAYS = {
  Chest: 3, Back: 3, Legs: 3, Shoulders: 2, 'Arms / Grip': 2, 'Core / Abs': 2
};

export function recoveryStatus(days, today, groups) {
  const out = {};
  groups.forEach((group) => {
    let lastDate = null;
    let lastSets = 0;
    Object.keys(days).forEach((date) => {
      if (date > today) return;
      const n = days[date].sets.filter((s) => s.group === group).length;
      if (n && (lastDate === null || date > lastDate)) {
        lastDate = date;
        lastSets = n;
      }
    });
    if (lastDate === null || diffDays(today, lastDate) > 14) {
      out[group] = { status: 'untrained', daysSince: lastDate ? diffDays(today, lastDate) : null, needed: null };
      return;
    }
    // Most recent soreness rating (0-3) from the last 4 days.
    let soreness = 0;
    for (let i = 0; i <= 3; i += 1) {
      const v = days[addDays(today, -i)]?.soreness?.[group];
      if (v !== undefined && v !== null && v !== '') {
        soreness = Number(v) || 0;
        break;
      }
    }
    const base = BASE_RECOVERY_DAYS[group] || 2;
    const needed = base + (lastSets >= 9 ? 1 : 0) + (soreness >= 2 ? 1 : 0);
    const daysSince = diffDays(today, lastDate);
    const ratio = daysSince / needed;
    let status = ratio < 0.5 ? 'fatigued' : ratio < 1 ? 'recovering' : 'fresh';
    if (soreness >= 3 && status === 'fresh') status = 'recovering';
    out[group] = { status, daysSince, needed, lastSets, soreness };
  });
  return out;
}

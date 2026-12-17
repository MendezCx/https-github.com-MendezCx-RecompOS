import { addDays, weekStart } from './dates';
import { INDIRECT_WEIGHT, MUSCLE_GROUPS, secondaryFor } from '../data/exercises';

// Weekly hard-set counts per muscle group, split into DIRECT sets (the exercise's own group) and INDIRECT sets
// (other groups it also works, at half weight, an estimate). Weeks run Monday to Sunday.
export const GUIDE_MIN = 10;
export const GUIDE_MAX = 20;

export function weeklyMuscle(days, startDate, exercises = []) {
  const end = addDays(startDate, 6);
  const byName = {};
  exercises.forEach((e) => (byName[e.name] = e));
  const out = {};
  const bump = (g, direct, indirect) => {
    if (!out[g]) out[g] = { direct: 0, indirect: 0, total: 0 };
    out[g].direct += direct;
    out[g].indirect += indirect;
    out[g].total = out[g].direct + out[g].indirect;
  };
  Object.keys(days).forEach((date) => {
    if (date < startDate || date > end) return;
    days[date].sets.forEach((s) => {
      if (s.warmup) return; // warm-ups are not hard sets
      const ex = byName[s.exercise] || { name: s.exercise, group: s.group || 'General' };
      const group = s.group || ex.group || 'General';
      bump(group, 1, 0);
      secondaryFor({ ...ex, group }).forEach((g) => bump(g, 0, INDIRECT_WEIGHT));
    });
  });
  return out;
}

export function compareMuscleWeeks(days, today, exercises = []) {
  const thisStart = weekStart(today);
  const prevStart = addDays(thisStart, -7);
  return { thisStart, prevStart, thisWeek: weeklyMuscle(days, thisStart, exercises), prevWeek: weeklyMuscle(days, prevStart, exercises) };
}

// A general hypertrophy guideline (roughly 10 to 20 hard sets a week), not a prescription.
export const bandFor = (total) => (total < GUIDE_MIN ? 'low' : total > GUIDE_MAX ? 'high' : 'ok');

export const fmtSets = (n) => (Math.round(n * 2) / 2).toString();

export { MUSCLE_GROUPS };

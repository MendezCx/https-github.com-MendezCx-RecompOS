import { setScore } from './pr';

// Most recent day BEFORE `beforeDate` on which `exercise` was trained.
export function lastSession(days, exercise, beforeDate) {
  let best = null;
  Object.keys(days).forEach((date) => {
    if (date >= beforeDate) return;
    const sets = days[date].sets.filter((s) => s.exercise === exercise);
    if (sets.length && (best === null || date > best.date)) {
      best = { date, sets: sets.map((s) => ({ weight: Number(s.weight) || 0, reps: Number(s.reps) || 0 })) };
    }
  });
  return best;
}

// Double progression: stay at a weight until every set reaches the top of the rep range, then add load.
export function suggestNext(last, spec, increment = 5) {
  if (!last || !last.sets.length) return null;
  const { repMin = 8, repMax = 12, sets: plannedSets = 3 } = spec || {};
  const topWeight = Math.max(...last.sets.map((s) => s.weight));
  const atTop = last.sets.filter((s) => s.weight === topWeight);
  const needed = Math.min(plannedSets, last.sets.length);
  const allHitMax = atTop.length >= needed && atTop.every((s) => s.reps >= repMax);
  const range = `${repMin}–${repMax}`;

  if (allHitMax) {
    if (topWeight === 0) {
      return { weight: 0, reps: repMin, range, progress: true, reason: `Hit ${repMax} reps on every set. Add weight (belt or dumbbell) and restart at ${repMin}.` };
    }
    return { weight: topWeight + increment, reps: repMin, range, progress: true, reason: `Hit ${repMax} reps on every set last time. Add ${increment} lb and aim for ${repMin}+.` };
  }
  const minReps = Math.min(...atTop.map((s) => s.reps));
  const target = Math.min(repMax, Math.max(repMin, minReps + 1));
  return { weight: topWeight, reps: target, range, progress: false, reason: `Stay at ${topWeight} lb and aim for ${target} reps on every set.` };
}

export const bestScoreByDate = (days, exercise) =>
  Object.keys(days)
    .sort()
    .map((date) => {
      const sets = days[date].sets.filter((s) => s.exercise === exercise);
      if (!sets.length) return null;
      return { date, y: Math.round(Math.max(...sets.map((s) => setScore(Number(s.weight) || 0, Number(s.reps) || 0))) * 10) / 10 };
    })
    .filter(Boolean);

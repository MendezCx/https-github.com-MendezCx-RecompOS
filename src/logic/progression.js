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
// Warm-ups never drive a suggestion, a PR or a best set.
export const workingSets = (sets) => (sets || []).filter((s) => !s.warmup);

export function suggestNext(last, spec, increment = 5, readiness = null) {
  if (!last) return null;
  const working = workingSets(last.sets);
  if (!working.length) return null;
  const { repMin = 8, repMax = 12, sets: plannedSets = 3 } = spec || {};
  const topWeight = Math.max(...working.map((s) => s.weight));
  const atTop = working.filter((s) => s.weight === topWeight);
  const needed = Math.min(plannedSets, working.length);
  const allHitMax = atTop.length >= needed && atTop.every((s) => s.reps >= repMax);
  const range = `${repMin}–${repMax}`;
  // Readiness: a hold stops the jump; the top set's RIR (reps in reserve) says how close to failure you were.
  const grinder = atTop.some((s) => s.rir !== undefined && s.rir !== null && s.rir <= 0);
  if (readiness && readiness.level === 'hold' && allHitMax) {
    return { weight: topWeight, reps: repMin, range, progress: false, hold: true, reason: `Hold ${topWeight} lb today (${readiness.reasons.join(', ')}). Repeat it and aim for ${repMax} reps.` };
  }
  if (allHitMax && grinder) {
    return { weight: topWeight, reps: repMin, range, progress: false, hold: true, reason: `You reached failure on your top set (0 reps in reserve). Stay at ${topWeight} lb and build reps first.` };
  }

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

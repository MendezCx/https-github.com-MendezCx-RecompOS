// Weighted lifts: estimated 1RM (Epley). Bodyweight (0 lbs): reps.
export const setScore = (weight, reps) => (weight > 0 ? weight * (1 + reps / 30) : reps);

// A PR is your HEAVIEST set for this lift. A tie on weight goes to the set with more reps (90 x 8 beats 90 x 7).
// Bodyweight lifts (0 lb) compare by reps. The old estimated-one-rep-max score is still used by the lift-progress
// estimates in lifts.js; it no longer decides PRs.
export function isNewPr(days, exercise, weight, reps, legacyBaseline = 0, excludeId = null, warmup = false) {
  if (warmup) return false; // a warm-up is never a PR
  let best = null;
  Object.values(days).forEach((d) =>
    d.sets.forEach((s) => {
      if (s.exercise !== exercise || s.id === excludeId || s.warmup) return;
      const w = Number(s.weight) || 0;
      const r = Number(s.reps) || 0;
      if (best === null || w > best.w || (w === best.w && r > best.r)) best = { w, r };
    })
  );
  const w = Number(weight) || 0;
  const r = Number(reps) || 0;
  if (best !== null) return w > best.w || (w === best.w && r > best.r);
  // No history for this lift yet: fall back to the old seeded baseline (single-set volume).
  return legacyBaseline > 0 && w * r > legacyBaseline;
}

// Your best set for a lift: the heaviest, ties to more reps (the same rule as a PR). Null if you have never logged it.
export function bestSet(days, exercise) {
  let best = null;
  Object.keys(days)
    .sort()
    .forEach((date) =>
      days[date].sets.forEach((s) => {
        if (s.exercise !== exercise || s.warmup) return;
        const w = Number(s.weight) || 0;
        const r = Number(s.reps) || 0;
        if (!best || w > best.weight || (w === best.weight && r > best.reps)) best = { weight: w, reps: r, date };
      })
    );
  return best;
}

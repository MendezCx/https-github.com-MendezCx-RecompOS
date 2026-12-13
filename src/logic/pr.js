// Weighted lifts: estimated 1RM (Epley). Bodyweight (0 lbs): reps.
export const setScore = (weight, reps) => (weight > 0 ? weight * (1 + reps / 30) : reps);

export function isNewPr(days, exercise, weight, reps, legacyBaseline = 0, excludeId = null) {
  let best = null;
  Object.values(days).forEach((d) =>
    d.sets.forEach((s) => {
      if (s.exercise !== exercise || s.id === excludeId) return;
      const sc = setScore(Number(s.weight) || 0, Number(s.reps) || 0);
      if (best === null || sc > best) best = sc;
    })
  );
  if (best !== null) return setScore(weight, reps) > best + 0.001;
  // No history for this lift yet: fall back to the old seeded baseline (single-set volume).
  return legacyBaseline > 0 && weight * reps > legacyBaseline;
}

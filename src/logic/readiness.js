// Today's readiness from the Check-in (sleep and soreness). Advice only: it never changes a logged number.
// Soreness is stored per muscle group as 0 (none) to 3 (very sore).
export const LOW_SLEEP_HRS = 6;
export const HIGH_SORENESS = 2;

// Returns 'ok', 'caution' or 'hold', with the reasons so the advice can say why.
export function readinessFor({ sleep, soreness = {}, group }) {
  const hrs = Number(sleep);
  const reasons = [];
  if (Number.isFinite(hrs) && hrs > 0 && hrs < LOW_SLEEP_HRS) reasons.push(`slept ${hrs}h`);
  const s = Number(soreness?.[group]) || 0;
  if (s >= HIGH_SORENESS) reasons.push(`${group} is sore`);
  if (reasons.length >= 2) return { level: 'hold', reasons };
  if (reasons.length === 1) return { level: 'caution', reasons };
  return { level: 'ok', reasons: [] };
}

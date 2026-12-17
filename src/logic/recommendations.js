import { deloadAdvice } from './deload';
import { stallInfo, liftNames } from './lifts';
import { readinessFor } from './readiness';
import { weeklySummary } from './weeklySummary';
import { sumMacro } from './macros';

// Rules-based suggestions. Each one carries the reason and the number behind it, so you can check it.
// Suggestions only: nothing here changes a target, a log or a setting.
export function recommendations({ days, today, settings, todayDay }) {
  const out = [];
  const protein = Number(settings?.proteinFloor) || 0;
  const todayProtein = todayDay ? sumMacro(todayDay.meals, 'protein') : 0;
  const todayCal = todayDay ? sumMacro(todayDay.meals, 'calories') : 0;
  const windowEnd = settings?.dayTypes?.[todayDay?.dayType] || null;

  // Protein left today, with the calories still open to fit it.
  if (protein && todayDay && todayProtein < protein) {
    const left = protein - todayProtein;
    const room = windowEnd ? windowEnd.maxCal - todayCal : null;
    out.push({ key: 'protein-left', title: `${left} g protein to your floor`, reason: `You have logged ${todayProtein} g of ${protein} g today${room !== null ? ` with ${Math.max(0, room)} kcal left` : ''}. Check the Macro gap card for foods that fit.` });
  }

  // Deload.
  const d = deloadAdvice(days, today);
  if (d.level === 'consider' || d.level === 'recommended') out.push({ key: 'deload', title: d.level === 'recommended' ? 'Deload week' : 'Consider a lighter week', reason: `${d.reasons.join('; ')}. ${d.text}` });

  // Stalled lifts, one at a time.
  liftNames(days).forEach((n) => {
    const s = stallInfo(days, n);
    if (s.stalled) out.push({ key: `stall-${n}`, title: `${n}: try a small change`, reason: `${s.sessionsSinceBest} sessions since your best (${s.bestDate}). A 2.5 to 5 lb jump, or 1 more rep at the same weight, often gets it moving.` });
  });

  // Readiness today.
  if (todayDay) {
    const groups = [...new Set(todayDay.sets.map((x) => x.group).filter(Boolean))];
    groups.forEach((g) => {
      const r = readinessFor({ sleep: todayDay.sleep, soreness: todayDay.soreness, group: g });
      if (r.level === 'hold') out.push({ key: `ready-${g}`, title: `Go easy on ${g} today`, reason: `${r.reasons.join(', ')}. Hold the weight and keep the reps.` });
    });
  }

  // Muscle groups behind this week (simple: fewer than 3 hard sets so far).
  const w = weeklySummary(days, today);
  if (w.numbers.sessions === 0 && Object.keys(days).length >= 7) out.push({ key: 'no-training', title: 'No training logged this week', reason: 'You have not logged a session in the last 7 days. A short session still counts.' });

  return out.slice(0, 5);
}

import { addDays, diffDays, mean, range, sum } from './dates';
import { weightSeries, trendSeries } from './trend';

export const GOAL_MODES = {
  maintain: { label: 'Maintain', adj: 0 },
  recomp: { label: 'Recomp (slight deficit)', adj: -0.05 },
  cut: { label: 'Cut', adj: -0.15 },
  bulk: { label: 'Lean bulk', adj: 0.08 }
};

export const dayCalories = (day) => sum(day?.meals || [], (m) => m.calories);

// Maintenance estimate = average intake minus the energy implied by the trend-weight change (3500 kcal per lb).
// Today is excluded (it is incomplete). Days with under 800 kcal logged count as "not logged", never as fasting.
export function estimateTdee(days, today, opts = {}) {
  const { windowDays = 28, minSpan = 14, minComplete = 10, minWeighIns = 6 } = opts;
  const end = addDays(today, -1);
  const start = addDays(end, -(windowDays - 1));
  const trend = trendSeries(weightSeries(days)).filter((p) => p.date >= start && p.date <= end);
  const cals = range(start, end).map((d) => dayCalories(days[d])).filter((c) => c >= 800);
  const span = trend.length >= 2 ? diffDays(trend[trend.length - 1].date, trend[0].date) : 0;
  const needComplete = Math.max(minComplete, Math.ceil(0.6 * Math.max(span, minSpan)));
  const progress = { weighIns: trend.length, minWeighIns, span, minSpan, completeDays: cals.length, needComplete };

  if (trend.length < minWeighIns || span < minSpan || cals.length < needComplete) return { ready: false, ...progress };

  const avgIntake = mean(cals);
  const delta = trend[trend.length - 1].trend - trend[0].trend;
  const balance = (delta * 3500) / span; // kcal/day surplus (+) or deficit (-)
  const tdee = Math.min(5000, Math.max(1200, avgIntake - balance));
  return { ready: true, ...progress, tdee: Math.round(tdee), avgIntake: Math.round(avgIntake), ratePerWeek: (delta / span) * 7 };
}

export function recommendTargets(est, settings) {
  const adj = (GOAL_MODES[settings.goalMode] || GOAL_MODES.recomp).adj;
  const target = Math.round((est.tdee * (1 + adj)) / 10) * 10;
  const mids = Object.values(settings.dayTypes).map((d) => (d.minCal + d.maxCal) / 2);
  const curMid = mean(mids);
  const delta = Math.round((target - curMid) / 50) * 50;
  return { target, curMid: Math.round(curMid), delta, action: Math.abs(delta) < 100 ? 'hold' : delta > 0 ? 'raise' : 'lower' };
}

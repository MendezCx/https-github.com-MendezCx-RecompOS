import { addDays, mean, range, sum } from './dates';
import { weightSeries, trendSeries } from './trend';
import { averageSteps } from './steps';

const proteinOf = (d) => sum(d.meals, (m) => m.protein);
const calOf = (d) => sum(d.meals, (m) => m.calories);
const volOf = (d) => sum(d.sets, (s) => s.volume);

// Rolling last-7-days vs the 7 days before, all computed locally.
export function weeklyReport(days, today, settings) {
  const from = addDays(today, -6);
  const prevFrom = addDays(today, -13);
  const prevTo = addDays(today, -7);
  const pick = (a, b) => range(a, b).map((d) => days[d]).filter(Boolean);
  const cur = pick(from, today);
  const prev = pick(prevFrom, prevTo);

  const loggedCur = cur.filter((d) => d.meals.length);
  const avgProtein = loggedCur.length ? Math.round(mean(loggedCur.map(proteinOf))) : null;
  const completeCur = loggedCur.filter((d) => calOf(d) >= 800);
  const avgCalories = completeCur.length ? Math.round(mean(completeCur.map(calOf))) : null;

  const volCur = sum(cur, volOf);
  const volPrev = sum(prev, volOf);
  const volumeChangePct = volPrev > 0 ? ((volCur - volPrev) / volPrev) * 100 : null;
  const sessions = cur.filter((d) => d.sets.length > 0).length;
  const planned = Number(settings.plannedSessions) || 0;

  const trend = trendSeries(weightSeries(days));
  const endPt = [...trend].reverse().find((p) => p.date <= today);
  const startPt = [...trend].reverse().find((p) => p.date <= addDays(today, -7));
  const trendDelta = endPt && startPt ? endPt.trend - startPt.trend : null;

  const sleepVals = cur.map((d) => Number(d.sleep)).filter((n) => n > 0);
  const avgSleep = sleepVals.length ? mean(sleepVals) : null;

  const working = [];
  const focus = [];
  if (planned && sessions >= planned) working.push(`Training consistency: ${sessions} of ${planned} planned sessions`);
  if (avgProtein !== null && avgProtein >= settings.proteinFloor * 0.95) working.push(`Protein averaged ${avgProtein}g (floor ${settings.proteinFloor}g)`);
  if (volumeChangePct !== null && volumeChangePct > 0) working.push(`Training volume up ${volumeChangePct.toFixed(1)}% on last week`);
  if (planned && sessions < planned) focus.push(`${planned - sessions} more session${planned - sessions === 1 ? '' : 's'} to hit your plan`);
  if (avgProtein !== null && avgProtein < settings.proteinFloor * 0.9) focus.push(`Protein averaged ${avgProtein}g, about ${settings.proteinFloor - avgProtein}g under your floor`);
  if (loggedCur.length < 5) focus.push(`Only ${loggedCur.length} of 7 days logged, so trends are less reliable`);
  if (avgSleep !== null && avgSleep < 7) focus.push(`Sleep averaged ${avgSleep.toFixed(1)}h`);
  if (!working.length) working.push('Keep logging. A few more days of data will show what is working.');
  if (!focus.length) focus.push('No flags this week. Hold your current plan.');

  const avgSteps = averageSteps(days, today, 7);

  return { avgProtein, avgCalories, avgSteps, volCur, volPrev, volumeChangePct, sessions, planned, trendDelta, avgSleep, loggedDays: loggedCur.length, working, focus };
}

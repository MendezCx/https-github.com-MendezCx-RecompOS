import { addDays, mean, range, sum } from './dates';
import { weightSeries, trendSeries, weeklyRate } from './trend';
import { siteSummary } from './measures';
import { liftNames, liftTrend, stallInfo } from './lifts';

// The weekly recomposition review. It READS the last four weeks and describes what the signals say; it never
// changes a target. A recomp is slow and noisy, so it reports "not enough data" instead of guessing.
export const WINDOW_DAYS = 28;
const FLAT_LB_PER_WEEK = 0.25;
const FLAT_INCHES = 0.25;
const MIN_COMPLETE_KCAL = 800; // below this a day counts as not logged, not as fasting (same rule as adaptive calories)

const proteinOf = (d) => sum(d.meals, (m) => m.protein);
const calOf = (d) => sum(d.meals, (m) => m.calories);
const pct = (n, d) => (d > 0 ? Math.round((n / d) * 100) : null);
const median = (arr) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const sign = (n, d = 1) => `${n > 0 ? '+' : n < 0 ? '-' : ''}${Math.abs(n).toFixed(d)}`;

export function recompReview(days, today, settings, exercises = []) {
  const from = addDays(today, -(WINDOW_DAYS - 1));
  const dates = range(from, today);
  const inWin = dates.map((d) => days[d]).filter(Boolean);

  // ---------------- data completeness
  const loggedDays = inWin.filter((d) => proteinOf(d) > 0).length;
  const series = weightSeries(days).filter((p) => p.date <= today && p.date >= addDays(from, -7));
  const weighIns = series.filter((p) => p.date >= from).length;
  const level = loggedDays >= 20 ? 'good' : loggedDays >= 12 ? 'ok' : 'low';
  const completeness = {
    loggedDays,
    weighIns,
    level,
    note:
      level === 'good'
        ? `${loggedDays} of ${WINDOW_DAYS} days logged, enough to read the trend.`
        : level === 'ok'
          ? `${loggedDays} of ${WINDOW_DAYS} days logged. A rough read; more logged days make it firmer.`
          : `Only ${loggedDays} of ${WINDOW_DAYS} days logged. Too little to read a recomp.`
  };

  // ---------------- weight
  const trend = trendSeries(series);
  const rate = trend.length >= 4 ? weeklyRate(trend, WINDOW_DAYS) : null;
  const latestTrend = trend.length ? trend[trend.length - 1].trend : null;
  let weight;
  if (rate === null) weight = { state: 'unknown', rate: null, text: weighIns < 4 ? 'Weigh in a few times a week to see a trend.' : 'Not enough spread between weigh-ins yet.' };
  else {
    const fast = latestTrend ? rate <= -0.01 * latestTrend : false; // losing more than 1% of bodyweight a week
    const state = rate >= FLAT_LB_PER_WEEK ? 'up' : rate <= -FLAT_LB_PER_WEEK ? (fast ? 'fast-down' : 'down') : 'flat';
    weight = { state, rate: Math.round(rate * 100) / 100, text: `Trend weight ${sign(rate, 2)} lb/week over ${WINDOW_DAYS} days.` };
  }

  // ---------------- waist
  const w = siteSummary(days, 'waist', today);
  let waist;
  if (w.change4w === null) waist = { state: 'unknown', change: null, text: w.count ? 'Need two waist readings at least two weeks apart.' : 'No waist measurements yet.' };
  else {
    const state = w.change4w <= -FLAT_INCHES ? 'down' : w.change4w >= FLAT_INCHES ? 'up' : 'flat';
    waist = { state, change: w.change4w, text: `Waist ${sign(w.change4w, 1)} in over about four weeks.` };
  }

  // ---------------- strength (estimated 1RM per lift, last six weeks)
  const names = liftNames(days);
  const trends = names.map((n) => ({ name: n, ...liftTrend(days, n, today) })).filter((t) => t.changePct !== null);
  const up = trends.filter((t) => t.changePct >= 1).length;
  const down = trends.filter((t) => t.changePct <= -2).length;
  const med = median(trends.map((t) => t.changePct));
  let strength;
  if (trends.length < 2) strength = { state: 'unknown', lifts: trends.length, up, down, medianPct: med, text: 'Train a few lifts at least three times to see strength change.' };
  else {
    const state = up / trends.length >= 0.5 && down / trends.length < 0.34 ? 'up' : down / trends.length >= 0.5 ? 'down' : 'flat';
    strength = { state, lifts: trends.length, up, down, medianPct: Math.round(med * 10) / 10, text: `${up} of ${trends.length} tracked lifts improved their estimated max (median ${sign(med, 1)}%).` };
  }

  // ---------------- nutrition
  const floor = Number(settings.proteinFloor) || 0;
  const loggedProtein = inWin.filter((d) => proteinOf(d) > 0);
  const avgProtein = loggedProtein.length ? Math.round(mean(loggedProtein.map(proteinOf))) : null;
  const proteinHitPct = floor > 0 ? pct(loggedProtein.filter((d) => proteinOf(d) >= floor * 0.95).length, loggedProtein.length) : null;
  const protein = {
    avg: avgProtein,
    hitPct: proteinHitPct,
    state: proteinHitPct === null ? 'unknown' : proteinHitPct >= 70 ? 'good' : proteinHitPct >= 40 ? 'ok' : 'low',
    text: avgProtein === null ? 'No protein logged.' : `Protein averaged ${avgProtein}g; reached your floor on ${proteinHitPct}% of logged days.`
  };
  const complete = inWin.filter((d) => calOf(d) >= MIN_COMPLETE_KCAL);
  const names0 = Object.keys(settings.dayTypes || {});
  const inRange = complete.filter((d) => {
    const win = (settings.dayTypes || {})[d.dayType] || (settings.dayTypes || {})[names0[0]];
    if (!win) return false;
    const c = calOf(d);
    return c >= win.minCal - 100 && c <= win.maxCal + 100;
  }).length;
  const calHitPct = pct(inRange, complete.length);
  const calories = {
    avg: complete.length ? Math.round(mean(complete.map(calOf))) : null,
    hitPct: calHitPct,
    state: calHitPct === null ? 'unknown' : calHitPct >= 70 ? 'good' : calHitPct >= 40 ? 'ok' : 'low',
    text: calHitPct === null ? 'No complete calorie days logged.' : `Calories landed in your range on ${calHitPct}% of complete days.`
  };

  // ---------------- training
  const sessionDays = inWin.filter((d) => d.sets.length > 0).length;
  const perWeek = Math.round((sessionDays / (WINDOW_DAYS / 7)) * 10) / 10;
  const planned = Number(settings.plannedSessions) || 0;
  const training = {
    perWeek,
    planned,
    state: !planned ? 'unknown' : perWeek >= planned * 0.85 ? 'good' : 'low',
    text: planned ? `${perWeek} sessions a week against ${planned} planned.` : `${perWeek} sessions a week.`
  };

  // ---------------- verdict
  const W = weight.state;
  const Wa = waist.state;
  const S = strength.state;
  const have = [W, Wa, S].filter((x) => x !== 'unknown').length;
  let verdict;
  if (level === 'low' || have === 0) {
    verdict = { key: 'not-enough-data', tone: 'neutral', title: 'Not enough data yet', detail: 'Log meals most days, weigh in a few times a week, measure your waist every week or two and keep logging lifts. A recomp shows up over weeks, not days.' };
  } else if (W === 'fast-down' && S === 'down') {
    verdict = { key: 'losing-muscle-risk', tone: 'warn', title: 'Losing weight fast while strength drops', detail: 'Weight is falling quickly and your lifts are going down. That pattern can mean muscle is being lost. Consider eating a little more and keeping protein up.' };
  } else if ((W === 'flat' || W === 'down') && Wa !== 'up' && S !== 'down' && (Wa === 'down' || S === 'up')) {
    verdict = { key: 'recomp-working', tone: 'good', title: 'Recomp signs are positive', detail: `Weight is ${W === 'flat' ? 'steady' : 'drifting down slowly'}${Wa === 'down' ? ', your waist is shrinking' : ''}${S === 'up' ? ', and your lifts are getting stronger' : ''}. That is the pattern you want.` };
  } else if (W === 'up' && Wa === 'up' && S !== 'up') {
    verdict = { key: 'gaining-fat', tone: 'warn', title: 'Weight and waist are rising', detail: 'Both are going up without a clear strength gain. If that is not the plan, a small calorie reduction would bring it back.' };
  } else if (W === 'up' && S === 'up' && Wa !== 'up') {
    verdict = { key: 'lean-gain', tone: 'good', title: 'Gaining with strength and a steady waist', detail: 'Weight is up, lifts are up and the waist is not. That looks like lean gain.' };
  } else if (W === 'flat' && Wa !== 'down' && S !== 'up' && have >= 2) {
    verdict = { key: 'plateau', tone: 'neutral', title: 'Everything is steady', detail: 'Weight, waist and strength are all about flat. Nothing is wrong, but nothing is moving. If you want change, adjust calories, training or both.' };
  } else {
    verdict = { key: 'mixed', tone: 'neutral', title: 'Mixed signals', detail: 'The signals do not point one way yet. Keep logging; trends firm up after a few more weeks.' };
  }
  if (verdict.key !== 'not-enough-data' && have < 2) verdict.detail += ' This is based on one signal; adding waist measurements and lift logs makes it much more reliable.';

  // ---------------- what to do next (at most three, most useful first)
  const next = [];
  if (protein.state === 'low') next.push(`Protein reached your floor on only ${protein.hitPct}% of logged days. Closing that gap is the cheapest lever you have.`);
  if (calories.state === 'low') next.push(`Calories were in range on only ${calories.hitPct}% of complete days. A steadier intake makes the trend easier to read.`);
  if (training.state === 'low') next.push(`You trained ${training.perWeek} times a week against ${training.planned} planned.`);
  const stalled = names.map((n) => ({ n, s: stallInfo(days, n) })).filter((x) => x.s.stalled).sort((a, b) => b.s.sessionsSinceBest - a.s.sessionsSinceBest);
  if (stalled.length) next.push(`${stalled[0].n} has not beaten its best in ${stalled[0].s.sessionsSinceBest} sessions. Try a small load or rep change, or a lighter week.`);
  if (waist.state === 'unknown') next.push('Measure your waist every week or two. On a recomp the scale can sit still while your waist changes.');
  if (completeness.level !== 'good' && next.length < 3) next.push('Log more days. The more complete the four weeks, the firmer the read.');

  return { windowDays: WINDOW_DAYS, completeness, signals: { weight, waist, strength, protein, calories, training }, verdict, next: next.slice(0, 3) };
}

import { addDays, mean, range } from './dates';
import { setScore } from './pr';
import { dayCalories } from './tdee';

const logged = (d) => d && d.meals.length > 0;

// Optional, transparent weekly summary. Missing data is skipped, never counted as failure.
export function recompScore(days, today, settings) {
  const from = addDays(today, -6);
  const prevFrom = addDays(today, -13);
  const prevTo = addDays(today, -7);
  const week = range(from, today).map((d) => ({ date: d, day: days[d] }));
  const loggedDays = week.filter((x) => logged(x.day));
  const metrics = [];

  if (loggedDays.length) {
    const hit = loggedDays.filter((x) => x.day.meals.reduce((a, m) => a + (Number(m.protein) || 0), 0) >= settings.proteinFloor).length;
    metrics.push({ key: 'protein', label: 'Protein adherence', value: hit / loggedDays.length, detail: `${hit} of ${loggedDays.length} logged days hit ${settings.proteinFloor}g` });
  }

  const complete = loggedDays.filter((x) => dayCalories(x.day) >= 800);
  if (complete.length) {
    const ok = complete.filter((x) => {
      const win = settings.dayTypes[x.day.dayType];
      if (!win) return false;
      const c = dayCalories(x.day);
      return c >= win.minCal - 200 && c <= win.maxCal + 100;
    }).length;
    metrics.push({ key: 'calories', label: 'Calorie adherence', value: ok / complete.length, detail: `${ok} of ${complete.length} days near your range` });
  }

  const planned = Number(settings.plannedSessions) || 0;
  // Zero sessions only counts if you logged *something* that week; an empty week is "no data", not failure.
  const anyData = week.some((x) => x.day && (x.day.meals.length || x.day.sets.length));
  if (planned > 0 && anyData) {
    const sessions = week.filter((x) => x.day && x.day.sets.length > 0).length;
    metrics.push({ key: 'training', label: 'Training consistency', value: Math.min(1, sessions / planned), detail: `${sessions} of ${planned} planned sessions` });
  }

  const sleepDays = week.filter((x) => x.day && x.day.sleep !== '' && x.day.sleep !== undefined && Number(x.day.sleep) > 0);
  if (sleepDays.length) {
    const ok = sleepDays.filter((x) => Number(x.day.sleep) >= 7).length;
    metrics.push({ key: 'recovery', label: 'Recovery habits', value: ok / sleepDays.length, detail: `${ok} of ${sleepDays.length} nights with 7h+` });
  }

  const bestBy = (a, b) => {
    const m = {};
    range(a, b).forEach((d) => (days[d]?.sets || []).forEach((s) => {
      const sc = setScore(Number(s.weight) || 0, Number(s.reps) || 0);
      if (m[s.exercise] === undefined || sc > m[s.exercise]) m[s.exercise] = sc;
    }));
    return m;
  };
  const thisBest = bestBy(from, today);
  const prevBest = bestBy(prevFrom, prevTo);
  const shared = Object.keys(thisBest).filter((k) => prevBest[k] !== undefined);
  if (shared.length) {
    const up = shared.filter((k) => thisBest[k] >= prevBest[k] - 0.001).length;
    metrics.push({ key: 'strength', label: 'Strength progression', value: up / shared.length, detail: `${up} of ${shared.length} lifts held or improved` });
  }

  return { metrics, overall: metrics.length ? mean(metrics.map((m) => m.value)) : null };
}

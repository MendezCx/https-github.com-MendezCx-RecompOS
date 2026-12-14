import { diffDays } from './dates';
import { trendSeries, weightSeries } from './trend';

// The numbers on your sheet's Dashboard, kept going inside the app: your starting point (from before the app) plus
// everything logged since.
const sum = (arr, f) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);

export function lifetimeStats(store, today) {
  const { settings, days } = store;
  const logged = Object.keys(days).filter((d) => d <= today);
  const sessionDays = logged.filter((d) => days[d].sets.length > 0);
  const sessions = (Number(settings.baseSessions) || 0) + sessionDays.length;
  const twoADay = (Number(settings.baseTwoADay) || 0) + sessionDays.filter((d) => days[d].dayType === 'Two-a-Day').length;
  const sets = (Number(settings.baseSets) || 0) + sum(logged, (d) => days[d].sets.length);
  const vol = (Number(settings.baseVol) || 0) + sum(logged, (d) => sum(days[d].sets, (s) => s.volume));

  const trend = trendSeries(weightSeries(days).filter((p) => p.date <= today));
  const current = trend.length ? Math.round(trend[trend.length - 1].trend * 10) / 10 : null;
  const start = Number(settings.startWeight) > 0 ? Number(settings.startWeight) : null;
  const weeks = settings.startDate && diffDays(today, settings.startDate) > 0 ? Math.max(1, Math.round(diffDays(today, settings.startDate) / 7)) : null;

  return {
    sessions,
    weeks,
    avgSessionVol: sessions ? vol / sessions : null,
    avgSetsPerSession: sessions ? sets / sessions : null,
    avgVolPerSet: sets ? vol / sets : null,
    twoADay,
    twoADayPct: sessions ? twoADay / sessions : null,
    startWeight: start,
    currentWeight: current,
    netChange: start !== null && current !== null ? Math.round((current - start) * 10) / 10 : null
  };
}

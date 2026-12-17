import { addDays } from './dates';
import { liftNames, stallInfo } from './lifts';
import { readinessFor } from './readiness';

// Deload advice: a local rule, with reasons. It never changes a target or a log.
export const WINDOW_DAYS = 14;
export const MIN_SESSIONS = 3;

// A session counts when it has working sets in the window.
export function recentSessions(days, today) {
  const from = addDays(today, -(WINDOW_DAYS - 1));
  return Object.keys(days)
    .filter((d) => d >= from && d <= today && days[d].sets.some((s) => !s.warmup))
    .sort();
}

/**
 * level: 'none' (not enough data) | 'ok' | 'consider' | 'recommended'
 */
export function deloadAdvice(days, today) {
  const sessions = recentSessions(days, today);
  if (sessions.length < MIN_SESSIONS) {
    return { level: 'none', reasons: [], sessions: sessions.length, text: 'Train a few sessions in the last two weeks to get a deload check.' };
  }
  const stalled = liftNames(days)
    .map((n) => ({ n, s: stallInfo(days, n) }))
    .filter((x) => x.s.stalled);
  const last5 = sessions.slice(-5);
  const rough = last5.filter((d) => {
    const day = days[d];
    const groups = [...new Set(day.sets.map((s) => s.group).filter(Boolean))];
    return groups.some((g) => readinessFor({ sleep: day.sleep, soreness: day.soreness, group: g }).level === 'hold');
  }).length;

  const reasons = [];
  if (stalled.length) reasons.push(`${stalled.length} lift${stalled.length === 1 ? '' : 's'} stalled: ${stalled.slice(0, 3).map((x) => x.n).join(', ')}`);
  if (rough) reasons.push(`${rough} of your last ${last5.length} sessions had poor sleep or sore muscles`);

  let level = 'ok';
  if (stalled.length >= 3 && rough >= 3) level = 'recommended';
  else if (stalled.length >= 2 || rough >= 2) level = 'consider';

  const text = {
    ok: 'No deload needed by these checks.',
    consider: 'Consider a lighter week: cut sets by about a third and keep the weights.',
    recommended: 'A deload week looks sensible: about half the sets at the same weights for one week.'
  }[level];
  return { level, reasons, sessions: sessions.length, text };
}

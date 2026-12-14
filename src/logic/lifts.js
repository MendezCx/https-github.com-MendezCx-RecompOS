import { setScore } from './pr';
import { addDays } from './dates';

// Per-lift history, records and progression. Everything is derived from the logged sets; nothing is stored.
// "e1RM" is an ESTIMATED one-rep max (Epley). It gets unreliable above ~12 reps, so higher-rep sets are
// never turned into an estimate; they still count for volume and for rep-range bests.
export const MAX_ESTIMATE_REPS = 12;
export const REP_BUCKETS = [
  { key: '1-3', label: '1–3 reps', min: 1, max: 3 },
  { key: '4-6', label: '4–6 reps', min: 4, max: 6 },
  { key: '7-10', label: '7–10 reps', min: 7, max: 10 },
  { key: '11-15', label: '11–15 reps', min: 11, max: 15 }
];

const num = (v) => Number(v) || 0;
const r1 = (x) => Math.round(x * 10) / 10;

export const e1rm = (weight, reps) => {
  const w = num(weight);
  const r = num(reps);
  if (r < 1 || r > MAX_ESTIMATE_REPS) return null;
  return w > 0 ? r1(w * (1 + r / 30)) : r; // bodyweight: reps
};

// Every exercise you have logged, most recently trained first.
export function liftNames(days) {
  const last = {};
  Object.keys(days).forEach((date) =>
    days[date].sets.forEach((s) => {
      if (s.exercise && (!last[s.exercise] || date > last[s.exercise])) last[s.exercise] = date;
    })
  );
  return Object.keys(last).sort((a, b) => (last[b] === last[a] ? a.localeCompare(b) : last[b].localeCompare(last[a])));
}

export function liftSessions(days, exercise) {
  return Object.keys(days)
    .sort()
    .map((date) => {
      const sets = days[date].sets.filter((s) => s.exercise === exercise).map((s) => ({ weight: num(s.weight), reps: num(s.reps) }));
      if (!sets.length) return null;
      const est = sets.map((s) => e1rm(s.weight, s.reps)).filter((v) => v !== null);
      const top = sets.reduce((b, s) => (s.weight > b.weight || (s.weight === b.weight && s.reps > b.reps) ? s : b), sets[0]);
      return {
        date,
        sets,
        top,
        e1rm: est.length ? Math.max(...est) : null,
        volume: r1(sets.reduce((a, s) => a + s.weight * s.reps, 0))
      };
    })
    .filter(Boolean);
}

// Your real best set in each rep range (heaviest weight; ties go to more reps, then the earlier date). Not an estimate.
export function repRangeBests(days, exercise) {
  const out = {};
  REP_BUCKETS.forEach((b) => (out[b.key] = null));
  Object.keys(days)
    .sort()
    .forEach((date) =>
      days[date].sets.forEach((s) => {
        if (s.exercise !== exercise) return;
        const w = num(s.weight);
        const r = num(s.reps);
        const b = REP_BUCKETS.find((x) => r >= x.min && r <= x.max);
        if (!b) return;
        const cur = out[b.key];
        if (!cur || w > cur.weight || (w === cur.weight && r > cur.reps)) out[b.key] = { weight: w, reps: r, date };
      })
    );
  return out;
}

// Chronological list of records using the SAME rule as the in-workout PR trophy (setScore).
// The first time you log a lift only sets the baseline; it is not announced as a record.
export function prEvents(days, sinceDate = null) {
  const best = {};
  const events = [];
  Object.keys(days)
    .sort()
    .forEach((date) => {
      const todays = {};
      days[date].sets.forEach((s) => {
        if (!s.exercise) return;
        const sc = setScore(num(s.weight), num(s.reps));
        const cur = todays[s.exercise];
        if (!cur || sc > cur.sc) todays[s.exercise] = { sc, weight: num(s.weight), reps: num(s.reps) };
      });
      Object.entries(todays).forEach(([exercise, t]) => {
        const prev = best[exercise];
        if (prev !== undefined && t.sc > prev + 0.001 && (sinceDate === null || date >= sinceDate)) {
          events.push({ date, exercise, weight: t.weight, reps: t.reps, score: r1(t.sc), previous: r1(prev) });
        }
        if (prev === undefined || t.sc > prev) best[exercise] = t.sc;
      });
    });
  return events;
}

// Estimated strength change for one lift over the recent window: first vs last session that has an estimate.
export function liftTrend(days, exercise, today, windowDays = 42) {
  const from = addDays(today, -windowDays);
  const pts = liftSessions(days, exercise).filter((s) => s.date >= from && s.date <= today && s.e1rm !== null);
  if (pts.length < 3) return { sessions: pts.length, changePct: null, first: pts[0] || null, last: pts[pts.length - 1] || null };
  const first = pts[0];
  const last = pts[pts.length - 1];
  const changePct = first.e1rm > 0 ? r1(((last.e1rm - first.e1rm) / first.e1rm) * 100) : null;
  return { sessions: pts.length, changePct, first, last };
}

// A lift is "stalled" when you have trained it several times since your best estimate and not beaten it.
export function stallInfo(days, exercise, minSessions = 4) {
  const pts = liftSessions(days, exercise).filter((s) => s.e1rm !== null);
  if (pts.length < minSessions + 1) return { stalled: false, sessionsSinceBest: 0, bestDate: null };
  let bestIdx = 0;
  pts.forEach((p, i) => {
    if (p.e1rm > pts[bestIdx].e1rm + 0.001) bestIdx = i;
  });
  const since = pts.length - 1 - bestIdx;
  return { stalled: since >= minSessions, sessionsSinceBest: since, bestDate: pts[bestIdx].date };
}

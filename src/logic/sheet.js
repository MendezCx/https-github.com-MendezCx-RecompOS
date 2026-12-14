import { cumulativeVolAsOf } from '../derived';
import { MUSCLE_GROUPS } from '../data/exercises';
import { setScore } from './pr';
import { liftSessions } from './lifts';
import { shortDate } from './dates';
import { BODY_KEYS, emptyDay } from '../storage';

// Everything that goes between the app and YOUR Google Sheet (Daily_Log, Lift_Details). Each cell format below was
// checked against the real workbook: column order, "Single-Session" / "2-a-Day" spellings, per-exercise set numbers,
// the "Total (date)" row and the benchmarks table. All pure functions of your data.

const SHEET_DAY_TYPES = { 'Single Session': 'Single-Session', 'Two-a-Day': '2-a-Day' };
export const sheetDayType = (t) => SHEET_DAY_TYPES[t] || t || '';

// A tab or line break inside a cell would shift every column after it when pasted.
const clean = (v) => String(v ?? '').replace(/[\t\r\n]+/g, ' ').trim();
const sum = (arr, f) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);
const fmt1 = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const int = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 });
// A date you never logged has no record yet: treat it as an empty day (the app does the same everywhere else).
const dayOf = (store, d) => store.days[d] || emptyDay();
const tabs = (rows) => rows.map((r) => r.map(clean).join('\t')).join('\n');

export const hasContent = (d) =>
  !!d && (d.meals.length > 0 || d.sets.length > 0 || !!d.weight || !!d.waist || !!d.sleep || Number(d.steps) > 0 || BODY_KEYS.some((k) => d.body?.[k]));

// ---------------------------------------------------------------- Daily_Log
// Date, Day_Type, Split_Focus, Total_Sets, Session_Vol_lbs, Cumulative_Vol_lbs, Calories, Protein_g, Target_Cal_Range,
// Protein_Floor_Check, Weight_lbs, Steps, Notes
export function dailyLogCells(date, day, store) {
  const { settings, days } = store;
  const calories = sum(day.meals, (m) => m.calories);
  const protein = sum(day.meals, (m) => m.protein);
  const sets = day.sets.length;
  const vol = sum(day.sets, (s) => s.volume);
  const names = Object.keys(settings.dayTypes);
  const win = settings.dayTypes[day.dayType] || settings.dayTypes[names[0]];
  const floor = Number(settings.proteinFloor) || 0;
  const type = sheetDayType(day.dayType);
  const notes = `${type} ${day.splitFocus} (${sets} sets, ${vol.toFixed(1)} lbs); ${protein}g protein / ${calories} kcal (${day.meals.map((m) => m.name).join(', ')})`;
  return [
    date, type, day.splitFocus, sets, vol.toFixed(1), cumulativeVolAsOf(settings, days, date).toFixed(1), calories, protein,
    `${int(win.minCal)} - ${int(win.maxCal)}`, protein >= floor ? `HIT (${floor}g+)` : 'IN PROGRESS', day.weight, Number(day.steps) > 0 ? day.steps : '', notes
  ];
}

export const dailyLogText = (dates, store) => tabs(dates.map((d) => dailyLogCells(d, dayOf(store, d), store)));

// ---------------------------------------------------------------- Lift_Details set log
// Date, Exercise Name, Category, Set #, Weight (lbs), Reps, Volume (lbs), Notes
// Sets are grouped by exercise (first appearance first) and numbered 1, 2, 3 within each exercise, like your sheet.
export function setCells(date, day, { totalRow = true } = {}) {
  const order = [];
  const byEx = {};
  day.sets.forEach((s) => {
    if (!byEx[s.exercise]) {
      byEx[s.exercise] = [];
      order.push(s.exercise);
    }
    byEx[s.exercise].push(s);
  });
  const rows = [];
  order.forEach((ex) => byEx[ex].forEach((s, i) => rows.push([date, s.exercise, s.group, i + 1, s.weight, s.reps, s.volume, s.note || ''])));
  if (totalRow && day.sets.length) {
    const n = day.sets.length;
    const vol = sum(day.sets, (s) => s.volume);
    rows.push([`Total (${date})`, `${n} Sets`, 'Daily Sets Logged', n, '-', sum(day.sets, (s) => s.reps), vol, `${fmt1(vol)} lbs total volume across ${n} sets`]);
  }
  return rows;
}

export const setRowsText = (dates, store, opts) => tabs(dates.flatMap((d) => setCells(d, dayOf(store, d), opts)));
export const setCount = (dates, store) => dates.reduce((a, d) => a + dayOf(store, d).sets.length, 0);

// ---------------------------------------------------------------- "what have I not pasted yet?"
// `through` is the last date your sheet already has ('' = nothing yet). Future dates are never included.
export const pendingDaily = (store, through, today) =>
  Object.keys(store.days).filter((d) => d <= today && (!through || d > through) && hasContent(store.days[d])).sort();
export const pendingSets = (store, through, today) =>
  Object.keys(store.days).filter((d) => d <= today && (!through || d > through) && store.days[d].sets.length > 0).sort();

// ---------------------------------------------------------------- Exercise benchmarks table
// Exercise Name, Category, Peak Performance / Top Set, First Hit Date, Best Single-Set Vol, Starting / Baseline Set, Key Progress Notes
const lbs = (w, r) => (w > 0 ? `${w} lbs x ${r} ${r === 1 ? 'rep' : 'reps'}` : `BW x ${r} ${r === 1 ? 'rep' : 'reps'}`);

export function benchmarkCells(days) {
  const byEx = {};
  Object.keys(days)
    .sort()
    .forEach((date) =>
      days[date].sets.forEach((s) => {
        if (!s.exercise) return;
        (byEx[s.exercise] = byEx[s.exercise] || []).push({ date, w: Number(s.weight) || 0, r: Number(s.reps) || 0, group: s.group });
      })
    );
  const rows = Object.keys(byEx).map((name) => {
    const sets = byEx[name];
    const peak = sets.reduce((b, s) => (setScore(s.w, s.r) > setScore(b.w, b.r) + 1e-9 ? s : b), sets[0]); // earliest wins a tie
    const weighted = sets.filter((s) => s.w > 0);
    const bestVol = weighted.length ? weighted.reduce((b, s) => (s.w * s.r > b.w * b.r ? s : b), weighted[0]) : null;
    const first = sets[0];
    const sessions = liftSessions(days, name);
    const est = sessions.filter((x) => x.e1rm !== null);
    let note = `${sessions.length} session${sessions.length === 1 ? '' : 's'} logged`;
    if (est.length >= 2) {
      const a = est[0].e1rm;
      const b = est[est.length - 1].e1rm;
      const pct = a > 0 ? Math.round(((b - a) / a) * 1000) / 10 : 0;
      note = `${sessions.length} sessions; est. max ${a} to ${b} lb (${pct > 0 ? '+' : ''}${pct}%)`;
    }
    return {
      name,
      group: sets[sets.length - 1].group,
      cells: [
        name,
        sets[sets.length - 1].group,
        lbs(peak.w, peak.r),
        peak.date,
        bestVol ? `${int(bestVol.w * bestVol.r)} lbs (${bestVol.w} x ${bestVol.r} on ${shortDate(bestVol.date)})` : '-',
        lbs(first.w, first.r),
        note
      ]
    };
  });
  const rank = (g) => {
    const i = MUSCLE_GROUPS.indexOf(g);
    return i === -1 ? 99 : i;
  };
  return rows.sort((a, b) => rank(a.group) - rank(b.group) || a.name.localeCompare(b.name)).map((x) => x.cells);
}

export const benchmarkText = (days) => tabs(benchmarkCells(days));

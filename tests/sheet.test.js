import { describe, it, expect } from 'vitest';
import { normalizeStore, emptyDay, buildBackupJSON, parseBackupJSON } from '../src/storage';
import { EXERCISE_LIBRARY, MUSCLE_GROUPS, secondaryFor, allExercises } from '../src/data/exercises';
import {
  sheetDayType, hasContent, dailyLogCells, dailyLogText, setCells, setRowsText, setCount, pendingDaily, pendingSets, benchmarkCells, benchmarkText
} from '../src/logic/sheet';
import { lifetimeStats } from '../src/logic/lifetime';

const D = (o = {}) => ({ ...emptyDay(), ...o });
const store = (days = {}, settings = {}) => normalizeStore({ days, settings });
let n = 0;
const S = (exercise, group, weight, reps, note) => ({ id: `s${++n}`, exercise, group, weight, reps, volume: weight * reps, ...(note ? { note } : {}) });

// ---- the REAL sets from the user's sheet (Lift_Details > WORKOUT SET LOG), in the order they appear there
const dec10 = () => [
  S('Hip Adductor', 'Legs', 50, 15), S('Hip Adductor', 'Legs', 65, 15), S('Hip Adductor', 'Legs', 80, 12),
  S('Hip Abductor', 'Legs', 50, 15), S('Hip Abductor', 'Legs', 65, 15), S('Hip Abductor', 'Legs', 80, 12),
  S('Incline Bench Dumbbell Curls', 'Arms / Grip', 20, 10, 'still really sore'),
  S('Leg Extension', 'Legs', 50, 15), S('Leg Extension', 'Legs', 65, 15), S('Leg Extension', 'Legs', 80, 10),
  S('Leg Curl', 'Legs', 50, 15), S('Leg Curl', 'Legs', 65, 15), S('Leg Curl', 'Legs', 80, 12),
  S('Hanging Leg Raises', 'Core / Abs', 0, 15, 'Bodyweight'), S('Hanging Leg Raises', 'Core / Abs', 0, 15, 'Bodyweight'), S('Hanging Leg Raises', 'Core / Abs', 0, 12, 'Bodyweight'),
  S('Cable Abs Crunches', 'Core / Abs', 55, 18), S('Cable Abs Crunches', 'Core / Abs', 65, 16), S('Cable Abs Crunches', 'Core / Abs', 80, 14)
];
const dec11 = () => [
  S('Bench Press', 'Chest', 45, 10), S('Bench Press', 'Chest', 75, 8), S('Bench Press', 'Chest', 135, 1),
  S('Overhead Triceps Rope Extension', 'Arms / Grip', 40, 18), S('Overhead Triceps Rope Extension', 'Arms / Grip', 55, 12), S('Overhead Triceps Rope Extension', 'Arms / Grip', 60, 10),
  S('Cable Lateral Raises', 'Shoulders', 10, 16), S('Cable Lateral Raises', 'Shoulders', 15, 11), S('Cable Lateral Raises', 'Shoulders', 20, 10),
  S('Pec Fly Machine', 'Chest', 55, 15), S('Pec Fly Machine', 'Chest', 70, 13), S('Pec Fly Machine', 'Chest', 85, 11),
  S('Triceps Pushdown Shortbar', 'Arms / Grip', 45, 20), S('Triceps Pushdown Shortbar', 'Arms / Grip', 60, 15), S('Triceps Pushdown Shortbar', 'Arms / Grip', 75, 12), S('Triceps Pushdown Shortbar', 'Arms / Grip', 95, 4)
];

describe('set rows match your sheet exactly', () => {
  it("Dec 10: the 'Total' row is the one on your sheet (19 sets, 266 reps, 13,930 lbs)", () => {
    const rows = setCells('2026-12-10', D({ sets: dec10() }));
    expect(rows).toHaveLength(20);
    expect(rows[19]).toEqual(['Total (2026-12-10)', '19 Sets', 'Daily Sets Logged', 19, '-', 266, 13930, '13,930.0 lbs total volume across 19 sets']);
  });
  it("Dec 11: 16 sets, 186 reps, 9,440 lbs", () => {
    const rows = setCells('2026-12-11', D({ sets: dec11() }));
    expect(rows[16]).toEqual(['Total (2026-12-11)', '16 Sets', 'Daily Sets Logged', 16, '-', 186, 9440, '9,440.0 lbs total volume across 16 sets']);
  });
  it('set numbers restart at 1 for every exercise, like your sheet (not 1 to 19 across the day)', () => {
    const rows = setCells('2026-12-10', D({ sets: dec10() }));
    expect(rows.slice(0, 6).map((r) => `${r[1]} #${r[3]}`)).toEqual(['Hip Adductor #1', 'Hip Adductor #2', 'Hip Adductor #3', 'Hip Abductor #1', 'Hip Abductor #2', 'Hip Abductor #3']);
    expect(rows[6]).toEqual(['2026-12-10', 'Incline Bench Dumbbell Curls', 'Arms / Grip', 1, 20, 10, 200, 'still really sore']);
    expect(rows[13]).toEqual(['2026-12-10', 'Hanging Leg Raises', 'Core / Abs', 1, 0, 15, 0, 'Bodyweight']);
  });
  it('eight columns on every set row; the note is the last', () => {
    setCells('2026-12-10', D({ sets: dec10() })).forEach((r) => expect(r).toHaveLength(8));
  });
  it('sets logged out of order are grouped by exercise and numbered within it', () => {
    const rows = setCells('2026-12-01', D({ sets: [S('A', 'Chest', 10, 5), S('B', 'Back', 20, 5), S('A', 'Chest', 12, 5), S('B', 'Back', 22, 5), S('A', 'Chest', 14, 5)] }), { totalRow: false });
    expect(rows.map((r) => `${r[1]}${r[3]}`)).toEqual(['A1', 'A2', 'A3', 'B1', 'B2']);
  });
  it('the total row is optional and absent for a day with no sets', () => {
    expect(setCells('2026-12-10', D({ sets: dec10() }), { totalRow: false })).toHaveLength(19);
    expect(setCells('2026-12-10', D())).toEqual([]);
  });
  it('a note with tabs or line breaks cannot shift the columns', () => {
    const text = setRowsText(['2026-12-01'], store({ '2026-12-01': D({ sets: [S('A', 'Chest', 10, 5, 'a\tb\nc')] }) }), { totalRow: false });
    expect(text.split('\n')).toHaveLength(1);
    expect(text.split('\t')).toHaveLength(8);
    expect(text.endsWith('a b c')).toBe(true);
  });
  it('counts sets across days', () => {
    const st = store({ '2026-12-10': D({ sets: dec10() }), '2026-12-11': D({ sets: dec11() }) });
    expect(setCount(['2026-12-10', '2026-12-11'], st)).toBe(35);
    expect(setCount(['2026-12-09'], st)).toBe(0); // a date with no record
  });
});

describe('Daily_Log row matches your sheet', () => {
  const day = () => D({
    dayType: 'Single Session', splitFocus: 'Legs + Core', sets: dec10(), steps: 4321, weight: '161',
    meals: [{ id: 'a', name: 'Chobani', protein: 40, calories: 600 }, { id: 'b', name: 'Bistec', protein: 98, calories: 1525 }]
  });
  const st = () => store({ '2026-12-10': day() }, { baseVol: 257027.5, proteinFloor: 130 });
  it('thirteen columns in your sheet\'s order, Steps before Notes', () => {
    const c = dailyLogCells('2026-12-10', day(), st());
    expect(c).toHaveLength(13);
    expect(c.slice(0, 12)).toEqual(['2026-12-10', 'Single-Session', 'Legs + Core', 19, '13930.0', '270957.5', 2125, 138, '1,700 - 1,900', 'HIT (130g+)', '161', 4321]);
    expect(c[12]).toMatch(/^Single-Session Legs \+ Core \(19 sets, 13930\.0 lbs\); 138g protein \/ 2125 kcal \(Chobani, Bistec\)$/);
  });
  it("cumulative tonnage 270,957.5 is exactly the Dec 10 figure on your sheet", () => {
    expect(dailyLogCells('2026-12-10', day(), st())[5]).toBe('270957.5');
  });
  it('day type spellings follow your sheet', () => {
    expect(sheetDayType('Single Session')).toBe('Single-Session');
    expect(sheetDayType('Two-a-Day')).toBe('2-a-Day');
    expect(sheetDayType('Rest Day')).toBe('Rest Day');
    expect(sheetDayType('Recovery / Sick Day')).toBe('Recovery / Sick Day');
    expect(sheetDayType('')).toBe('');
  });
  it('a day with no steps leaves the Steps cell blank, not 0', () => {
    expect(dailyLogCells('2026-12-10', D({ meals: [] }), st())[11]).toBe('');
  });
  it('protein below the floor says IN PROGRESS', () => {
    expect(dailyLogCells('2026-12-10', D({ meals: [{ id: 'a', name: 'x', protein: 20, calories: 200 }] }), st())[9]).toBe('IN PROGRESS');
  });
  it('a date with no record yet still produces a row (no crash)', () => {
    const t = dailyLogText(['2026-12-20'], st());
    expect(t.split('\t')).toHaveLength(13);
    expect(t.startsWith('2026-12-20\tSingle-Session')).toBe(true);
  });
  it('several days are one row each, in order', () => {
    const s2 = store({ '2026-12-10': day(), '2026-12-11': D({ sets: dec11() }) });
    const lines = dailyLogText(['2026-12-10', '2026-12-11'], s2).split('\n');
    expect(lines).toHaveLength(2);
    lines.forEach((l) => expect(l.split('\t')).toHaveLength(13));
  });
  it('free text with a tab or line break cannot shift the columns', () => {
    const t = dailyLogText(['2026-12-10'], store({ '2026-12-10': D({ splitFocus: 'a\tb', meals: [{ id: 'z', name: 'x\ny', protein: 1, calories: 1 }] }) }));
    expect(t.split('\n')).toHaveLength(1);
    expect(t.split('\t')).toHaveLength(13);
  });
});

describe('what is left to paste', () => {
  const st = () => store({
    '2026-12-08': D({ meals: [{ id: 'a', name: 'x', protein: 1, calories: 1 }] }),
    '2026-12-09': D(), // nothing logged: not worth a row
    '2026-12-10': D({ sets: dec10() }),
    '2026-12-11': D({ weight: '161' }),
    '2026-12-14': D({ sets: dec11() }),
    '2026-12-20': D({ sets: dec11() }) // in the future
  });
  it('with nothing marked, everything up to today with content', () => {
    expect(pendingDaily(st(), '', '2026-12-14')).toEqual(['2026-12-08', '2026-12-10', '2026-12-11', '2026-12-14']);
    expect(pendingSets(st(), '', '2026-12-14')).toEqual(['2026-12-10', '2026-12-14']);
  });
  it('only days AFTER the marked date', () => {
    expect(pendingDaily(st(), '2026-12-10', '2026-12-14')).toEqual(['2026-12-11', '2026-12-14']);
    expect(pendingSets(st(), '2026-12-10', '2026-12-14')).toEqual(['2026-12-14']);
    expect(pendingDaily(st(), '2026-12-14', '2026-12-14')).toEqual([]);
  });
  it('never includes the future', () => {
    expect(pendingDaily(st(), '', '2026-12-14')).not.toContain('2026-12-20');
  });
  it('what counts as content', () => {
    expect(hasContent(D())).toBe(false);
    expect(hasContent(D({ weight: '161' }))).toBe(true);
    expect(hasContent(D({ sleep: '7' }))).toBe(true);
    expect(hasContent(D({ steps: 100 }))).toBe(true);
    expect(hasContent(D({ body: { chest: '41' } }))).toBe(true);
    expect(hasContent(undefined)).toBe(false);
  });
});

describe('benchmark rows match your sheet\'s table', () => {
  // The real bench story from your sheet: started 115x3 (failed 135), hit 135x1 on Dec 7, and 95x14 on Dec 8
  const bench = () => store({
    '2026-10-30': D({ sets: [S('Bench Press', 'Chest', 115, 3)] }),
    '2026-12-07': D({ sets: [S('Bench Press', 'Chest', 135, 1)] }),
    '2026-12-08': D({ sets: [S('Bench Press', 'Chest', 135, 1), S('Bench Press', 'Chest', 135, 1), S('Bench Press', 'Chest', 95, 14)] })
  }).days;
  it('peak set, first-hit date, best single-set volume and starting set', () => {
    const [row] = benchmarkCells(bench());
    expect(row).toHaveLength(7);
    expect(row.slice(0, 6)).toEqual(['Bench Press', 'Chest', '135 lbs x 1 rep', '2026-12-07', '1,330 lbs (95 x 14 on 12/08)', '115 lbs x 3 reps']);
    expect(row[6]).toBe('3 sessions; est. max 126.5 to 139.5 lb (+10.3%)');
  });
  it('bodyweight lifts say BW and have no best-volume figure', () => {
    const rows = benchmarkCells(store({ '2026-12-10': D({ sets: [S('Hanging Leg Raises', 'Core / Abs', 0, 15), S('Hanging Leg Raises', 'Core / Abs', 0, 12)] }) }).days);
    expect(rows[0].slice(0, 6)).toEqual(['Hanging Leg Raises', 'Core / Abs', 'BW x 15 reps', '2026-12-10', '-', 'BW x 15 reps']);
    expect(rows[0][6]).toBe('1 session logged');
  });
  it('ordered by muscle group, then name', () => {
    const rows = benchmarkCells(store({ '2026-12-10': D({ sets: [S('Leg Curl', 'Legs', 50, 10), S('Pec Fly Machine', 'Chest', 55, 10), S('Bench Press', 'Chest', 100, 5), S('Lat Pulldown', 'Back', 90, 8)] }) }).days);
    expect(rows.map((r) => r[0])).toEqual(['Bench Press', 'Pec Fly Machine', 'Lat Pulldown', 'Leg Curl']);
  });
  it('a tie for the peak goes to the earlier date', () => {
    const rows = benchmarkCells(store({ '2026-12-01': D({ sets: [S('Row', 'Back', 100, 8)] }), '2026-12-08': D({ sets: [S('Row', 'Back', 100, 8)] }) }).days);
    expect(rows[0][3]).toBe('2026-12-01');
  });
  it('nothing logged gives no rows and empty text', () => {
    expect(benchmarkCells(store().days)).toEqual([]);
    expect(benchmarkText(store().days)).toBe('');
  });
  it('one row per line, seven tab-separated cells', () => {
    benchmarkText(bench()).split('\n').forEach((l) => expect(l.split('\t')).toHaveLength(7));
  });
});

describe('your exercises are in the library', () => {
  const names = EXERCISE_LIBRARY.map((e) => e.name);
  it('every lift from your benchmarks table can be logged by the name your notes use', () => {
    ['Deadlift', 'Barbell Squat', 'Leg Press', 'Machine Chest Press', 'Incline Bench Press', 'Assisted Dips', 'Chest-Supported Row', 'Shoulder Press', 'Arnold Press',
      'Rear Delt Fly Machine', 'Barbell Curl', 'Short-Bar Curl', 'EZ Preacher Curl', 'Hammer Curl', 'Farmer Carry', 'Calf Raise'].forEach((x) => expect(names).toContain(x));
  });
  it('the original exercises are untouched', () => {
    ['Bench Press', 'Pec Fly Machine', 'Lat Pulldown', 'Seated Cable Row', 'Leg Extension', 'Leg Curl', 'Hanging Leg Raises'].forEach((x) => expect(names).toContain(x));
  });
  it('no duplicates and every group is a real muscle group', () => {
    expect(new Set(names).size).toBe(names.length);
    EXERCISE_LIBRARY.forEach((e) => expect(MUSCLE_GROUPS).toContain(e.group));
  });
  it('deadlift counts legs and grip as indirect work', () => {
    expect(secondaryFor(EXERCISE_LIBRARY.find((e) => e.name === 'Deadlift'))).toEqual(['Legs', 'Arms / Grip']);
    expect(secondaryFor(EXERCISE_LIBRARY.find((e) => e.name === 'Machine Chest Press'))).toEqual(['Shoulders', 'Arms / Grip']);
    expect(secondaryFor(EXERCISE_LIBRARY.find((e) => e.name === 'Chest-Supported Row'))).toEqual(['Arms / Grip']);
  });
  it('they appear for logging', () => {
    expect(allExercises({ customExercises: [] }).length).toBe(EXERCISE_LIBRARY.length);
  });
});

describe('lifetime stats: your starting point plus what you log', () => {
  const settings = { baseVol: 280397.5, baseSets: 604, baseSessions: 28, baseTwoADay: 11, startWeight: 168, startDate: '2026-10-26' };
  const T = '2026-12-14';
  it('with nothing logged it is exactly your sheet\'s dashboard', () => {
    const l = lifetimeStats(store({}, settings), T);
    expect(l.sessions).toBe(28);
    expect(l.twoADay).toBe(11);
    expect(Math.round(l.twoADayPct * 1000) / 10).toBe(39.3); // "11 of 28 days (39.3%)"
    expect(Math.round(l.avgVolPerSet * 10) / 10).toBe(464.2); // "AVG VOL / SET 464.2"
    expect(l.netChange).toBeNull(); // no weigh-in logged in the app yet
    expect(l.startWeight).toBe(168);
  });
  it('logged sessions add on top', () => {
    const l = lifetimeStats(store({ '2026-12-13': D({ dayType: 'Two-a-Day', sets: [S('A', 'Chest', 100, 10), S('A', 'Chest', 100, 10)] }), '2026-12-14': D({ sets: [S('A', 'Chest', 50, 10)] }) }, settings), T);
    expect(l.sessions).toBe(30);
    expect(l.twoADay).toBe(12);
    expect(l.avgSessionVol).toBeCloseTo((280397.5 + 2500) / 30, 5);
    expect(l.avgSetsPerSession).toBeCloseTo((604 + 3) / 30, 5);
  });
  it('a day with no sets is not a session; the future is ignored', () => {
    const l = lifetimeStats(store({ '2026-12-13': D({ meals: [{ id: 'a', name: 'x', protein: 1, calories: 1 }] }), '2026-12-20': D({ sets: [S('A', 'Chest', 100, 10)] }) }, settings), T);
    expect(l.sessions).toBe(28);
  });
  it('net weight change from the trend weight against your start', () => {
    const l = lifetimeStats(store({ '2026-12-13': D({ weight: '161' }), '2026-12-14': D({ weight: '161' }) }, settings), T);
    expect(l.currentWeight).toBe(161);
    expect(l.netChange).toBe(-7);
  });
  it('weeks since you started', () => {
    expect(lifetimeStats(store({}, settings), T).weeks).toBe(7); // Oct 26 to Dec 14 is 49 days
    expect(lifetimeStats(store({}, { ...settings, startDate: '2026-12-14' }), T).weeks).toBeNull();
  });
  it('handles an empty history without dividing by zero', () => {
    const l = lifetimeStats(store({}, { baseVol: 0, baseSets: 0, baseSessions: 0, baseTwoADay: 0 }), T);
    expect(l.avgSessionVol).toBeNull();
    expect(l.avgVolPerSet).toBeNull();
    expect(l.twoADayPct).toBeNull();
  });
});

describe('settings and data', () => {
  it('new settings default to your sheet\'s numbers', () => {
    expect(store().settings).toMatchObject({ sheetDailyThrough: '', sheetSetsThrough: '', sheetTotalRows: true, startWeight: 168, startDate: '2026-10-26', baseSessions: 28, baseTwoADay: 11 });
  });
  it('damaged values fall back safely', () => {
    const s = store({}, { sheetDailyThrough: 'yesterday', startDate: '10/26', baseSessions: -4, baseTwoADay: 'x', startWeight: 9999 }).settings;
    expect(s).toMatchObject({ sheetDailyThrough: '', startDate: '2026-10-26', baseSessions: 28, baseTwoADay: 11, startWeight: 168 });
  });
  it('turning the total row off is remembered', () => {
    expect(store({}, { sheetTotalRows: false }).settings.sheetTotalRows).toBe(false);
  });
  it('a set note survives a backup and restore', () => {
    const st = store({ '2026-12-10': D({ sets: [S('Bench Press', 'Chest', 135, 1, 'failed 140')] }) });
    expect(parseBackupJSON(buildBackupJSON(st)).days['2026-12-10'].sets[0].note).toBe('failed 140');
  });
});

import { describe, it, expect } from 'vitest';
import { normalizeStore, emptyDay, buildCsv, buildBackupJSON, parseBackupJSON } from '../src/storage';
import { addDays, todayStr } from '../src/logic/dates';
import { parseInches, siteSeries, siteSummary, measuredDays } from '../src/logic/measures';
import { e1rm, liftNames, liftSessions, repRangeBests, prEvents, liftTrend, stallInfo } from '../src/logic/lifts';
import { secondaryFor, allExercises, EXERCISE_LIBRARY, INDIRECT_WEIGHT } from '../src/data/exercises';
import { weeklyMuscle, compareMuscleWeeks, bandFor, fmtSets, GUIDE_MIN, GUIDE_MAX } from '../src/logic/muscle';
import { recompReview } from '../src/logic/recompReview';
import { backupStatus, snoozeUntil, BACKUP_EVERY_DAYS } from '../src/logic/backup';

const T = '2026-12-14'; // a Monday
const D = (o = {}) => ({ ...emptyDay(), ...o });
const st = (days = {}, settings = {}) => normalizeStore({ days, settings });
const setOf = (exercise, weight, reps, group = 'Chest') => ({ id: `${exercise}-${weight}-${reps}-${Math.random()}`, exercise, group, weight, reps, volume: weight * reps });

describe('measurements', () => {
  it('parses plausible inches only', () => {
    expect(parseInches('32')).toBe(32);
    expect(parseInches('32,5')).toBe(32.5);
    expect(parseInches(' 40.04 ')).toBe(40);
    ['', 'abc', '2', '200', null, undefined, '0'].forEach((v) => expect(parseInches(v)).toBeNull());
  });
  it('waist comes from day.waist, the rest from day.body', () => {
    const days = st({ '2026-12-01': D({ waist: '33', body: { chest: '41' } }), '2026-12-10': D({ waist: '32', body: { chest: '41.5' } }) }).days;
    expect(siteSeries(days, 'waist').map((p) => p.y)).toEqual([33, 32]);
    expect(siteSeries(days, 'chest').map((p) => p.y)).toEqual([41, 41.5]);
    expect(siteSeries(days, 'hips')).toEqual([]);
  });
  it('sorts by date and drops junk readings', () => {
    const days = st({ '2026-12-10': D({ waist: '32' }), '2026-12-01': D({ waist: 'x' }), '2026-12-05': D({ waist: '33' }) }).days;
    expect(siteSeries(days, 'waist').map((p) => p.date)).toEqual(['2026-12-05', '2026-12-10']);
  });
  it('change over ~4 weeks uses the reading nearest 28 days earlier', () => {
    const days = st({ '2026-11-14': D({ waist: '34' }), '2026-11-17': D({ waist: '33.6' }), '2026-12-14': D({ waist: '32.6' }) }).days;
    const s = siteSummary(days, 'waist', T);
    expect(s.latest).toEqual({ date: '2026-12-14', y: 32.6 });
    expect(s.change4w).toBe(-1); // vs 11-17 (27 days earlier), not 11-14 (30 days)
    expect(s.count).toBe(3);
    expect(s.daysAgo).toBe(0);
  });
  it('needs two readings at least 14 days apart, and not more than 42', () => {
    expect(siteSummary(st({ '2026-12-14': D({ waist: '32' }) }).days, 'waist', T).change4w).toBeNull();
    expect(siteSummary(st({ '2026-12-08': D({ waist: '33' }), '2026-12-14': D({ waist: '32' }) }).days, 'waist', T).change4w).toBeNull();
    expect(siteSummary(st({ '2026-12-01': D({ waist: '33' }), '2026-12-14': D({ waist: '32' }) }).days, 'waist', T).change4w).toBeNull(); // 13 days: too close
    expect(siteSummary(st({ '2026-11-30': D({ waist: '33' }), '2026-12-14': D({ waist: '32' }) }).days, 'waist', T).change4w).toBe(-1); // exactly 14
    expect(siteSummary(st({ '2026-10-01': D({ waist: '36' }), '2026-12-14': D({ waist: '32' }) }).days, 'waist', T).change4w).toBeNull();
  });
  it('no readings is handled', () => {
    expect(siteSummary(st().days, 'waist', T)).toEqual({ key: 'waist', latest: null, change4w: null, count: 0, daysAgo: null });
  });
  it('ignores readings in the future', () => {
    expect(siteSummary(st({ '2026-12-20': D({ waist: '30' }) }).days, 'waist', T).latest).toBeNull();
  });
  it('counts days with any measurement', () => {
    expect(measuredDays(st({ a1: D({ waist: '32' }), a2: D({ body: { neck: '15' } }), a3: D() }).days)).toBe(2);
  });
  it('storage keeps only known sites and text values', () => {
    const d = st({ '2026-12-01': D({ body: { chest: 41, hips: ' ', bogus: '9', arm: '14.5', thigh: null } }) }).days['2026-12-01'];
    expect(d.body).toEqual({ chest: '41', arm: '14.5' });
    expect(st({ '2026-12-01': D({ body: 'oops' }) }).days['2026-12-01'].body).toEqual({});
    expect(st({ '2026-12-01': { meals: [], sets: [] } }).days['2026-12-01'].body).toEqual({});
  });
  it('measurements travel with backups and the CSV', () => {
    const store = st({ '2026-12-01': D({ waist: '33', body: { chest: '41', neck: '15' } }) });
    expect(parseBackupJSON(buildBackupJSON(store)).days['2026-12-01'].body).toEqual({ chest: '41', neck: '15' });
    const csv = buildCsv(store).split('\n');
    expect(csv[0]).toContain('Chest_in');
    expect(csv[0]).toContain('Neck_in');
    expect(csv[1]).toContain('41');
    const only = buildCsv(st({ '2026-12-02': D({ body: { hips: '38' } }) })).split('\n');
    expect(only.length).toBeGreaterThan(1); // a measurement-only day is exported
  });
});

describe('lifts: estimates, sessions, rep-range bests', () => {
  it('e1RM only for 1 to 12 reps', () => {
    expect(e1rm(135, 8)).toBe(171);
    expect(e1rm(200, 1)).toBe(206.7);
    expect(e1rm(135, 12)).toBe(189);
    expect(e1rm(135, 13)).toBeNull();
    expect(e1rm(135, 0)).toBeNull();
    expect(e1rm(0, 10)).toBe(10); // bodyweight: reps
    expect(e1rm('135', '8')).toBe(171);
  });
  const days = () =>
    st({
      '2026-11-02': D({ sets: [setOf('Bench Press', 135, 8), setOf('Bench Press', 135, 7), setOf('Squat', 185, 5, 'Legs')] }),
      '2026-11-09': D({ sets: [setOf('Bench Press', 140, 8), setOf('Bench Press', 140, 6)] }),
      '2026-11-16': D({ sets: [setOf('Bench Press', 145, 5), setOf('Bench Press', 100, 20)] }),
      '2026-11-23': D({ sets: [setOf('Squat', 195, 5, 'Legs')] })
    }).days;
  it('lists lifts most recently trained first', () => {
    expect(liftNames(days())).toEqual(['Squat', 'Bench Press']);
    expect(liftNames({})).toEqual([]);
  });
  it('session summary: top set, best estimate, volume', () => {
    const s = liftSessions(days(), 'Bench Press');
    expect(s).toHaveLength(3);
    expect(s[0].date).toBe('2026-11-02');
    expect(s[0].top).toEqual({ weight: 135, reps: 8 });
    expect(s[0].e1rm).toBe(171);
    expect(s[0].volume).toBe(135 * 8 + 135 * 7);
    expect(s[2].top).toEqual({ weight: 145, reps: 5 });
    expect(s[2].e1rm).toBe(169.2); // the 20-rep set is not turned into an estimate
    expect(liftSessions(days(), 'Nothing')).toEqual([]);
  });
  it('real best set per rep range, no estimating', () => {
    const b = repRangeBests(days(), 'Bench Press');
    expect(b['7-10']).toEqual({ weight: 140, reps: 8, date: '2026-11-09' });
    expect(b['4-6']).toEqual({ weight: 145, reps: 5, date: '2026-11-16' });
    expect(b['1-3']).toBeNull();
    expect(b['11-15']).toBeNull(); // 20 reps is outside every bucket
  });
  it('ties go to more reps, then the earlier date', () => {
    const d = st({ '2026-11-01': D({ sets: [setOf('Row', 100, 8)] }), '2026-11-08': D({ sets: [setOf('Row', 100, 8), setOf('Row', 100, 9)] }), '2026-11-15': D({ sets: [setOf('Row', 100, 9)] }) }).days;
    expect(repRangeBests(d, 'Row')['7-10']).toEqual({ weight: 100, reps: 9, date: '2026-11-08' });
  });
  it('bodyweight lifts: more reps is the best', () => {
    const d = st({ '2026-11-01': D({ sets: [setOf('Pull-up', 0, 6, 'Back')] }), '2026-11-08': D({ sets: [setOf('Pull-up', 0, 9, 'Back')] }) }).days;
    expect(repRangeBests(d, 'Pull-up')['7-10'].reps).toBe(9);
    expect(prEvents(d)).toHaveLength(1);
  });
});

describe('lifts: records, trend, stalls', () => {
  const dayMap = (rows) => st(Object.fromEntries(rows.map(([date, ex, w, r]) => [date, D({ sets: [setOf(ex, w, r)] })]))).days;
  it('first time is a baseline, not a record; later improvements are records', () => {
    const ev = prEvents(dayMap([['2026-11-01', 'Bench', 135, 8], ['2026-11-08', 'Bench', 135, 8], ['2026-11-15', 'Bench', 140, 8], ['2026-11-22', 'Bench', 130, 8]]));
    expect(ev.map((e) => e.date)).toEqual(['2026-11-15']);
    expect(ev[0]).toMatchObject({ exercise: 'Bench', weight: 140, reps: 8 });
    expect(ev[0].score).toBeGreaterThan(ev[0].previous);
  });
  it('same-day sets give at most one record per lift per day', () => {
    const d = st({ '2026-11-01': D({ sets: [setOf('Bench', 100, 8)] }), '2026-11-08': D({ sets: [setOf('Bench', 105, 8), setOf('Bench', 110, 8), setOf('Bench', 108, 8)] }) }).days;
    const ev = prEvents(d);
    expect(ev).toHaveLength(1);
    expect(ev[0].weight).toBe(110);
  });
  it('can filter to recent records', () => {
    const d = dayMap([['2026-10-01', 'A', 100, 8], ['2026-10-08', 'A', 110, 8], ['2026-12-01', 'A', 120, 8]]);
    expect(prEvents(d, '2026-11-01').map((e) => e.date)).toEqual(['2026-12-01']);
  });
  it('multiple lifts are tracked independently', () => {
    const d = st({ '2026-11-01': D({ sets: [setOf('A', 100, 8), setOf('B', 50, 8)] }), '2026-11-08': D({ sets: [setOf('A', 100, 8), setOf('B', 55, 8)] }) }).days;
    expect(prEvents(d).map((e) => e.exercise)).toEqual(['B']);
  });
  it('trend needs 3 sessions inside the window', () => {
    const d = dayMap([['2026-11-17', 'Bench', 135, 8], ['2026-12-01', 'Bench', 140, 8], ['2026-12-12', 'Bench', 145, 8]]);
    const t = liftTrend(d, 'Bench', T);
    expect(t.sessions).toBe(3);
    expect(t.changePct).toBe(Math.round(((145 - 135) / 135) * 1000) / 10); // 7.4
    expect(liftTrend(dayMap([['2026-12-01', 'Bench', 140, 8], ['2026-12-12', 'Bench', 145, 8]]), 'Bench', T).changePct).toBeNull();
    expect(liftTrend(dayMap([['2026-09-01', 'Bench', 100, 8], ['2026-09-08', 'Bench', 110, 8], ['2026-09-15', 'Bench', 120, 8]]), 'Bench', T).sessions).toBe(0); // all too old
  });
  it('a stall is several sessions since the best with no improvement', () => {
    const rows = [['2026-10-01', 135], ['2026-10-08', 140], ['2026-10-15', 145], ['2026-10-22', 140], ['2026-10-29', 140], ['2026-11-05', 145], ['2026-11-12', 140], ['2026-11-19', 140]].map(([d, w]) => [d, 'Bench', w, 8]);
    const s = stallInfo(dayMap(rows), 'Bench');
    expect(s).toMatchObject({ stalled: true, sessionsSinceBest: 5 }); // counted from when the best was first set; matching it later is not beating it
    expect(s.bestDate).toBe('2026-10-15');
  });
  it('not stalled when you set a best recently or have too few sessions', () => {
    expect(stallInfo(dayMap([['2026-10-01', 'B', 100, 8], ['2026-10-08', 'B', 105, 8], ['2026-10-15', 'B', 110, 8]]), 'B').stalled).toBe(false);
    expect(stallInfo(dayMap([['2026-10-01', 'B', 100, 8], ['2026-10-08', 'B', 95, 8], ['2026-10-15', 'B', 95, 8], ['2026-10-22', 'B', 95, 8]]), 'B').stalled).toBe(false); // only 4 sessions: needs 5
    expect(stallInfo({}, 'B').stalled).toBe(false);
  });
});

describe('muscle groups: direct and indirect sets', () => {
  const ex = allExercises({ customExercises: [] });
  it('library compounds work other groups indirectly', () => {
    expect(secondaryFor(ex.find((e) => e.name === 'Bench Press'))).toEqual(['Shoulders', 'Arms / Grip']);
    expect(secondaryFor(ex.find((e) => e.name === 'Lat Pulldown'))).toEqual(['Arms / Grip']);
    expect(secondaryFor(ex.find((e) => e.name === 'Leg Extension'))).toEqual([]);
  });
  it('every library exercise yields only valid other groups', () => {
    EXERCISE_LIBRARY.forEach((e) => {
      const sec = secondaryFor(e);
      expect(sec).not.toContain(e.group);
      expect(new Set(sec).size).toBe(sec.length);
    });
  });
  it('explicit secondary on a custom exercise wins and is validated', () => {
    expect(secondaryFor({ name: 'X', group: 'Back', secondary: ['Legs', 'Nonsense', 'Back'] })).toEqual(['Legs']);
    expect(secondaryFor({ name: 'Bench Press', group: 'Chest', secondary: [] })).toEqual([]);
  });
  it('custom exercises get a sensible guess from the name', () => {
    expect(secondaryFor({ name: 'Cable Row Wide', group: 'Back' })).toEqual(['Arms / Grip']);
    expect(secondaryFor({ name: 'Dips', group: 'Chest' })).toEqual(['Shoulders', 'Arms / Grip']);
    expect(secondaryFor({ name: 'Romanian Deadlift', group: 'Legs' })).toEqual(['Back']);
    expect(secondaryFor({ name: 'Shoulder Press', group: 'Shoulders' })).toEqual(['Arms / Grip']);
    expect(secondaryFor({ name: 'Mystery Move', group: 'Chest' })).toEqual([]);
    expect(secondaryFor(null)).toEqual([]);
  });
  it('counts direct sets in full and indirect sets at half weight', () => {
    const days = st({ '2026-12-14': D({ sets: [setOf('Bench Press', 135, 8), setOf('Bench Press', 135, 8), setOf('Bench Press', 135, 8), setOf('Lat Pulldown', 100, 10, 'Back')] }) }).days;
    const w = weeklyMuscle(days, '2026-12-14', ex);
    expect(w.Chest).toEqual({ direct: 3, indirect: 0, total: 3 });
    expect(w.Shoulders).toEqual({ direct: 0, indirect: 1.5, total: 1.5 });
    expect(w['Arms / Grip']).toEqual({ direct: 0, indirect: 1.5 + 0.5, total: 2 });
    expect(w.Back).toEqual({ direct: 1, indirect: 0, total: 1 });
    expect(INDIRECT_WEIGHT).toBe(0.5);
  });
  it('only counts sets inside the Monday to Sunday week', () => {
    const days = st({ '2026-12-13': D({ sets: [setOf('Bench Press', 135, 8)] }), '2026-12-14': D({ sets: [setOf('Bench Press', 135, 8)] }), '2026-12-21': D({ sets: [setOf('Bench Press', 135, 8)] }) }).days;
    expect(weeklyMuscle(days, '2026-12-14', ex).Chest.direct).toBe(1);
  });
  it('unknown exercises use the set\'s own group and add no indirect work', () => {
    const days = st({ '2026-12-14': D({ sets: [{ id: 'z', exercise: 'Gone', group: 'Legs', weight: 5, reps: 5, volume: 25 }] }) }).days;
    expect(weeklyMuscle(days, '2026-12-14', ex)).toEqual({ Legs: { direct: 1, indirect: 0, total: 1 } });
  });
  it('compares this week with last', () => {
    const days = st({ '2026-12-08': D({ sets: [setOf('Bench Press', 130, 8)] }), '2026-12-15': D({ sets: [setOf('Bench Press', 135, 8), setOf('Bench Press', 135, 8)] }) }).days;
    const c = compareMuscleWeeks(days, '2026-12-16', ex);
    expect(c.thisStart).toBe('2026-12-14');
    expect(c.prevStart).toBe('2026-12-07');
    expect(c.thisWeek.Chest.direct).toBe(2);
    expect(c.prevWeek.Chest.direct).toBe(1);
  });
  it('guideline bands and formatting', () => {
    expect([bandFor(0), bandFor(GUIDE_MIN - 0.5), bandFor(GUIDE_MIN), bandFor(GUIDE_MAX), bandFor(GUIDE_MAX + 0.5)]).toEqual(['low', 'low', 'ok', 'ok', 'high']);
    expect([fmtSets(3), fmtSets(1.5), fmtSets(2.25), fmtSets(2.75)]).toEqual(['3', '1.5', '2.5', '3']);
  });
});

// ---------------------------------------------------------------- recomposition review
const FROM = addDays(T, -27);
// Build 28 days. weights/waist/strength are functions of the day index 0..27.
function scenario({ weight = () => '', waist = () => '', bench = () => null, squat = () => null, protein = 150, cals = 1800, logEvery = 1, train = (i) => i % 7 === 1 || i % 7 === 4 || i % 7 === 6 } = {}) {
  const days = {};
  for (let i = 0; i < 28; i++) {
    const date = addDays(FROM, i);
    const sets = [];
    if (train(i)) {
      const b = bench(i);
      if (b) sets.push(setOf('Bench Press', b, 8));
      const q = squat(i);
      if (q) sets.push(setOf('Squat', q, 8, 'Legs'));
      if (!sets.length) sets.push(setOf('Curl', 30, 10, 'Arms / Grip'));
    }
    days[date] = D({
      weight: weight(i) === null ? '' : String(weight(i)),
      waist: waist(i) === null ? '' : String(waist(i)),
      meals: i % logEvery === 0 ? [{ id: `m${i}`, name: 'x', protein, calories: cals, time: '' }] : [],
      sets,
      dayType: 'Single Session'
    });
  }
  return days;
}
const settings = { proteinFloor: 130, plannedSessions: 3, dayTypes: { 'Single Session': { minCal: 1700, maxCal: 1900, desc: '' } } };
const review = (days) => recompReview(normalizeStore({ days, settings }).days, T, normalizeStore({ settings }).settings, []);
const flatW = () => 170;
const upBench = (i) => 135 + Math.floor(i / 7) * 5;
const waistDown = (i) => (i % 3 === 0 ? Math.round((33 - i * 0.04) * 10) / 10 : null);

describe('recomposition review', () => {
  it('flat weight + shrinking waist + stronger lifts = recomp working', () => {
    const r = review(scenario({ weight: (i) => (i % 2 === 0 ? 170 + (i % 4 === 0 ? 0.2 : -0.2) : null), waist: waistDown, bench: upBench, squat: (i) => 185 + Math.floor(i / 7) * 10 }));
    expect(r.signals.weight.state).toBe('flat');
    expect(r.signals.waist.state).toBe('down');
    expect(r.signals.strength.state).toBe('up');
    expect(r.verdict.key).toBe('recomp-working');
    expect(r.verdict.tone).toBe('good');
    expect(r.completeness.level).toBe('good');
  });
  it('weight and waist up with flat strength = gaining fat', () => {
    const r = review(scenario({ weight: (i) => (i % 2 === 0 ? Math.round((168 + i * 0.12) * 10) / 10 : null), waist: (i) => (i % 3 === 0 ? Math.round((32 + i * 0.06) * 10) / 10 : null), bench: () => 135, squat: () => 185 }));
    expect(r.signals.weight.state).toBe('up');
    expect(r.signals.waist.state).toBe('up');
    expect(r.verdict.key).toBe('gaining-fat');
    expect(r.verdict.tone).toBe('warn');
  });
  it('weight up, strength up, waist steady = lean gain', () => {
    const r = review(scenario({ weight: (i) => (i % 2 === 0 ? Math.round((168 + i * 0.12) * 10) / 10 : null), waist: (i) => (i % 3 === 0 ? 32 : null), bench: upBench, squat: (i) => 185 + Math.floor(i / 7) * 10 }));
    expect(r.verdict.key).toBe('lean-gain');
  });
  it('fast weight loss with falling lifts is flagged', () => {
    const r = review(scenario({ weight: (i) => (i % 2 === 0 ? Math.round((180 - i * 0.45) * 10) / 10 : null), waist: () => null, bench: (i) => 155 - Math.floor(i / 7) * 5, squat: (i) => 225 - Math.floor(i / 7) * 10 }));
    expect(r.signals.weight.state).toBe('fast-down');
    expect(r.signals.strength.state).toBe('down');
    expect(r.verdict.key).toBe('losing-muscle-risk');
  });
  it('everything flat is a plateau, not a failure', () => {
    const r = review(scenario({ weight: (i) => (i % 2 === 0 ? 170 : null), waist: (i) => (i % 3 === 0 ? 32 : null), bench: () => 135, squat: () => 185 }));
    expect(r.verdict.key).toBe('plateau');
    expect(r.verdict.tone).toBe('neutral');
  });
  it('too few logged days gives no verdict at all', () => {
    const r = review(scenario({ weight: (i) => (i % 2 === 0 ? 170 : null), logEvery: 4 }));
    expect(r.completeness.level).toBe('low');
    expect(r.verdict.key).toBe('not-enough-data');
    expect(r.completeness.note).toMatch(/Too little/);
  });
  it('no data whatsoever', () => {
    const r = review({});
    expect(r.verdict.key).toBe('not-enough-data');
    expect(r.signals.weight.state).toBe('unknown');
    expect(r.signals.strength.state).toBe('unknown');
    expect(r.next.length).toBeGreaterThan(0);
  });
  it('a single signal gives a verdict that says it is only one signal', () => {
    const r = review(scenario({ weight: (i) => (i % 2 === 0 ? Math.round((168 + i * 0.12) * 10) / 10 : null) }));
    expect(r.signals.waist.state).toBe('unknown');
    expect(r.verdict.detail).toMatch(/one signal/);
  });
  it('protein, calorie and training adherence are reported', () => {
    const r = review(scenario({ weight: (i) => (i % 2 === 0 ? 170 : null), protein: 100, cals: 2400 }));
    expect(r.signals.protein.state).toBe('low');
    expect(r.signals.protein.avg).toBe(100);
    expect(r.signals.calories.state).toBe('low');
    expect(r.signals.calories.hitPct).toBe(0);
    expect(r.next.join(' ')).toMatch(/Protein reached your floor on only 0%/);
    const good = review(scenario({ weight: (i) => (i % 2 === 0 ? 170 : null), protein: 150, cals: 1800 }));
    expect(good.signals.protein.state).toBe('good');
    expect(good.signals.calories.state).toBe('good');
  });
  it('days under 800 kcal are not counted as complete calorie days', () => {
    const r = review(scenario({ weight: (i) => (i % 2 === 0 ? 170 : null), cals: 500 }));
    expect(r.signals.calories.hitPct).toBeNull();
    expect(r.signals.calories.state).toBe('unknown');
  });
  it('training below plan is called out', () => {
    const r = review(scenario({ weight: (i) => (i % 2 === 0 ? 170 : null), train: (i) => i === 3 }));
    expect(r.signals.training.state).toBe('low');
    expect(r.next.join(' ')).toMatch(/times a week against 3 planned/);
  });
  it('a stalled lift gets a specific suggestion', () => {
    const days = scenario({ weight: (i) => (i % 2 === 0 ? 170 : null), bench: (i) => (i < 5 ? 150 : 135), train: (i) => i % 3 === 0 });
    const r = review(days);
    expect(r.next.join(' ')).toMatch(/Bench Press has not beaten its best/);
  });
  it('suggests measuring the waist when there are no measurements', () => {
    const r = review(scenario({ weight: (i) => (i % 2 === 0 ? 170 : null) }));
    expect(r.next.join(' ')).toMatch(/Measure your waist/);
  });
  it('never returns more than three next steps and never changes anything', () => {
    const d = normalizeStore({ days: scenario({ weight: (i) => (i % 2 === 0 ? 170 : null), protein: 90, cals: 2600, train: () => false }), settings });
    const before = JSON.stringify(d);
    const r = recompReview(d.days, T, d.settings, []);
    expect(r.next.length).toBeLessThanOrEqual(3);
    expect(JSON.stringify(d)).toBe(before);
  });
  it('is deterministic', () => {
    const d = scenario({ weight: (i) => (i % 2 === 0 ? 170 : null), bench: upBench });
    expect(JSON.stringify(review(d))).toBe(JSON.stringify(review(d)));
  });
});

describe('backup reminder', () => {
  const store = (days, s = {}) => normalizeStore({ days, settings: s });
  const withData = { '2026-12-10': D({ meals: [{ id: 'a', name: 'x', protein: 1, calories: 1, time: '' }] }) };
  it('never nags an empty app', () => {
    expect(backupStatus(store({}), T).due).toBe(false);
  });
  it('is due when data exists and no backup was ever made', () => {
    expect(backupStatus(store(withData), T)).toMatchObject({ due: true, daysSince: null, hasData: true });
  });
  it('is due after a week, not before', () => {
    expect(backupStatus(store(withData, { lastBackupAt: '2026-12-08T10:00:00.000Z' }), T).due).toBe(false);
    expect(backupStatus(store(withData, { lastBackupAt: '2026-12-07T10:00:00.000Z' }), T)).toMatchObject({ due: true, daysSince: BACKUP_EVERY_DAYS });
  });
  it('a snooze hides it until the snooze date', () => {
    const s = { lastBackupAt: '2026-11-01T00:00:00.000Z', backupSnoozeUntil: '2026-12-16' };
    expect(backupStatus(store(withData, s), T).due).toBe(false);
    expect(backupStatus(store(withData, s), '2026-12-16').due).toBe(true);
    expect(snoozeUntil(T)).toBe('2026-12-17');
  });
  it('tolerates a damaged date', () => {
    expect(backupStatus(store(withData, { lastBackupAt: 'garbage' }), T).due).toBe(true);
  });
  it('the new settings load with safe defaults and clamp bad hours', () => {
    const s = normalizeStore({ settings: { reminderStartHour: 99, reminderEndHour: 'x', proteinReminders: 1 } }).settings;
    expect(s).toMatchObject({ reminderStartHour: 12, reminderEndHour: 20, proteinReminders: true, lastBackupAt: '', backupSnoozeUntil: '' });
    expect(normalizeStore({ settings: { reminderStartHour: 0 } }).settings.reminderStartHour).toBe(0);
  });
});

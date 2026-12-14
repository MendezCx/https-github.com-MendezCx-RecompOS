import { describe, it, expect } from 'vitest';
import { normalizeStore, emptyDay, buildBackupJSON, parseBackupJSON } from '../src/storage';
import { allExercises } from '../src/data/exercises';
import { parseNote, exerciseKey } from '../src/logic/noteParser';
import { activeDays, applyPlan, buildPlan, planProblems, planTotals, MAX_ALIASES } from '../src/logic/noteImport';
import { lifetimeStats } from '../src/logic/lifetime';

const TODAY = '2026-12-14';
let n = 0;
const idGen = (p) => `${p}-${++n}`;
const D = (o = {}) => ({ ...emptyDay(), ...o });
const mk = (days = {}, settings = {}) => normalizeStore({ days, settings });
const planOf = (text, store = mk(), today = TODAY) => buildPlan(parseNote(text, { today }), { library: allExercises(store.settings), aliases: store.settings.noteAliases, store });
const run = (text, store = mk(), opts = {}) => applyPlan(store, planOf(text, store), { idGen, ...opts });
const setsOf = (store, date) => store.days[date].sets;

describe('buildPlan', () => {
  it('recognises your exercises and marks each as exact, known spelling, close or new', () => {
    const p = planOf('12/1\nBench Press\n45lb x 10\nCabel Lateral Raises\n10lb x 10\nPec Fly\n55lb x 12\nLat Pulldown wide grip\n30lb x 12\nWrist Curls\n30lb x 10');
    const status = p.days[0].exercises.map((e) => [e.target, e.status]);
    expect(status[0]).toEqual(['Bench Press', 'exact']);
    expect(status[1]).toEqual(['Cable Lateral Raises', 'exact']);
    expect(status[2]).toEqual(['Pec Fly Machine', 'alias']);
    expect(status[3]).toEqual(['Lat Pulldown', 'close']);
    expect(status[4]).toEqual(['Wrist Curls', 'new']);
    expect(p.days[0].exercises[4].isNew).toBe(true);
    expect(p.days[0].exercises[4].group).toBe('Arms / Grip');
  });
  it('a day that already has sets defaults to being left alone; an empty day is added', () => {
    const store = mk({ '2026-12-01': D({ sets: [{ id: 'x', exercise: 'Bench Press', group: 'Chest', weight: 100, reps: 5, volume: 500 }] }) });
    const p = planOf('12/1\nBench Press\n45lb x 10\n12/2\nBench Press\n45lb x 10', store);
    expect(p.days.map((d) => [d.date, d.existing, d.mode])).toEqual([['2026-12-01', 1, 'skip'], ['2026-12-02', 0, 'add']]);
  });
  it('a meal-only day is not "existing sets"', () => {
    const store = mk({ '2026-12-01': D({ meals: [{ id: 'm', name: 'x', protein: 1, calories: 1 }] }) });
    expect(planOf('12/1\nBench Press\n45lb x 10', store).days[0].mode).toBe('add');
  });
  it('carries failed attempts, timed holds, cardio and the exercise note along', () => {
    const p = planOf('12/1\nBench Press (milestone)\n115 x 3\n135 - failed\nDead hangs\n20sec\n.50 miles run');
    const e = p.days[0].exercises;
    expect(e[0].failed).toHaveLength(1);
    expect(e[0].note).toBe('milestone');
    expect(e[1].timed).toHaveLength(1);
    expect(p.days[0].cardio).toEqual(['.50 miles run']);
  });
  it('flags a bar weight that was assumed', () => {
    const p = planOf('12/1\nBench Press\nBar x 8\n135 x 3');
    expect(p.days[0].exercises[0].sets.map((s) => s.flag)).toEqual(['bar', '']);
  });
});

describe('plan checks', () => {
  it('totals count only days that will be imported', () => {
    const store = mk({ '2026-12-01': D({ sets: [{ id: 'x', exercise: 'A', group: 'Chest', weight: 1, reps: 1, volume: 1 }] }) });
    const p = planOf('12/1\nBench Press\n100lb x 5\n12/2\nBench Press\n100lb x 5\n100lb x 5', store);
    expect(planTotals(p)).toMatchObject({ days: 1, sets: 2, volume: 1000 });
    p.days[0].mode = 'add';
    expect(planTotals(p)).toMatchObject({ days: 2, sets: 3 });
    p.days[1].include = false;
    expect(planTotals(p)).toMatchObject({ days: 1, sets: 1 });
    expect(activeDays(p)).toHaveLength(1);
  });
  it('blocks Save for a new exercise with no muscle group, a blank name, or an impossible set', () => {
    const p = planOf('12/1\nMystery Move\n20lb x 10\nBench Press\n45lb x 10');
    expect(planProblems(p).join('|')).toMatch(/Pick a muscle group/);
    p.days[0].exercises[0].group = 'Back';
    expect(planProblems(p)).toEqual([]);
    p.days[0].exercises[1].sets[0].reps = 0;
    expect(planProblems(p).join('|')).toMatch(/at least 1 rep/);
    p.days[0].exercises[1].sets[0].reps = 10;
    p.days[0].exercises[1].sets[0].weight = -5;
    expect(planProblems(p).join('|')).toMatch(/weight/);
    p.days[0].exercises[1].sets[0].weight = 45;
    p.days[0].exercises[0].target = '   ';
    expect(planProblems(p).join('|')).toMatch(/needs a name/);
  });
  it('a bad date blocks Save', () => {
    const p = planOf('12/1\nBench Press\n45lb x 10');
    p.days[0].date = '';
    expect(planProblems(p).join('|')).toMatch(/valid date/);
  });
  it('days you switched off are not checked', () => {
    const p = planOf('12/1\nMystery Move\n20lb x 10');
    p.days[0].include = false;
    expect(planProblems(p)).toEqual([]);
  });
});

describe('applyPlan: saving sets', () => {
  it('saves each set with its volume, group and note', () => {
    const { store, summary } = run('12/1\nBench Press\n45lb x 10\n135lb x 8 (felt heavy)');
    const s = setsOf(store, '2026-12-01');
    expect(s).toHaveLength(2);
    expect(s[0]).toMatchObject({ exercise: 'Bench Press', group: 'Chest', weight: 45, reps: 10, volume: 450 });
    expect(s[1]).toMatchObject({ weight: 135, reps: 8, volume: 1080, note: 'felt heavy' });
    expect(new Set(s.map((x) => x.id)).size).toBe(2);
    expect(summary).toMatchObject({ days: 1, sets: 2, volume: 1530, skippedDays: 0 });
  });
  it('edited numbers typed as text are saved as numbers', () => {
    const store = mk();
    const p = planOf('12/1\nBench Press\n45lb x 10', store);
    p.days[0].exercises[0].sets[0].weight = '50.5';
    p.days[0].exercises[0].sets[0].reps = '9';
    const s = setsOf(applyPlan(store, p, { idGen }).store, '2026-12-01')[0];
    expect([s.weight, s.reps, s.volume]).toEqual([50.5, 9, 454.5]);
  });
  it('an exercise note goes on the first set unless that set has its own', () => {
    const a = setsOf(run('12/1\nChest-Supported Rows (1st time doing them)\n20lb x 12\n20lb x 12').store, '2026-12-01');
    expect(a.map((x) => x.note)).toEqual(['1st time doing them', undefined]);
    const b = setsOf(run('12/1\nBench Press (milestone)\n45lb x 10 (warm up)').store, '2026-12-01');
    expect(b[0].note).toBe('warm up');
  });
  it('sets keep the order of the note, grouped under their exercise', () => {
    const s = setsOf(run('12/1\nBench Press\n45lb x 10\nSquat\n95lb x 5\n135lb x 5').store, '2026-12-01');
    expect(s.map((x) => x.exercise)).toEqual(['Bench Press', 'Barbell Squat', 'Barbell Squat']);
  });
  it('a note longer than 80 characters is cut', () => {
    const s = setsOf(run(`12/1\nBench Press\n45lb x 10 (${'x'.repeat(200)})`).store, '2026-12-01');
    expect(s[0].note.length).toBe(80);
  });
  it('failed attempts become a note on the last set (or are dropped if you switch that off)', () => {
    expect(setsOf(run('12/1\nBench Press\n115 x 3\n135 - failed\n135 - failed').store, '2026-12-01')[0].note).toBe('failed 135 x2');
    const store = mk();
    const p = planOf('12/1\nBench Press\n115 x 3 (smooth)\n135 - failed', store);
    expect(setsOf(applyPlan(store, p, { idGen }).store, '2026-12-01')[0].note).toBe('smooth; failed 135');
    p.days[0].exercises[0].failedAsNote = false;
    expect(setsOf(applyPlan(store, p, { idGen }).store, '2026-12-01')[0].note).toBe('smooth');
  });
  it('a lift with only failed attempts saves nothing and does not crash', () => {
    const { store, summary } = run('12/1\nBench Press\n135 - failed\nSquat\n95lb x 5');
    expect(setsOf(store, '2026-12-01')).toHaveLength(1);
    expect(summary.sets).toBe(1);
  });
  it('timed holds and cardio are counted as not saved', () => {
    const { summary } = run('12/1\nDead hangs\n20sec\n20sec\nBench Press\n45lb x 10\n.50 miles run');
    expect(summary.notSaved).toEqual({ timed: 2, cardio: 1 });
  });
  it('does not change the store you passed in', () => {
    const store = mk();
    const before = JSON.stringify(store);
    run('12/1\nBench Press\n45lb x 10', store);
    expect(JSON.stringify(store)).toBe(before);
  });
});

describe('applyPlan: personal records', () => {
  it('are worked out in date order across the whole import, whatever order the note was written in', () => {
    const { store } = run('12/8\nBench Press\n135lb x 1\n12/1\nBench Press\n115lb x 3\n120lb x 3');
    expect(setsOf(store, '2026-12-01').map((s) => s.isPr)).toEqual([false, true]);
    expect(setsOf(store, '2026-12-08')[0].isPr).toBe(true);
  });
  it('the first time a lift appears is a baseline, not a record', () => {
    const { store } = run('10/26\nBench Press\n45lb x 10');
    expect(setsOf(store, '2026-10-26')[0].isPr).toBe(false); // history before your starting totals: compared only with itself
  });
  it('a lighter set after a heavier one is not a record', () => {
    const { store } = run('12/1\nBench Press\n135lb x 5\n95lb x 5');
    expect(setsOf(store, '2026-12-01').map((s) => s.isPr)).toEqual([false, false]);
  });
});

describe('applyPlan: days', () => {
  it('a two-a-day is marked, a normal day is a single session, and the split is guessed from the muscles', () => {
    const { store } = run('12/1\nBench Press\n45lb x 10\nPart 2\nLat Pulldown\n50lb x 12\nLeg Curl\n50lb x 10\n12/2\nHammer Curl\n20lb x 10');
    expect(store.days['2026-12-01']).toMatchObject({ dayType: 'Two-a-Day', splitFocus: 'Push + Pull + Legs' });
    expect(store.days['2026-12-02']).toMatchObject({ dayType: 'Single Session', splitFocus: '' }); // arms alone: not guessed
  });
  it('never overwrites a split or day type you already set, or touches meals', () => {
    const store = mk({ '2026-12-01': D({ dayType: 'Rest Day', splitFocus: 'Mobility', meals: [{ id: 'm', name: 'Eggs', protein: 12, calories: 150, time: '' }] }) });
    const p = planOf('12/1\nBench Press\n45lb x 10', store);
    p.days[0].mode = 'add';
    const day = applyPlan(store, p, { idGen }).store.days['2026-12-01'];
    expect(day.dayType).toBe('Single Session'); // an empty-of-sets day takes the session type
    expect(day.splitFocus).toBe('Mobility');
    expect(day.meals).toHaveLength(1);
  });
  it('adding to a day that has sets keeps the old sets and its day type', () => {
    const old = { id: 'o', exercise: 'Bench Press', group: 'Chest', weight: 100, reps: 5, volume: 500 };
    const store = mk({ '2026-12-01': D({ dayType: 'Two-a-Day', sets: [old] }) });
    const p = planOf('12/1\nSquat\n95lb x 5', store);
    p.days[0].mode = 'add';
    const day = applyPlan(store, p, { idGen }).store.days['2026-12-01'];
    expect(day.sets).toHaveLength(2);
    expect(day.sets[0]).toEqual(old);
    expect(day.dayType).toBe('Two-a-Day');
  });
  it('a day left alone is not touched and is reported', () => {
    const old = { id: 'o', exercise: 'Bench Press', group: 'Chest', weight: 100, reps: 5, volume: 500 };
    const store = mk({ '2026-12-01': D({ sets: [old] }) });
    const { store: after, summary } = run('12/1\nBench Press\n45lb x 10', store);
    expect(setsOf(after, '2026-12-01')).toEqual([old]);
    expect(summary).toMatchObject({ days: 0, sets: 0, skippedDays: 1 });
  });
  it('a day you switch off is not imported', () => {
    const store = mk();
    const p = planOf('12/1\nBench Press\n45lb x 10\n12/2\nBench Press\n45lb x 10', store);
    p.days[0].include = false;
    const after = applyPlan(store, p, { idGen }).store;
    expect(after.days['2026-12-01']).toBeUndefined();
    expect(setsOf(after, '2026-12-02')).toHaveLength(1);
  });
  it('importing the same note twice does not double the sets', () => {
    const text = '12/1\nBench Press\n45lb x 10\n135lb x 8';
    const once = run(text).store;
    const twice = run(text, once);
    expect(setsOf(twice.store, '2026-12-01')).toHaveLength(2);
    expect(twice.summary.skippedDays).toBe(1);
  });
  it('the date you edit in the review is the date that is used', () => {
    const store = mk();
    const p = planOf('12/1\nBench Press\n45lb x 10', store);
    p.days[0].date = '2026-12-05';
    const after = applyPlan(store, p, { idGen }).store;
    expect(Object.keys(after.days)).toEqual(['2026-12-05']);
  });
});

describe('applyPlan: exercises and remembered spellings', () => {
  it('a new exercise is added to your list once, with the group you chose, and used by both days', () => {
    const store = mk();
    const p = planOf('12/1\nWrist Curls\n30lb x 10\n12/2\nWrist Curls\n30lb x 12', store);
    p.days[0].exercises[0].group = 'Arms / Grip';
    p.days[1].exercises[0].group = 'Arms / Grip';
    const { store: after, summary } = applyPlan(store, p, { idGen });
    expect(after.settings.customExercises.filter((e) => e.name === 'Wrist Curls')).toHaveLength(1);
    expect(summary.newExercises).toEqual(['Wrist Curls']);
    expect(allExercises(after.settings).some((e) => e.name === 'Wrist Curls' && e.group === 'Arms / Grip')).toBe(true);
    expect(setsOf(after, '2026-12-02')[0]).toMatchObject({ exercise: 'Wrist Curls', group: 'Arms / Grip' });
  });
  it('a spelling that was not an exact match is remembered, so next time it needs no questions', () => {
    const { store, summary } = run('12/1\nPec Fly\n55lb x 12');
    expect(store.settings.noteAliases[exerciseKey('Pec Fly')]).toBe('Pec Fly Machine');
    expect(summary.remembered).toBe(1);
    const next = planOf('12/2\nPec Fly\n55lb x 12', store);
    expect(next.days[0].exercises[0]).toMatchObject({ target: 'Pec Fly Machine', status: 'alias', confirmed: true });
  });
  it('an exact match is not stored as an alias', () => {
    expect(run('12/1\nBench Press\n45lb x 10').store.settings.noteAliases).toEqual({});
  });
  it('changing the match to something else is remembered for that spelling', () => {
    const store = mk();
    const p = planOf('12/1\nReverse grip ez bar curls\n30lb x 12', store);
    p.days[0].exercises[0].target = 'Hammer Curl';
    p.days[0].exercises[0].isNew = false;
    const after = applyPlan(store, p, { idGen }).store;
    expect(setsOf(after, '2026-12-01')[0]).toMatchObject({ exercise: 'Hammer Curl', group: 'Arms / Grip' });
    expect(planOf('12/9\nReverse grip ez bar curls\n30lb x 12', after).days[0].exercises[0]).toMatchObject({ target: 'Hammer Curl', status: 'alias' });
  });
  it('remembered spellings are capped', () => {
    const many = Object.fromEntries(Array.from({ length: MAX_ALIASES }, (_, i) => [`k${i}`, 'Bench Press']));
    const store = { ...mk(), settings: { ...mk().settings, noteAliases: many } };
    const after = applyPlan(store, planOf('12/1\nPec Fly\n55lb x 12', store), { idGen }).store;
    expect(Object.keys(after.settings.noteAliases)).toHaveLength(MAX_ALIASES);
  });
  it('a typed name that matches an existing exercise (any case) reuses it instead of duplicating', () => {
    const store = mk();
    const p = planOf('12/1\nWrist Curls\n30lb x 10', store);
    p.days[0].exercises[0].target = 'bench press';
    const s = setsOf(applyPlan(store, p, { idGen }).store, '2026-12-01')[0];
    expect(s).toMatchObject({ exercise: 'Bench Press', group: 'Chest' });
  });
});

describe('applyPlan: your starting totals', () => {
  const base = { baseVol: 280397.5, baseSets: 604, baseSessions: 28, baseTwoADay: 11, baseThroughDate: '2026-12-11' };
  const life = (s) => lifetimeStats(s, TODAY);
  it('importing days your totals already cover lowers the totals by exactly that much, so lifetime numbers do not change', () => {
    const store = mk({}, base);
    const before = life(store);
    const { store: after } = run('10/26\nBench Press\n100lb x 10\n100lb x 10\n10/27\nSquat\n100lb x 10\nPart 2\nLeg Curl\n50lb x 10', store);
    const lifeAfter = life(after);
    expect(after.settings).toMatchObject({ baseVol: 280397.5 - 3500, baseSets: 604 - 4, baseSessions: 26, baseTwoADay: 10 });
    expect(lifeAfter.sessions).toBe(before.sessions);
    expect(lifeAfter.twoADay).toBe(before.twoADay);
    expect(lifeAfter.avgVolPerSet).toBeCloseTo(before.avgVolPerSet, 9);
    expect(lifeAfter.avgSessionVol).toBeCloseTo(before.avgSessionVol, 9);
  });
  it('lifetime tonnage and sets are identical before and after (the whole point)', () => {
    const store = mk({}, base);
    const total = (s) => [s.settings.baseVol + Object.values(s.days).reduce((a, d) => a + d.sets.reduce((b, x) => b + x.volume, 0), 0), s.settings.baseSets + Object.values(s.days).reduce((a, d) => a + d.sets.length, 0)];
    const { store: after } = run('11/2\nBench Press\n115lb x 3\n95lb x 4\n11/4\nCable Row\n50lb x 14', store);
    expect(total(after)).toEqual(total(store));
  });
  it('days after your starting totals end are NOT subtracted (they are new)', () => {
    const store = mk({}, base);
    const { store: after } = run('12/12\nBench Press\n100lb x 10', store);
    expect(after.settings).toMatchObject({ baseVol: 280397.5, baseSets: 604, baseSessions: 28 });
  });
  it('can be switched off', () => {
    const store = mk({}, base);
    const { store: after } = run('10/26\nBench Press\n100lb x 10', store, { adjustBase: false });
    expect(after.settings).toMatchObject({ baseVol: 280397.5, baseSets: 604, baseSessions: 28 });
  });
  it('adding to a day that already counted as a session does not take a second session off', () => {
    const store = mk({ '2026-12-01': D({ sets: [{ id: 'o', exercise: 'Squat', group: 'Legs', weight: 100, reps: 5, volume: 500 }] }) }, base);
    const p = planOf('12/1\nBench Press\n100lb x 10', store);
    p.days[0].mode = 'add';
    const after = applyPlan(store, p, { idGen }).store;
    expect(after.settings.baseSessions).toBe(28);
    expect(after.settings.baseSets).toBe(603);
    expect(after.settings.baseVol).toBe(280397.5 - 1000);
  });
  it('the totals never go below zero', () => {
    const store = mk({}, { baseVol: 100, baseSets: 1, baseSessions: 0, baseTwoADay: 0, baseThroughDate: '2026-12-11' });
    const { store: after } = run('10/26\nBench Press\n100lb x 10\n100lb x 10', store);
    expect(after.settings).toMatchObject({ baseVol: 0, baseSets: 0, baseSessions: 0, baseTwoADay: 0 });
  });
  it('a cardio-only or timed-only day changes no totals', () => {
    const store = mk({}, base);
    const { store: after } = run('10/29\nDead hangs\n20sec\n.50 miles run', store);
    expect(after.settings.baseSessions).toBe(28);
  });
});

describe('settings for importing', () => {
  it('have safe defaults and survive damaged data', () => {
    expect(mk().settings).toMatchObject({ baseThroughDate: '2026-12-11', noteAliases: {} });
    const s = mk({}, { baseThroughDate: 'soon', noteAliases: { good: 'Bench Press', bad: 5, '': 'x', [`${'k'.repeat(90)}`]: 'x' } }).settings;
    expect(s.baseThroughDate).toBe('2026-12-11');
    expect(s.noteAliases).toEqual({ good: 'Bench Press' });
    expect(mk({}, { noteAliases: [1, 2] }).settings.noteAliases).toEqual({});
  });
  it('remembered spellings travel with a backup', () => {
    const { store } = run('12/1\nPec Fly\n55lb x 12');
    expect(Object.values(parseBackupJSON(buildBackupJSON(store)).settings.noteAliases)).toEqual(['Pec Fly Machine']);
  });
});

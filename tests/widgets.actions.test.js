import { describe, it, expect } from 'vitest';
import { buildProgress, buildSnapshot, buildWorkout, pickStaples, validateTemplateId } from '../src/logic/widgetSnapshot';
import { APPLIED_KEEP_MS, applyWidgetActions, validateAction, widgetMealId } from '../src/logic/widgetActions';
import { buildBackupJSON, emptyDay, normalizeStore, parseBackupJSON } from '../src/storage';
import { addDays } from '../src/logic/dates';

const T = '2026-12-13';
const Y = addDays(T, -1);
const day = (o = {}) => ({ ...emptyDay(), ...o });
const sets = (exercise, w, r, n = 3) => Array.from({ length: n }, (_, i) => ({ id: `${exercise}-${w}-${r}-${i}`, exercise, group: 'Chest', weight: w, reps: r, volume: w * r }));
const mk = (days = {}, extra = {}) => normalizeStore({ days, ...extra });
const A = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const meal = (n, o = {}) => ({ id: A(n), type: 'meal', date: T, at: 1765627200000, name: 'Greek yogurt', protein: 14, calories: 90, carbs: 6, fats: 0, undoOf: '', ...o });
const undo = (n, of, o = {}) => ({ id: A(n), type: 'undo', date: T, at: 1765627300000, name: 'Greek yogurt', protein: 14, calories: 90, carbs: 6, fats: 0, undoOf: A(of), ...o });

describe('next workout (rotation)', () => {
  it('starts at the first template when nothing has been trained', () => {
    const w = buildWorkout(mk(), T);
    expect(w.templateName).toBe('Push A');
    expect(w.items).toHaveLength(4);
    expect(w.items[0]).toMatchObject({ name: 'Bench Press', last: 'first time', hint: '3×6–10' });
  });
  it.each([
    ['tpl-push-a', 'Pull A'],
    ['tpl-pull-a', 'Legs A'],
    ['tpl-legs-a', 'Push A']
  ])('after training %s the next workout is %s (wraps around)', (trained, next) => {
    const store = mk({ [Y]: day({ templateId: trained, sets: sets('Bench Press', 135, 8) }) });
    expect(buildWorkout(store, T).templateName).toBe(next);
  });
  it('a template you started but logged no sets for does not count as trained', () => {
    expect(buildWorkout(mk({ [Y]: day({ templateId: 'tpl-push-a', sets: [] }) }), T).templateName).toBe('Push A');
  });
  it('ignores days in the future and uses the most recent trained day', () => {
    const store = mk({ [addDays(T, -3)]: day({ templateId: 'tpl-push-a', sets: sets('Bench Press', 135, 8) }), [Y]: day({ templateId: 'tpl-pull-a', sets: sets('Lat Pulldown', 100, 10) }), [addDays(T, 2)]: day({ templateId: 'tpl-legs-a', sets: sets('Leg Curl', 80, 10) }) });
    expect(buildWorkout(store, T).templateName).toBe('Legs A'); // after Pull A, the future Legs day is ignored
  });
  it('shows last performance and a double-progression suggestion', () => {
    const store = mk({ [Y]: day({ templateId: 'tpl-legs-a', sets: sets('Bench Press', 140, 10) }) });
    const bench = buildWorkout(store, T).items[0];
    expect(bench.last).toBe('140×10 · 140×10 · 140×10');
    expect(bench.hint).toBe('↑ 145 × 6–10'); // hit the top of the range on every set -> add weight
  });
  it('stays at the weight when the top of the range was not reached', () => {
    const store = mk({ [Y]: day({ templateId: 'tpl-legs-a', sets: sets('Bench Press', 140, 7) }) });
    expect(buildWorkout(store, T).items[0].hint).toBe('140 × 6–10');
  });
  it('last session is strictly before today', () => {
    const store = mk({ [T]: day({ sets: sets('Bench Press', 150, 8) }), [Y]: day({ sets: sets('Bench Press', 140, 8) }) });
    expect(buildWorkout(store, T).items[0].last).toBe('140×8 · 140×8 · 140×8');
  });
  it('bodyweight lifts say BW', () => {
    const store = mk({ [Y]: day({ templateId: 'tpl-pull-a', sets: sets('Hanging Leg Raises', 0, 15) }) });
    const legs = buildWorkout(store, T); // next is Legs A, which contains Hanging Leg Raises
    expect(legs.items.length).toBeGreaterThan(0);
    const hl = buildWorkout({ ...store, templates: [{ id: 't1', name: 'Core', exercises: [{ exercise: 'Hanging Leg Raises', group: 'Core / Abs', sets: 3, repMin: 8, repMax: 15 }] }] }, T).items[0];
    expect(hl.hint).toBe('↑ BW × 8–15');
  });
  it('skips templates with unusable ids and returns null with no templates', () => {
    const store = mk();
    store.templates = [{ id: 'bad id!', name: 'Nope', exercises: [] }, { id: 'ok-1', name: 'Fine', exercises: [{ exercise: 'Bench Press', group: 'Chest', sets: 3, repMin: 8, repMax: 12 }] }];
    expect(buildWorkout(store, T).templateId).toBe('ok-1');
    store.templates = [];
    expect(buildWorkout(store, T)).toBeNull();
  });
});

describe('quick-log foods', () => {
  const foods = (n) => Array.from({ length: n }, (_, i) => ({ id: `f${i}`, name: `Food ${i}`, protein: i, calories: i * 10, carbs: 0, fats: 0, uses: n - i, lastUsed: T }));
  it('pinned foods come first, in order, topped up with the most frequent', () => {
    const store = mk(); store.foods = foods(8); store.settings.widgetStapleIds = ['f5', 'f2'];
    expect(pickStaples(store).map((f) => f.id)).toEqual(['f5', 'f2', 'f0', 'f1']);
  });
  it('never more than four, never duplicates', () => {
    const store = mk(); store.foods = foods(8); store.settings.widgetStapleIds = ['f1', 'f1', 'f2', 'f3', 'f4', 'f5'];
    const ids = pickStaples(store).map((f) => f.id);
    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
  });
  it('ignores pinned ids that no longer exist and foods with unsafe ids or empty names', () => {
    const store = mk(); store.foods = [...foods(2), { id: 'bad|id', name: 'X', protein: 1, calories: 1 }, { id: 'blank', name: '  ', protein: 1, calories: 1 }]; store.settings.widgetStapleIds = ['gone'];
    expect(pickStaples(store).map((f) => f.id)).toEqual(['f0', 'f1']);
  });
  it('captures integer, bounded values', () => {
    const store = mk(); store.foods = [{ id: 'a', name: 'Big', protein: 24.6, calories: 99999999, carbs: -5, fats: 'x', uses: 1 }];
    expect(pickStaples(store)[0]).toMatchObject({ protein: 25, calories: 20000, carbs: 0, fats: 0 });
  });
  it('clips long names', () => {
    const store = mk(); store.foods = [{ id: 'a', name: 'x'.repeat(100), protein: 1, calories: 1, uses: 1 }];
    expect(pickStaples(store)[0].name).toHaveLength(40);
  });
});

describe('trend weight block', () => {
  const weigh = (offset, w) => [addDays(T, offset), day({ weight: String(w) })];
  it('is null without recent weigh-ins', () => {
    expect(buildProgress(mk(), T)).toBeNull();
    expect(buildProgress(mk({ [addDays(T, -60)]: day({ weight: '170' }) }), T)).toBeNull();
  });
  it('builds ordered offsets, integer tenths, a rate and the goal', () => {
    const entries = [-20, -16, -12, -8, -4, 0].map((o, i) => weigh(o, 165 - i * 0.6));
    const p = buildProgress(mk(Object.fromEntries(entries)), T);
    expect(p.px).toEqual([-20, -16, -12, -8, -4, 0]);
    expect(p.py.every((n) => Number.isInteger(n))).toBe(true);
    expect(p.trend10).toBe(p.py[p.py.length - 1]);
    expect(p.hasRate).toBe(true);
    expect(p.rate100).toBeLessThan(0);
    expect(p.goal10).toBe(1610);
    expect(p.scaleDate).toBe(T);
    expect(p.scale10).toBe(1620);
  });
  it('caps the series at 30 points and ignores future days', () => {
    const entries = Array.from({ length: 40 }, (_, i) => weigh(-i, 160 + (i % 3) * 0.1));
    entries.push(weigh(3, 999));
    const p = buildProgress(mk(Object.fromEntries(entries)), T);
    expect(p.px.length).toBeLessThanOrEqual(30);
    expect(Math.max(...p.px)).toBeLessThanOrEqual(0);
    expect(p.trend10).toBeLessThan(2000);
  });
  it('a single weigh-in has a value but no rate', () => {
    const p = buildProgress(mk({ [T]: day({ weight: '161.4' }) }), T);
    expect(p).toMatchObject({ trend10: 1614, hasRate: false, rate100: 0 });
  });
});

describe('snapshot assembly', () => {
  it('carries staples, workout, progress and the applied ids', () => {
    const store = mk({ [T]: day({ weight: '161', meals: [{ id: 'm', name: 'Eggs', protein: 12, calories: 150 }] }) });
    const snap = buildSnapshot(store, T, { applied: [A(1), 'bad id', A(2)] });
    expect(snap.applied).toEqual([A(1), A(2)]);
    expect(snap.staples.length).toBeGreaterThan(0);
    expect(snap.workout.templateName).toBe('Push A');
    expect(snap.progress.trend10).toBe(1610);
  });
  it('caps applied ids at 50', () => {
    const ids = Array.from({ length: 80 }, (_, i) => A(i + 1));
    expect(buildSnapshot(mk(), T, { applied: ids }).applied).toHaveLength(50);
  });
  it('omits progress when there is no weight, workout when there are no templates', () => {
    const store = mk(); store.templates = [];
    const snap = buildSnapshot(store, T);
    expect(snap.progress).toBeUndefined();
    expect(snap.workout).toBeUndefined();
  });
  it('validates template ids', () => {
    expect(validateTemplateId('tpl-push-a')).toBe('tpl-push-a');
    ['', 'a b', '../x', 'a|b', 5, null].forEach((t) => expect(validateTemplateId(t)).toBeNull());
  });
});

describe('validateAction', () => {
  it('accepts a good meal and a good undo', () => {
    expect(validateAction(meal(1))).toMatchObject({ id: A(1), type: 'meal', protein: 14 });
    expect(validateAction(undo(2, 1))).toMatchObject({ type: 'undo', undoOf: A(1) });
  });
  it.each([
    ['null', null], ['not an object', 'x'], ['bad id', meal(1, { id: 'a b' })], ['bad type', meal(1, { type: 'delete' })],
    ['bad date', meal(1, { date: 'yesterday' })], ['negative protein', meal(1, { protein: -1 })], ['fractional calories', meal(1, { calories: 1.5 })],
    ['huge calories', meal(1, { calories: 999999 })], ['empty name', meal(1, { name: '  ' })], ['name too long', meal(1, { name: 'x'.repeat(81) })],
    ['string macros', meal(1, { protein: '14' })], ['undo without target', undo(2, 1, { undoOf: '' })], ['bad time', meal(1, { at: -5 })]
  ])('rejects %s', (_n, a) => {
    expect(validateAction(a)).toBeNull();
  });
});

describe('applyWidgetActions: your data stays correct however often an action is delivered', () => {
  it('adds the meal with a deterministic id, and records the applied id in the SAME store', () => {
    const r = applyWidgetActions(mk(), [meal(1)]);
    const m = r.store.days[T].meals[0];
    expect(m).toMatchObject({ id: widgetMealId(A(1)), name: 'Greek yogurt', protein: 14, calories: 90, source: 'widget' });
    expect(r.store.widgetApplied.map((a) => a.id)).toContain(A(1));
    expect(r.newlyApplied).toEqual([A(1)]);
  });
  it('is idempotent: delivering the same action again changes nothing', () => {
    const once = applyWidgetActions(mk(), [meal(1)]).store;
    const twice = applyWidgetActions(once, [meal(1)]);
    expect(twice.store.days[T].meals).toHaveLength(1);
    expect(twice.alreadyApplied).toEqual([A(1)]);
    expect(twice.newlyApplied).toEqual([]);
  });
  it('the same id twice in ONE batch is applied once', () => {
    expect(applyWidgetActions(mk(), [meal(1), meal(1)]).store.days[T].meals).toHaveLength(1);
  });
  it('two separate taps of the same food are two meals', () => {
    expect(applyWidgetActions(mk(), [meal(1), meal(2)]).store.days[T].meals).toHaveLength(2);
  });
  it('lands on the day of the TAP, not the day it is applied', () => {
    const r = applyWidgetActions(mk(), [meal(1, { date: Y })]);
    expect(r.store.days[Y].meals).toHaveLength(1);
    expect(r.store.days[T]).toBeUndefined();
  });
  it('bumps the saved food usage so frequent foods stay accurate', () => {
    const base = mk(); base.foods = [{ id: 'f1', name: 'Greek yogurt', protein: 14, calories: 90, carbs: 0, fats: 0, uses: 4, lastUsed: Y }];
    const r = applyWidgetActions(base, [meal(1)]);
    expect(r.store.foods.find((f) => f.name === 'Greek yogurt').uses).toBe(5);
  });
  it('does not touch any other day, setting or photo', () => {
    const base = mk({ [Y]: day({ meals: [{ id: 'x', name: 'Old', protein: 1, calories: 1 }] }) }); base.photos = [{ id: 'p' }];
    const r = applyWidgetActions(base, [meal(1)]);
    expect(r.store.days[Y]).toBe(base.days[Y]);
    expect(r.store.settings).toBe(base.settings);
    expect(r.store.photos).toBe(base.photos);
  });
  it('a meal you deleted in the app is NOT resurrected by a replay', () => {
    const applied = applyWidgetActions(mk(), [meal(1)]).store;
    const deleted = { ...applied, days: { ...applied.days, [T]: { ...applied.days[T], meals: [] } } };
    expect(applyWidgetActions(deleted, [meal(1)]).store.days[T].meals).toHaveLength(0);
  });
  it('an edited widget meal keeps your edit when the action is replayed', () => {
    const applied = applyWidgetActions(mk(), [meal(1)]).store;
    const edited = { ...applied, days: { ...applied.days, [T]: { ...applied.days[T], meals: applied.days[T].meals.map((m) => ({ ...m, protein: 99 })) } } };
    expect(applyWidgetActions(edited, [meal(1)]).store.days[T].meals[0].protein).toBe(99);
  });

  it('undo removes exactly that meal and leaves the others', () => {
    const base = applyWidgetActions(mk(), [meal(1), meal(2)]).store;
    const r = applyWidgetActions(base, [undo(3, 1)]);
    expect(r.store.days[T].meals.map((m) => m.id)).toEqual([widgetMealId(A(2))]);
  });
  it('undo finds the meal even if it sits on a different day than the undo is stamped with', () => {
    const base = applyWidgetActions(mk(), [meal(1, { date: Y })]).store;
    expect(applyWidgetActions(base, [undo(3, 1)]).store.days[Y].meals).toHaveLength(0);
  });
  it('undo is idempotent and never removes anything twice', () => {
    const base = applyWidgetActions(mk(), [meal(1), meal(2)]).store;
    const once = applyWidgetActions(base, [undo(3, 1)]).store;
    const twice = applyWidgetActions(once, [undo(3, 1)]);
    expect(twice.store.days[T].meals).toHaveLength(1);
    expect(twice.alreadyApplied).toEqual([A(3)]);
  });
  it('an undo that arrives before its meal tombstones it, so the meal can never appear later', () => {
    const r = applyWidgetActions(mk(), [undo(3, 1)]).store;
    expect(r.widgetApplied.map((a) => a.id)).toContain(A(1));
    expect(applyWidgetActions(r, [meal(1)]).store.days[T]).toBeUndefined();
  });
  it('meal + undo in one batch ends with no meal', () => {
    expect(applyWidgetActions(mk(), [meal(1), undo(2, 1)]).store.days[T].meals).toHaveLength(0);
  });

  it('prunes old applied ids but NEVER while their action is still pending', () => {
    const old = 1_000;
    const base = { ...mk(), widgetApplied: [{ id: A(1), at: old }, { id: A(2), at: old }, { id: A(3), at: Date.now() }] };
    const now = old + APPLIED_KEEP_MS + 5000;
    const r = applyWidgetActions(base, [], { now, pendingIds: [A(2)] });
    expect(r.store.widgetApplied.map((a) => a.id).sort()).toEqual([A(2), A(3)].sort());
    expect(r.store.widgetApplied.some((a) => a.id === A(1))).toBe(false); // old and not pending: pruned
    expect(r.store.widgetApplied.some((a) => a.id === A(2))).toBe(true); // old but still pending: kept
  });
});

describe('backup compatibility', () => {
  it('widget bookkeeping is never written into a backup file', () => {
    const store = { ...mk({ [T]: day({ meals: [{ id: 'm', name: 'x', protein: 1, calories: 1 }] }) }), widgetApplied: [{ id: A(1), at: 5 }] };
    const json = buildBackupJSON(store);
    expect(json).not.toMatch(/widgetApplied/);
    expect(parseBackupJSON(json).widgetApplied).toEqual([]);
  });
  it('pinned foods and the setting travel with a backup', () => {
    const store = mk(); store.settings.widgetStapleIds = ['seed-0'];
    expect(parseBackupJSON(buildBackupJSON(store)).settings.widgetStapleIds).toEqual(['seed-0']);
  });
  it('a save from before widgets existed still loads, with empty bookkeeping', () => {
    const old = normalizeStore({ days: {}, settings: { goalWeight: 160 } });
    expect(old.widgetApplied).toEqual([]);
    expect(old.settings.widgetStapleIds).toEqual([]);
  });
  it('damaged bookkeeping entries are dropped, good ones kept', () => {
    const st = normalizeStore({ days: {}, widgetApplied: [{ id: A(1), at: 5 }, { id: 5 }, null, { id: 'x' }, 'str'] });
    expect(st.widgetApplied).toEqual([{ id: A(1), at: 5 }]);
  });
  it('pinned ids are limited to four strings', () => {
    expect(normalizeStore({ days: {}, settings: { widgetStapleIds: ['a', 'b', 'c', 'd', 'e', 5, null] } }).settings.widgetStapleIds).toEqual(['a', 'b', 'c', 'd']);
  });
});

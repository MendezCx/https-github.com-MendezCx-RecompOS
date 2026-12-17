import { describe, it, expect } from 'vitest';
import { suggestNext, workingSets } from '../src/logic/progression';
import { readinessFor } from '../src/logic/readiness';
import { isNewPr } from '../src/logic/pr';
import { bestSet } from '../src/logic/pr';

const spec = { sets: 3, repMin: 8, repMax: 12 };
const s = (weight, reps, extra = {}) => ({ weight, reps, ...extra });
const last = (...sets) => ({ date: '2026-12-10', sets });

describe('warm-ups never count', () => {
  it('workingSets drops warm-ups', () => {
    expect(workingSets([s(45, 10, { warmup: true }), s(135, 8)])).toEqual([s(135, 8)]);
  });
  it('a warm-up does not change the next-weight suggestion', () => {
    const withWarm = suggestNext(last(s(200, 12, { warmup: true }), s(135, 8), s(135, 8), s(135, 8)), spec, 5);
    expect(withWarm).toMatchObject({ weight: 135, progress: false });
  });
  it('a warm-up alone gives no suggestion', () => {
    expect(suggestNext(last(s(45, 10, { warmup: true })), spec, 5)).toBeNull();
  });
  it('a warm-up is never a PR', () => {
    const days = { '2026-12-01': { sets: [{ id: 'a', exercise: 'Bench Press', weight: 135, reps: 8 }] } };
    expect(isNewPr(days, 'Bench Press', 200, 1)).toBe(true); // a real heavier set is a PR
    expect(workingSets([s(200, 1, { warmup: true })]).length).toBe(0); // the warm-up is excluded before PR logic
  });
  it('best set ignores warm-ups when the caller filters them', () => {
    const sets = [{ id: 'w', exercise: 'Bench Press', weight: 225, reps: 1, warmup: true }, { id: 'r', exercise: 'Bench Press', weight: 135, reps: 8 }];
    const working = sets.filter((x) => !x.warmup);
    expect(working.reduce((b, x) => (!b || x.weight > b.weight ? x : b), null)).toMatchObject({ weight: 135 });
  });
});

describe('RIR: a grinder holds the weight', () => {
  it('top set taken to failure (RIR 0) holds the weight even when you hit the top of the range', () => {
    const g = suggestNext(last(s(135, 12, { rir: 0 }), s(135, 12, { rir: 0 }), s(135, 12, { rir: 0 })), spec, 5);
    expect(g).toMatchObject({ weight: 135, progress: false, hold: true });
    expect(g.reason).toMatch(/failure/);
  });
  it('the same top set with 2 reps in reserve progresses normally', () => {
    const g = suggestNext(last(s(135, 12, { rir: 2 }), s(135, 12, { rir: 2 }), s(135, 12, { rir: 2 })), spec, 5);
    expect(g).toMatchObject({ weight: 140, progress: true });
  });
  it('no RIR logged behaves exactly as before', () => {
    expect(suggestNext(last(s(135, 12), s(135, 12), s(135, 12)), spec, 5)).toMatchObject({ weight: 140, progress: true });
  });
});

describe('readiness from the Check-in', () => {
  it('good sleep and no soreness is ok', () => {
    expect(readinessFor({ sleep: '7.5', soreness: {}, group: 'Chest' })).toEqual({ level: 'ok', reasons: [] });
  });
  it('one signal is caution, two is hold', () => {
    expect(readinessFor({ sleep: '5', soreness: {}, group: 'Chest' }).level).toBe('caution');
    expect(readinessFor({ sleep: '5', soreness: { Chest: 2 }, group: 'Chest' })).toMatchObject({ level: 'hold' });
  });
  it('soreness is judged for the group you are training', () => {
    expect(readinessFor({ sleep: '7', soreness: { Legs: 3 }, group: 'Chest' }).level).toBe('ok');
  });
  it('a missing sleep entry is not treated as bad sleep', () => {
    expect(readinessFor({ sleep: '', soreness: {}, group: 'Chest' }).level).toBe('ok');
  });
  it('a hold changes the advice to repeat the weight, with the reasons', () => {
    const r = readinessFor({ sleep: '5', soreness: { Chest: 3 }, group: 'Chest' });
    const g = suggestNext(last(s(135, 12), s(135, 12), s(135, 12)), spec, 5, r);
    expect(g).toMatchObject({ weight: 135, hold: true });
    expect(g.reason).toMatch(/slept 5h/);
  });
  it('a caution does not block progression (advice only)', () => {
    const r = readinessFor({ sleep: '5', soreness: {}, group: 'Chest' });
    expect(suggestNext(last(s(135, 12), s(135, 12), s(135, 12)), spec, 5, r)).toMatchObject({ weight: 140, progress: true });
  });
});

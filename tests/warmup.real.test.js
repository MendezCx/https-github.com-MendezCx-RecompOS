import { describe, it, expect } from 'vitest';
import { isNewPr, bestSet } from '../src/logic/pr';
import { weeklyMuscle } from '../src/logic/muscle';

const days = (sets) => ({ '2026-12-08': { sets } });
const set = (o) => ({ id: Math.random().toString(36).slice(2), exercise: 'Bench Press', group: 'Chest', weight: 135, reps: 8, ...o });

describe('the real PR and best-set code ignores warm-ups', () => {
  it('a warm-up in history is not a baseline', () => {
    const d = days([set({ weight: 225, reps: 1, warmup: true }), set({ weight: 135, reps: 8 })]);
    expect(isNewPr(d, 'Bench Press', 140, 8)).toBe(true);
    expect(isNewPr(d, 'Bench Press', 135, 8)).toBe(false);
  });
  it('logging a warm-up is never a PR, even a heavy one', () => {
    expect(isNewPr({}, 'Bench Press', 300, 5, 0, null, true)).toBe(false);
    expect(isNewPr(days([set({ weight: 135, reps: 8 })]), 'Bench Press', 300, 5, 0, null, true)).toBe(false);
  });
  it('best set skips warm-ups', () => {
    const d = days([set({ weight: 225, reps: 1, warmup: true }), set({ weight: 135, reps: 8 })]);
    expect(bestSet(d, 'Bench Press')).toMatchObject({ weight: 135, reps: 8 });
  });
  it('a warm-up does not count toward weekly hard sets', () => {
    const d = days([set({ warmup: true }), set({})]);
    expect(weeklyMuscle(d, '2026-12-07', []).Chest.direct).toBe(1);
  });
  it('an old set saved without the flag behaves as a working set', () => {
    expect(isNewPr(days([set({ weight: 135, reps: 8 })]), 'Bench Press', 136, 8)).toBe(true);
  });
});

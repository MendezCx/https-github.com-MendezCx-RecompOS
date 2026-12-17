import { describe, it, expect } from 'vitest';
import { isNewPr } from '../src/logic/pr';

const day = (...sets) => ({ '2026-12-01': { sets: sets.map(([exercise, weight, reps], i) => ({ id: `s${i}`, exercise, weight, reps })) } });

describe('PR = heaviest set for that lift', () => {
  it('a heavier set is a PR even with fewer reps', () => {
    expect(isNewPr(day(['Bench Press', 90, 8]), 'Bench Press', 95, 3)).toBe(true);
  });
  it('90 x 8 beats 90 x 7 (tie on weight goes to more reps)', () => {
    expect(isNewPr(day(['Bench Press', 90, 7]), 'Bench Press', 90, 8)).toBe(true);
  });
  it('repeating exactly 90 x 7 is not a PR', () => {
    expect(isNewPr(day(['Bench Press', 90, 7]), 'Bench Press', 90, 7)).toBe(false);
  });
  it('a lighter set is not a PR even with more reps', () => {
    expect(isNewPr(day(['Bench Press', 90, 7]), 'Bench Press', 80, 20)).toBe(false);
  });
  it('the first set of a lift with no history is not a PR when there is a baseline', () => {
    expect(isNewPr({}, 'Bench Press', 90, 7, 0)).toBe(false);
  });
  it('bodyweight lifts compare by reps', () => {
    expect(isNewPr(day(['Pull-up', 0, 8]), 'Pull-up', 0, 9)).toBe(true);
    expect(isNewPr(day(['Pull-up', 0, 8]), 'Pull-up', 0, 8)).toBe(false);
  });
  it('the set being edited is excluded from its own comparison', () => {
    // s0 is 90x7 and is being edited to 90x8; s1 is 90x7 and must be the only comparison.
    const d = day(['Bench Press', 90, 7], ['Bench Press', 90, 7]);
    expect(isNewPr(d, 'Bench Press', 90, 8, 0, 's0')).toBe(true);
    expect(isNewPr(d, 'Bench Press', 90, 7, 0, 's0')).toBe(false);
  });
});

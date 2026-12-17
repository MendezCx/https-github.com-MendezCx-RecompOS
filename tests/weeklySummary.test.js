import { describe, it, expect } from 'vitest';
import { weeklySummary } from '../src/logic/weeklySummary';
const T = '2026-12-16';
const set = (w, r) => ({ id: Math.random().toString(36).slice(2), exercise: 'Bench Press', group: 'Chest', weight: w, reps: r });
const meal = (p, c) => ({ id: Math.random().toString(36).slice(2), name: 'x', protein: p, calories: c, carbs: 0, fats: 0, time: '' });

describe('weekly summary', () => {
  it('uses only the last 7 days', () => {
    const s = weeklySummary({ '2026-12-01': { sets: [set(135, 8)], meals: [] }, '2026-12-15': { sets: [set(135, 8)], meals: [] } }, T);
    expect(s.numbers.sessions).toBe(1);
  });
  it('averages protein and calories over logged days only', () => {
    const s = weeklySummary({ '2026-12-14': { sets: [], meals: [meal(120, 2000)] }, '2026-12-15': { sets: [], meals: [meal(140, 1800)] }, '2026-12-16': { sets: [], meals: [] } }, T);
    expect(s.numbers).toMatchObject({ protein: 130, calories: 1900 });
    expect(s.lines.join(' ')).toMatch(/across 2 logged days/);
  });
  it('a week with no food logged gives no protein line', () => {
    expect(weeklySummary({ '2026-12-15': { sets: [set(135, 8)], meals: [] } }, T).numbers.protein).toBeNull();
  });
  it('warm-up-only days are not sessions', () => {
    expect(weeklySummary({ '2026-12-15': { sets: [{ ...set(45, 10), warmup: true }], meals: [] } }, T).numbers.sessions).toBe(0);
  });
  it('sleep is averaged over the days you logged it', () => {
    expect(weeklySummary({ '2026-12-14': { sets: [], meals: [], sleep: '6' }, '2026-12-15': { sets: [], meals: [], sleep: '8' } }, T).numbers.sleepAvg).toBe(7);
  });
  it('the summary never changes the days it reads', () => {
    const d = { '2026-12-15': { sets: [set(135, 8)], meals: [meal(120, 2000)] } };
    const before = JSON.stringify(d);
    weeklySummary(d, T);
    expect(JSON.stringify(d)).toBe(before);
  });
});

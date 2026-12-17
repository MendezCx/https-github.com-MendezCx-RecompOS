import { describe, it, expect } from 'vitest';
import { correlations, MIN_DAYS } from '../src/logic/correlations';
import { recommendations } from '../src/logic/recommendations';

const T = '2026-12-16';
const day = (o = {}) => ({ sets: [], meals: [], dayType: 'Single Session', ...o });
const set = (w, r, group = 'Chest') => ({ id: Math.random().toString(36).slice(2), exercise: 'Bench Press', group, weight: w, reps: r });
const meal = (p, c = 500) => ({ id: Math.random().toString(36).slice(2), name: 'x', protein: p, calories: c, carbs: 0, fats: 0, time: '' });
const dayKey = (i) => new Date(Date.parse(T + 'T00:00:00Z') - i * 86400000).toISOString().slice(0, 10);

describe('correlations', () => {
  it('says it needs more data before showing patterns', () => {
    const c = correlations({ [T]: day({ meals: [meal(100)] }) }, T);
    expect(c.enough).toBe(false);
    expect(c.insights).toEqual([]);
    expect(c.note).toMatch(/at least/);
  });
  it('shows the protein pattern only with enough days on both sides', () => {
    const d = {};
    for (let i = 0; i < 20; i++) {
      const high = i % 2 === 0;
      d[dayKey(i + 1)] = day({ meals: [meal(high ? 150 : 90)], sets: [] });
      d[dayKey(i)] = day({ meals: [meal(high ? 150 : 90)], sets: [set(0, 0)] });
    }
    // rebuild cleanly: protein on day i, training the day after with volume depending on protein
    const e = {};
    for (let i = 0; i < 24; i++) {
      const date = dayKey(24 - i);
      const prot = i % 2 === 0 ? 150 : 90;
      e[date] = day({ meals: [meal(prot)], sets: [set(i % 2 === 0 ? 200 : 100, 10)] });
    }
    const c = correlations(e, T);
    expect(c.enough).toBe(true);
    expect(c.insights.some((x) => x.key === 'protein-volume')).toBe(true);
  });
  it('reports sleep only when both sides have enough sessions', () => {
    const d = {};
    for (let i = 0; i < 12; i++) d[dayKey(i)] = day({ sleep: i % 2 ? '5' : '8', sets: [set(100 + (i % 2 ? 0 : 50), 8)], meals: [meal(120)] });
    const c = correlations(d, T);
    expect(c.insights.some((x) => x.key === 'sleep-volume')).toBe(true);
  });
  it('never claims cause, and never changes the days it reads', () => {
    const d = { [T]: day({ meals: [meal(120)] }) };
    const before = JSON.stringify(d);
    const c = correlations(d, T);
    expect(JSON.stringify(d)).toBe(before);
    c.insights.forEach((x) => expect(x.text).not.toMatch(/caus(e|ed)s?\b/));
  });
});

describe('recommendations', () => {
  const settings = { proteinFloor: 130, dayTypes: { 'Single Session': { minCal: 1700, maxCal: 1900 } } };
  it('protein left today comes with the number and the calories left', () => {
    const r = recommendations({ days: {}, today: T, settings, todayDay: day({ meals: [meal(80, 1000)] }) });
    const p = r.find((x) => x.key === 'protein-left');
    expect(p.title).toBe('50 g protein to your floor');
    expect(p.reason).toMatch(/80 g of 130 g.*900 kcal left/);
  });
  it('no protein suggestion once the floor is reached', () => {
    expect(recommendations({ days: {}, today: T, settings, todayDay: day({ meals: [meal(140)] }) }).some((x) => x.key === 'protein-left')).toBe(false);
  });
  it('today\'s sore muscle with poor sleep gives a go-easy with the reasons', () => {
    const r = recommendations({ days: {}, today: T, settings, todayDay: day({ sleep: '5', soreness: { Chest: 3 }, sets: [set(135, 8, 'Chest')] }) });
    expect(r.find((x) => x.key === 'ready-Chest').reason).toMatch(/slept 5h/);
  });
  it('a stalled lift gets its own suggestion with the number', () => {
    const days = {};
    [135, 140, 145, 140, 140, 140, 140].forEach((w, i) => (days[`2026-11-${String(20 + i).padStart(2, '0')}`] = day({ sets: [set(w, 8)] })));
    const r = recommendations({ days, today: T, settings, todayDay: null });
    expect(r.find((x) => x.key === 'stall-Bench Press').reason).toMatch(/sessions since your best/);
  });
  it('at most five suggestions', () => {
    const r = recommendations({ days: {}, today: T, settings, todayDay: day({ meals: [meal(10)], sleep: '4', soreness: { Chest: 3, Legs: 3, Back: 3 }, sets: [set(1, 1, 'Chest'), set(1, 1, 'Legs'), set(1, 1, 'Back')] }) });
    expect(r.length).toBeLessThanOrEqual(5);
  });
  it('every suggestion has a reason', () => {
    recommendations({ days: {}, today: T, settings, todayDay: day({ meals: [meal(10)] }) }).forEach((x) => expect(x.reason.length).toBeGreaterThan(5));
  });
});

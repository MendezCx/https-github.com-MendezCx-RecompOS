import { describe, it, expect } from 'vitest';
import { deloadAdvice, recentSessions } from '../src/logic/deload';

const T = '2026-12-16';
const set = (exercise, weight, reps, group = 'Chest') => ({ id: Math.random().toString(36).slice(2), exercise, group, weight, reps });
const day = (sets, extra = {}) => ({ sets, ...extra });

describe('deload advice', () => {
  it('needs at least 3 sessions in the last 14 days', () => {
    expect(deloadAdvice({ '2026-12-14': day([set('Bench Press', 135, 8)]) }, T).level).toBe('none');
  });
  it('warm-up-only days are not sessions', () => {
    const d = { '2026-12-10': day([{ ...set('Bench Press', 45, 10), warmup: true }]), '2026-12-12': day([set('Bench Press', 135, 8)]), '2026-12-14': day([set('Bench Press', 135, 8)]) };
    expect(recentSessions(d, T)).toEqual(['2026-12-12', '2026-12-14']);
  });
  it('a clean run is ok', () => {
    const d = {};
    ['2026-12-03', '2026-12-08', '2026-12-13'].forEach((x) => (d[x] = day([set('Bench Press', 135, 8)], { sleep: '8' })));
    expect(deloadAdvice(d, T)).toMatchObject({ level: 'ok', reasons: [] });
  });
  it('two stalled lifts is consider, with the lifts named', () => {
    const d = {};
    ['Bench Press', 'Leg Curl'].forEach((ex, j) => [135, 140, 145, 140, 140, 140, 140].forEach((w, i) => {
      const key = `2026-11-${String(20 + i).padStart(2, '0')}`;
      d[key] = { sets: [...(d[key]?.sets || []), set(ex, w + j, 8, 'Chest')] };
    }));
    d['2026-12-13'] = day([set('Bench Press', 140, 8)]);
    d['2026-12-14'] = day([set('Bench Press', 140, 8)]);
    d['2026-12-15'] = day([set('Bench Press', 140, 8)]);
    const a = deloadAdvice(d, T);
    expect(a.level).toBe('consider');
    expect(a.reasons.join(' ')).toMatch(/2 lifts stalled: Bench Press, Leg Curl/);
  });
  it('two sessions that are both poor sleep and sore is consider', () => {
    const d = { '2026-12-12': day([set('Bench Press', 135, 8)]), '2026-12-13': day([set('Bench Press', 135, 8)]), '2026-12-14': day([set('Bench Press', 135, 8)], { sleep: '5', soreness: { Chest: 3 } }), '2026-12-15': day([set('Bench Press', 135, 8)], { sleep: '5', soreness: { Chest: 3 } }) };
    expect(deloadAdvice(d, T)).toMatchObject({ level: 'consider' });
  });
  it('three stalled lifts and three rough sessions is recommended, with the reasons listed', () => {
    const d = {};
    const lifts = ['Bench Press', 'Leg Curl', 'Lat Pulldown'];
    lifts.forEach((ex, j) => [135, 140, 145, 140, 140, 140, 140].forEach((w, i) => {
      const key = `2026-11-${String(20 + i).padStart(2, '0')}`;
      d[key] = { sets: [...(d[key]?.sets || []), set(ex, w + j, 8, 'Chest')], sleep: d[key]?.sleep };
    }));
    ['2026-12-12', '2026-12-14', '2026-12-15'].forEach((x) => (d[x] = day([set('Bench Press', 140, 8)], { sleep: '5', soreness: { Chest: 3 } })));
    const a = deloadAdvice(d, T);
    expect(a.level).toBe('recommended');
    expect(a.reasons.length).toBe(2);
  });
  it('the advice never changes the logged days', () => {
    const d = { '2026-12-12': day([set('Bench Press', 135, 8)]), '2026-12-13': day([set('Bench Press', 135, 8)]), '2026-12-14': day([set('Bench Press', 135, 8)]) };
    const before = JSON.stringify(d);
    deloadAdvice(d, T);
    expect(JSON.stringify(d)).toBe(before);
  });
});

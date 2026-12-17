import { describe, it, expect } from 'vitest';
import { bestSet } from '../src/logic/pr';
import { readView, writeView, VIEW_KEY, TABS } from '../src/logic/viewState';

const d = (sets) => ({ sets: sets.map(([exercise, weight, reps], i) => ({ id: `${exercise}${i}`, exercise, weight, reps })) });
const mem = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, _m: m }; };

describe('bestSet', () => {
  it('is the heaviest set, ties to more reps, with its date', () => {
    const days = { '2026-12-01': d([['Bench Press', 90, 7]]), '2026-12-08': d([['Bench Press', 90, 8], ['Bench Press', 80, 15]]) };
    expect(bestSet(days, 'Bench Press')).toEqual({ weight: 90, reps: 8, date: '2026-12-08' });
  });
  it('is null for a lift never logged, and ignores other lifts', () => {
    expect(bestSet({ '2026-12-01': d([['Squat', 200, 3]]) }, 'Bench Press')).toBeNull();
  });
  it('a heavier set with fewer reps wins', () => {
    expect(bestSet({ '2026-12-01': d([['Bench Press', 90, 8], ['Bench Press', 95, 2]]) }, 'Bench Press')).toMatchObject({ weight: 95, reps: 2 });
  });
});

describe('view state (tab and scroll only)', () => {
  it('remembers the tab and scroll position', () => {
    const s = mem();
    writeView({ tab: 'workout', scrollY: 1234.6 }, s);
    expect(readView(s)).toEqual({ tab: 'workout', scrollY: 1235 });
  });
  it('defaults to the dashboard at the top when nothing is saved', () => {
    expect(readView(mem())).toEqual({ tab: 'dashboard', scrollY: 0 });
  });
  it('a damaged or unknown tab falls back to the dashboard', () => {
    const s = mem();
    s.setItem(VIEW_KEY, '{"tab":"settings-hack","scrollY":5}');
    expect(readView(s)).toEqual({ tab: 'dashboard', scrollY: 5 });
    s.setItem(VIEW_KEY, 'not json');
    expect(readView(s)).toEqual({ tab: 'dashboard', scrollY: 0 });
  });
  it('a nonsense scroll value is ignored', () => {
    const s = mem();
    s.setItem(VIEW_KEY, '{"tab":"progress","scrollY":-50}');
    expect(readView(s).scrollY).toBe(0);
    s.setItem(VIEW_KEY, '{"tab":"progress","scrollY":"lots"}');
    expect(readView(s).scrollY).toBe(0);
  });
  it('never stores anything except tab and scroll', () => {
    const s = mem();
    writeView({ tab: 'nutrition', scrollY: 10 }, s);
    expect(Object.keys(JSON.parse(s._m[VIEW_KEY]))).toEqual(['tab', 'scrollY']);
  });
  it('a failing storage does not throw', () => {
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
    expect(() => writeView({ tab: 'workout', scrollY: 1 }, broken)).not.toThrow();
    expect(readView(broken)).toEqual({ tab: 'dashboard', scrollY: 0 });
  });
  it('the saved tab is one the app actually has', () => {
    expect(TABS).toEqual(['dashboard', 'nutrition', 'workout', 'progress', 'export']);
  });
});

import { describe, it, expect } from 'vitest';
import { buildPicker, matchesQuery, mostUsed, togglePin, MOST_USED_COUNT } from '../src/logic/exercisePicker';
import { EXERCISE_LIBRARY } from '../src/data/exercises';

const T = '2026-12-16';
const ex = EXERCISE_LIBRARY.map((e) => ({ ...e }));
const names = new Set(ex.map((e) => e.name));
const day = (sets) => ({ sets: sets.map((e, i) => ({ id: `${e}${i}`, exercise: e, weight: 10, reps: 10 })) });

describe('search', () => {
  it('matches every word, in the name or the group, ignoring case', () => {
    const row = ex.find((e) => e.name === 'Seated Cable Row');
    expect(matchesQuery(row, 'row')).toBe(true);
    expect(matchesQuery(row, 'CABLE row')).toBe(true);
    expect(matchesQuery(row, 'back')).toBe(true); // the group
    expect(matchesQuery(row, 'row chest')).toBe(false);
  });
  it('an empty query matches everything', () => {
    expect(matchesQuery(ex[0], '   ')).toBe(true);
  });
  it('searching returns a flat list and hides the sections', () => {
    const p = buildPicker({ exercises: ex, days: {}, today: T, query: 'row' });
    expect(p.results.map((e) => e.name)).toEqual(expect.arrayContaining(['Seated Cable Row']));
    expect(p.groups).toEqual([]);
    expect(p.mostUsed).toEqual([]);
  });
  it('a query with punctuation still works', () => {
    expect(buildPicker({ exercises: ex, days: {}, today: T, query: 'ez-bar' }).results).toBeDefined();
  });
});

describe('most used', () => {
  it('counts sets in the last 60 days, most frequent first', () => {
    const days = { '2026-12-10': day(['Bench Press', 'Bench Press', 'Leg Curl']), '2026-12-12': day(['Bench Press', 'Lat Pulldown']) };
    expect(mostUsed(days, T, names)).toEqual(['Bench Press', 'Lat Pulldown', 'Leg Curl']); // ties: most recent first
  });
  it('ignores sets older than 60 days and the future', () => {
    const days = { '2026-09-01': day(['Squat', 'Squat', 'Squat']), '2026-12-20': day(['Curl', 'Curl']) };
    expect(mostUsed(days, T, names)).toEqual([]);
  });
  it('ties go to the most recent, then alphabetical', () => {
    const days = { '2026-12-01': day(['Leg Curl']), '2026-12-05': day(['Bench Press']) };
    expect(mostUsed(days, T, names)).toEqual(['Bench Press', 'Leg Curl']);
  });
  it('caps at 5', () => {
    const many = ['Bench Press', 'Leg Curl', 'Leg Extension', 'Lat Pulldown', 'Seated Cable Row', 'Pec Fly Machine', 'Leg Press'];
    expect(mostUsed({ '2026-12-01': day(many) }, T, names)).toHaveLength(MOST_USED_COUNT);
  });
  it('ignores exercises you have since removed', () => {
    expect(mostUsed({ '2026-12-01': day(['Deleted Move']) }, T, names)).toEqual([]);
  });
});

describe('the picker sections', () => {
  const days = { '2026-12-10': day(['Bench Press', 'Bench Press']) };
  it('pinned come first, then most used, then groups; a pinned exercise is not repeated later', () => {
    const p = buildPicker({ exercises: ex, days, today: T, pinned: ['Leg Curl'] });
    expect(p.pinned.map((e) => e.name)).toEqual(['Leg Curl']);
    expect(p.mostUsed.map((e) => e.name)).toEqual(['Bench Press']);
    const all = p.groups.flatMap((g) => g.items.map((e) => e.name));
    expect(all).not.toContain('Leg Curl');
    expect(all).toContain('Bench Press'); // still in its muscle group too
  });
  it('groups follow the muscle order and list exercises alphabetically', () => {
    const p = buildPicker({ exercises: ex, days: {}, today: T });
    expect(p.groups[0].group).toBe('Chest');
    p.groups.forEach((g) => {
      const n = g.items.map((e) => e.name);
      expect([...n].sort((a, b) => a.localeCompare(b))).toEqual(n);
    });
  });
  it('a custom muscle group appears after the standard ones', () => {
    const custom = [...ex, { name: 'Sled Push', group: 'Conditioning' }];
    const p = buildPicker({ exercises: custom, days: {}, today: T });
    expect(p.groups.at(-1).group).toBe('Conditioning');
  });
  it('no exercise appears twice across pinned, most used and groups', () => {
    const p = buildPicker({ exercises: ex, days, today: T, pinned: ['Bench Press'] });
    const all = [...p.pinned, ...p.mostUsed, ...p.groups.flatMap((g) => g.items)].map((e) => e.name);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('pinning', () => {
  it('adds, removes, and keeps order', () => {
    let p = togglePin([], 'Bench Press', names);
    p = togglePin(p, 'Leg Curl', names);
    expect(p).toEqual(['Bench Press', 'Leg Curl']);
    expect(togglePin(p, 'Bench Press', names)).toEqual(['Leg Curl']);
  });
  it('drops duplicates and names that no longer exist', () => {
    expect(togglePin(['Bench Press', 'Bench Press', 'Gone'], 'Leg Curl', names)).toEqual(['Bench Press', 'Leg Curl']);
  });
  it('caps at 12', () => {
    const pins = ex.slice(0, 12).map((e) => e.name);
    expect(togglePin(pins.slice(0, 11), ex[12].name, names)).toHaveLength(12);
    expect(togglePin(pins, ex[13].name, names)).toHaveLength(12);
  });
});

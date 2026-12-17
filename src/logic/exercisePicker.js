import { addDays } from './dates';
import { MUSCLE_GROUPS } from '../data/exercises';

// Builds what the quick-log picker shows: Pinned, Most used, search results, and exercises grouped by muscle.
// Pure: takes your data and returns lists, so it can be tested without the screen.
export const MOST_USED_COUNT = 5;
export const MOST_USED_WINDOW_DAYS = 60;

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

// A query matches when every word in it appears in the exercise name or its muscle group ("row" or "cable row" both work).
export function matchesQuery(exercise, query) {
  const words = norm(query).split(' ').filter(Boolean);
  if (!words.length) return true;
  const hay = norm(`${exercise.name} ${exercise.group}`);
  return words.every((w) => hay.includes(w));
}

// Your most-logged exercises in the last MOST_USED_WINDOW_DAYS days, most frequent first (ties: most recent first).
export function mostUsed(days, today, exerciseNames) {
  const from = addDays(today, -MOST_USED_WINDOW_DAYS);
  const count = {};
  const last = {};
  Object.keys(days).forEach((date) => {
    if (date < from || date > today) return;
    days[date].sets.forEach((s) => {
      if (!exerciseNames.has(s.exercise)) return;
      count[s.exercise] = (count[s.exercise] || 0) + 1;
      if (!last[s.exercise] || date > last[s.exercise]) last[s.exercise] = date;
    });
  });
  return Object.keys(count)
    .sort((a, b) => count[b] - count[a] || (last[a] < last[b] ? 1 : last[a] > last[b] ? -1 : a.localeCompare(b)))
    .slice(0, MOST_USED_COUNT);
}

/**
 * @returns {{pinned: object[], mostUsed: object[], groups: {group: string, items: object[]}[], results: object[] | null}}
 * `results` is set only while searching: a flat, ordered list of matches. Otherwise null (show the sections instead).
 */
export function buildPicker({ exercises, days, today, pinned = [], query = '' }) {
  const byName = new Map(exercises.map((e) => [e.name, e]));
  const names = new Set(exercises.map((e) => e.name));
  const pinnedList = pinned.map((n) => byName.get(n)).filter(Boolean);
  const pinnedSet = new Set(pinnedList.map((e) => e.name));
  const used = mostUsed(days, today, names).map((n) => byName.get(n)).filter(Boolean).filter((e) => !pinnedSet.has(e.name));

  if (norm(query)) {
    const results = exercises.filter((e) => matchesQuery(e, query));
    return { pinned: [], mostUsed: [], groups: [], results };
  }

  const groupOrder = [...MUSCLE_GROUPS, ...[...new Set(exercises.map((e) => e.group))].filter((g) => !MUSCLE_GROUPS.includes(g))];
  const groups = groupOrder
    .map((g) => ({ group: g, items: exercises.filter((e) => e.group === g && !pinnedSet.has(e.name)).sort((a, b) => a.name.localeCompare(b.name)) }))
    .filter((g) => g.items.length);
  return { pinned: pinnedList, mostUsed: used, groups, results: null };
}

// Pin or unpin an exercise. Keeps your order, drops duplicates and names that no longer exist, caps the list at 12.
export function togglePin(pinned, name, exerciseNames) {
  const clean = [...new Set(pinned)].filter((n) => exerciseNames.has(n));
  if (clean.includes(name)) return clean.filter((n) => n !== name);
  return [...clean, name].slice(0, 12);
}

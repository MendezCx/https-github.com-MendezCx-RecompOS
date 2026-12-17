import { describe, it, expect } from 'vitest';
import { macroTotals, macroGap, normGoal } from '../src/logic/macros';
import { cleanGroup, nextMealName, groupMeals, groupTotals } from '../src/logic/mealGroups';
import { normalizeStore, emptyDay } from '../src/storage';

const m = (id, o = {}) => ({ id, name: id, protein: 10, calories: 100, carbs: 5, fats: 2, time: '', ...o });

describe('macros', () => {
  it('totals carbs and fats, and treats missing values as zero', () => {
    expect(macroTotals([m('a'), m('b', { carbs: undefined, fats: '3' })])).toEqual({ protein: 20, carbs: 5, fats: 5, calories: 200 });
  });
  it('a goal of 0 or empty means no goal, so no gap', () => {
    expect(normGoal('')).toBe(0);
    expect(normGoal(0)).toBe(0);
    expect(macroGap(50, 0)).toBeNull();
  });
  it('the gap shows what remains, or how far over you are', () => {
    expect(macroGap(120, 200)).toEqual({ goal: 200, total: 120, remaining: 80, over: 0, pct: 60 });
    expect(macroGap(250, 200)).toMatchObject({ remaining: 0, over: 50, pct: 125 });
  });
  it('absurd goals are rejected', () => {
    expect(normGoal(5000)).toBe(0);
    expect(normGoal(-3)).toBe(0);
  });
});

describe('meal groups', () => {
  it('names are trimmed, one line, 40 characters', () => {
    expect(cleanGroup('  Carne\tasada\nplate  ')).toBe('Carne asada plate');
    expect(cleanGroup('x'.repeat(60))).toHaveLength(40);
  });
  it('the default name is the next free Meal number', () => {
    expect(nextMealName([])).toBe('Meal 1');
    expect(nextMealName(['Meal 1', 'Meal 2'])).toBe('Meal 3');
    expect(nextMealName(['meal 1', 'Lunch'])).toBe('Meal 2');
  });
  it('ungrouped meals each stand alone, in the order logged', () => {
    const g = groupMeals([m('a'), m('b')]);
    expect(g.map((x) => x.kind)).toEqual(['single', 'single']);
  });
  it('meals with the same group collapse into one entry at the first meal\'s position', () => {
    const g = groupMeals([m('a', { group: 'Carne asada plate' }), m('b'), m('c', { group: 'Carne asada plate' })]);
    expect(g.map((x) => x.kind)).toEqual(['group', 'single']);
    expect(g[0].meals.map((x) => x.id)).toEqual(['a', 'c']);
    expect(groupTotals(g[0].meals)).toMatchObject({ protein: 20, carbs: 10, calories: 200 });
  });
  it('a blank group name means ungrouped', () => {
    expect(groupMeals([m('a', { group: '   ' })])[0].kind).toBe('single');
  });
});

describe('existing data is untouched', () => {
  const before = {
    days: { '2026-12-13': { ...emptyDay(), meals: [{ id: 'm-scan-1', name: 'Beef Stew', protein: 24, calories: 520, carbs: 76, fats: 13, time: '10:51 AM' }] } },
    settings: {}
  };
  it('a meal saved before grouping loads unchanged, with no group added', () => {
    const after = normalizeStore(JSON.parse(JSON.stringify(before)));
    expect(after.days['2026-12-13'].meals[0]).toEqual(before.days['2026-12-13'].meals[0]);
    expect('group' in after.days['2026-12-13'].meals[0]).toBe(false);
  });
  it('carbs and fats saved on meals are kept', () => {
    const after = normalizeStore(JSON.parse(JSON.stringify(before)));
    expect(after.days['2026-12-13'].meals[0]).toMatchObject({ carbs: 76, fats: 13 });
  });
});

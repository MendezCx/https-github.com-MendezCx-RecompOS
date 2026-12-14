import { emptyDay } from '../storage';
import { upsertFood } from './foods';
import { ID_RE } from './widgetSnapshot';

// Applies widget-logged actions (read from the native outbox) to the app's data. PURE and IDEMPOTENT:
// an action id already recorded in store.widgetApplied is never applied twice, however many times it is delivered.
// The meal and its applied action id are written in the SAME store object, so they persist atomically.
export const APPLIED_KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

export function validateAction(a) {
  if (!a || typeof a !== 'object') return null;
  if (!ID_RE.test(String(a.id)) || (a.type !== 'meal' && a.type !== 'undo')) return null;
  if (!DATE_RE.test(String(a.date)) || !Number.isFinite(a.at) || a.at < 0) return null;
  const name = typeof a.name === 'string' ? a.name.trim() : '';
  if (name.length < 1 || name.length > 80) return null;
  if (!int(a.protein, 0, 2000) || !int(a.calories, 0, 20000) || !int(a.carbs, 0, 2000) || !int(a.fats, 0, 2000)) return null;
  if (a.type === 'undo' && !ID_RE.test(String(a.undoOf))) return null;
  return { id: a.id, type: a.type, date: a.date, at: a.at, name, protein: a.protein, calories: a.calories, carbs: a.carbs, fats: a.fats, undoOf: a.type === 'undo' ? a.undoOf : '' };
}

const timeLabel = (at) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
export const widgetMealId = (actionId) => `w-${actionId}`;

function removeMeal(days, mealId, hintDate) {
  const order = [hintDate, ...Object.keys(days).filter((d) => d !== hintDate)];
  for (const d of order) {
    const day = days[d];
    if (day && day.meals.some((m) => m.id === mealId)) {
      return { ...days, [d]: { ...day, meals: day.meals.filter((m) => m.id !== mealId) } };
    }
  }
  return days;
}

/**
 * @param pendingIds every action id currently in the native outbox: applied ids are NEVER pruned while pending.
 * @returns { store, newlyApplied, alreadyApplied }
 */
export function applyWidgetActions(store, actions, { now = Date.now(), pendingIds = [] } = {}) {
  const prior = Array.isArray(store.widgetApplied) ? store.widgetApplied : [];
  const appliedSet = new Set(prior.map((a) => a.id));
  let days = store.days;
  let foods = store.foods;
  const applied = [...prior];
  const newlyApplied = [];
  const alreadyApplied = [];

  for (const a of actions) {
    if (appliedSet.has(a.id)) {
      alreadyApplied.push(a.id);
      continue;
    }
    if (a.type === 'meal') {
      const mealId = widgetMealId(a.id);
      const day = days[a.date] || emptyDay(); // a tap made late yesterday lands on YESTERDAY, not today
      if (!day.meals.some((m) => m.id === mealId)) {
        const meal = { id: mealId, name: a.name, protein: a.protein, calories: a.calories, carbs: a.carbs, fats: a.fats, time: timeLabel(a.at), source: 'widget' };
        days = { ...days, [a.date]: { ...day, meals: [...day.meals, meal] } };
        foods = upsertFood(foods, meal, a.date);
      }
    } else {
      days = removeMeal(days, widgetMealId(a.undoOf), a.date);
      if (!appliedSet.has(a.undoOf)) {
        // tombstone: if the original was somehow never applied, it can never be applied later
        applied.push({ id: a.undoOf, at: now });
        appliedSet.add(a.undoOf);
      }
    }
    applied.push({ id: a.id, at: now });
    appliedSet.add(a.id);
    newlyApplied.push(a.id);
  }

  const pending = new Set(pendingIds);
  const kept = applied.filter((x) => pending.has(x.id) || now - x.at <= APPLIED_KEEP_MS);
  return { store: { ...store, days, foods, widgetApplied: kept }, newlyApplied, alreadyApplied };
}

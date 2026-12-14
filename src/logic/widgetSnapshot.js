import { emptyDay } from '../storage';
import { diffDays } from './dates';
import { frequentFoods } from './foods';
import { lastSession, suggestNext } from './progression';
import { trendSeries, weeklyRate, weightSeries } from './trend';

// What home-screen widgets are allowed to know. Deliberately small: no logged-meal history, no photos, no API keys.
// Numbers mirror dayStats() in src/derived.js so widgets and app never disagree.
// "Hide sensitive" removes nutrition AND weight (totals, staples, trend) from what native ever receives.
// Workout info is not nutrition or weight, so the workout widget keeps working in that mode.
export const SNAPSHOT_SCHEMA = 1;
export const WIDGET_TARGETS = ['dashboard', 'nutrition', 'workout', 'progress'];
export const ID_RE = /^[A-Za-z0-9_.-]{1,64}$/;

const clampInt = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)));
const sum = (arr, f) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);
const clip = (s, n) => String(s ?? '').slice(0, n);

// ---------------------------------------------------------------- next workout (rotation)
// "Next" = the template after the one you last TRAINED (a day with sets logged under a template), in template order.
export function buildWorkout(store, today) {
  const { days, templates, settings } = store;
  const usable = (templates || []).filter((t) => t && ID_RE.test(String(t.id)) && String(t.name || '').trim());
  if (!usable.length) return null;

  const trained = Object.keys(days)
    .filter((d) => d <= today && days[d].sets.length > 0 && usable.some((t) => t.id === days[d].templateId))
    .sort();
  let next = 0;
  if (trained.length) {
    const lastId = days[trained[trained.length - 1]].templateId;
    next = (usable.findIndex((t) => t.id === lastId) + 1) % usable.length;
  }
  const tpl = usable[next];
  const items = (tpl.exercises || []).slice(0, 4).map((spec) => {
    const last = lastSession(days, spec.exercise, today); // strictly before today
    const sug = suggestNext(last, spec, settings.increment);
    return {
      name: clip(spec.exercise, 60),
      last: last ? clip(last.sets.slice(0, 3).map((s) => `${s.weight}×${s.reps}`).join(' · '), 80) : 'first time',
      hint: clip(sug ? `${sug.progress ? '↑ ' : ''}${sug.weight > 0 ? sug.weight : 'BW'} × ${sug.range}` : `${spec.sets}×${spec.repMin}–${spec.repMax}`, 40)
    };
  });
  return { templateId: tpl.id, templateName: clip(tpl.name, 40), items };
}

// ---------------------------------------------------------------- trend weight
export function buildProgress(store, today) {
  const { days, settings } = store;
  const series = trendSeries(weightSeries(days)).filter((p) => p.date <= today);
  const recent = series.filter((p) => diffDays(today, p.date) <= 45);
  if (!recent.length) return null;
  const pts = recent.slice(-30);
  const last = recent[recent.length - 1];
  const rate = weeklyRate(series);
  return {
    trend10: clampInt(last.trend * 10, 400, 7000),
    scale10: clampInt(last.w * 10, 400, 7000),
    scaleDate: last.date,
    hasRate: rate !== null,
    rate100: rate === null ? 0 : clampInt(rate * 100, -5000, 5000),
    goal10: clampInt(Number(settings.goalWeight) * 10, 0, 7000),
    px: pts.map((p) => diffDays(p.date, today)),
    py: pts.map((p) => clampInt(p.trend * 10, 400, 7000))
  };
}

// ---------------------------------------------------------------- quick-log foods
// Foods you pinned (up to 4), topped up with your most frequently logged foods.
export function pickStaples(store, max = 4) {
  const { foods, settings } = store;
  const ok = (f) => f && ID_RE.test(String(f.id)) && String(f.name || '').trim().length > 0;
  const seen = new Set();
  const pinned = (settings.widgetStapleIds || [])
    .filter((id) => !seen.has(id) && seen.add(id)) // a food can be pinned only once
    .map((id) => foods.find((f) => f.id === id))
    .filter(ok);
  const used = new Set(pinned.map((f) => f.id));
  const fill = frequentFoods(foods, 12).filter((f) => ok(f) && !used.has(f.id));
  return [...pinned, ...fill].slice(0, max).map((f) => ({
    id: f.id,
    name: clip(String(f.name).trim(), 40),
    protein: clampInt(f.protein, 0, 2000),
    calories: clampInt(f.calories, 0, 20000),
    carbs: clampInt(f.carbs, 0, 2000),
    fats: clampInt(f.fats, 0, 2000)
  }));
}

// `today` MUST be the phone's real current day (todayStr()), never the day being browsed in the app.
// `applied`: widget action ids the app has applied to its data that native has not yet cleared, so native
// does not count them twice (snapshot totals already include them).
// The last check can never be before the first one: a mixed-up pair is repaired here, so native never refuses the whole snapshot over it.
const reminderBlock = (settings) => {
  const startHour = clampInt(settings.reminderStartHour, 0, 23);
  return { enabled: !!settings.proteinReminders, startHour, endHour: Math.max(startHour, clampInt(settings.reminderEndHour, 0, 23)) };
};

export function buildSnapshot(store, today, { applied = [] } = {}) {
  const { days, settings } = store;
  const workout = buildWorkout(store, today);
  // Step settings and the layout preference are not nutrition or weight, so they are sent even in hidden mode.
  const common = {
    steps: { enabled: !!settings.trackSteps, goal: clampInt(settings.stepGoal, 500, 200000) },
    layout: ['auto', 'roomy', 'compact'].includes(settings.widgetLayout) ? settings.widgetLayout : 'auto',
    // Protein check-ins are computed natively from this snapshot, so they work with the app closed. They stay silent in hidden mode.
    reminders: reminderBlock(settings)
  };
  if (settings.widgetHideSensitive) {
    return { schemaVersion: SNAPSHOT_SCHEMA, date: today, hidden: true, ...common, ...(workout ? { workout } : {}) };
  }
  const day = days[today] || emptyDay();
  const lastLogged = day.meals[day.meals.length - 1];
  const lastMeal = lastLogged
    ? { name: clip(String(lastLogged.name || 'Meal').trim() || 'Meal', 40), protein: clampInt(lastLogged.protein, 0, 2000), calories: clampInt(lastLogged.calories, 0, 20000), time: clip(lastLogged.time, 12) }
    : null;
  const names = Object.keys(settings.dayTypes);
  const window = settings.dayTypes[day.dayType] || settings.dayTypes[names[0]];
  const progress = buildProgress(store, today);
  return {
    schemaVersion: SNAPSHOT_SCHEMA,
    date: today,
    hidden: false,
    dayType: clip(day.dayType, 40),
    protein: clampInt(sum(day.meals, (m) => m.protein), 0, 20000),
    proteinFloor: clampInt(settings.proteinFloor, 0, 5000),
    proteinMax: clampInt(settings.proteinMax, 1, 5000),
    calories: clampInt(sum(day.meals, (m) => m.calories), 0, 100000),
    calMin: clampInt(window?.minCal, 0, 100000),
    calMax: clampInt(window?.maxCal, 1, 100000),
    applied: applied.filter((id) => ID_RE.test(String(id))).slice(0, 50),
    staples: pickStaples(store),
    ...common,
    ...(lastMeal ? { lastMeal } : {}),
    ...(workout ? { workout } : {}),
    ...(progress ? { progress } : {})
  };
}

// Exact match only, same rule as the native allowlist.
export const validateLaunchTarget = (t) => (typeof t === 'string' && WIDGET_TARGETS.includes(t) ? t : null);
export const validateTemplateId = (t) => (typeof t === 'string' && ID_RE.test(t) ? t : null);

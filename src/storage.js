import { todayStr as _today } from './logic/dates';
import { DEFAULT_TEMPLATES, SEED_FOODS } from './data/exercises';
import { DEFAULT_PLATES } from './logic/plates';
import { isNewPr as _isNewPr, setScore as _setScore } from './logic/pr';
import { upsertFood } from './logic/foods';

// Everything lives under ONE key, keyed by date (YYYY-MM-DD). Additive over earlier versions:
// older saves load fine and simply gain the new fields with defaults.
const KEY = 'recompos_v3';
const LEGACY_MEALS = 'recompos_meals_v2';
const LEGACY_SETS = 'recompos_sets_v2';

export const todayStr = _today;
export const isNewPr = _isNewPr;
export const setScore = _setScore;

export const DEFAULT_SETTINGS = {
  goalWeight: 161,
  proteinFloor: 130,
  proteinMax: 150,
  // Lifetime totals from BEFORE you started using the app. Editable.
  baseVol: 280397.5,
  baseSets: 604,
  dayTypes: {
    'Single Session': { minCal: 1700, maxCal: 1900, desc: 'Standard single PPL session' },
    'Two-a-Day': { minCal: 2100, maxCal: 2400, desc: 'Double session energy window' },
    'Recovery / Sick Day': { minCal: 1900, maxCal: 2100, desc: 'Immune & CNS maintenance' },
    'Rest Day': { minCal: 1700, maxCal: 1900, desc: 'Active recovery & recomp deficit' }
  },
  // v2 additions
  restEnabled: true,
  restSeconds: 90,
  plannedSessions: 4,
  increment: 5,
  barWeight: 45,
  plates: DEFAULT_PLATES,
  goalMode: 'recomp',
  showScore: true,
  customExercises: [],
  // Home-screen widgets: when true, widgets receive NO nutrition numbers at all (not even stored natively).
  widgetHideSensitive: false,
  // Up to 4 food ids pinned to the quick-log widget (topped up with your most frequent foods).
  widgetStapleIds: [],
  // Step counting with the phone's built-in step sensor. OFF until you turn it on (it asks Android for permission).
  trackSteps: false,
  stepGoal: 8000,
  // Home-screen widget layout: 'auto' picks by the size your launcher gives each widget; or force 'roomy' / 'compact'.
  widgetLayout: 'auto',
  // Protein check-in notifications (OFF until you turn them on). Hours are 24h local time.
  proteinReminders: false,
  reminderStartHour: 12,
  reminderEndHour: 20,
  // Backup reminder: when you last exported a backup, and a snooze for the nudge.
  lastBackupAt: '',
  backupSnoozeUntil: '',
  // Your Google Sheet: how far each tab has been pasted, and whether set rows get a "Total (date)" row like your sheet.
  sheetDailyThrough: '',
  sheetSetsThrough: '',
  sheetTotalRows: true,
  // Where you started, from your sheet's dashboard. Logged days add on top of these.
  startWeight: 168,
  startDate: '2026-10-26',
  baseSessions: 28,
  baseTwoADay: 11,
  // The last day your starting totals already cover. Importing a note for an earlier day lowers the totals by what is imported.
  baseThroughDate: '2026-12-11',
  // Exercise spellings you have matched while importing notes ("Cabel Lateral Raises" -> "Cable Lateral Raises").
  noteAliases: {},
  // Exercises you pinned to the top of the quick log (names), in the order you pinned them.
  pinnedExercises: [],
  // Optional daily goals in grams. 0 = no goal (the macro is shown, with no target).
  carbGoal: 0,
  fatGoal: 0,
  // Foods you chose for the quick-add buttons on the Macro gap card (saved-food ids). Empty = automatic suggestions.
  quickAddIds: [],
  // Foods you chose for the Frequent tab on the log screen (saved-food ids). Empty = your most-used foods.
  frequentIds: [],
  // Rest timer: 'app' (the timer inside the app only, the default) or 'notify' (also a notification when rest ends).
  restAlerts: 'app'
};

export const emptyDay = () => ({
  meals: [],
  sets: [],
  weight: '',
  waist: '',
  sleep: '',
  soreness: {},
  steps: 0,
  body: {},
  dayType: 'Single Session',
  splitFocus: '',
  templateId: ''
});

const readJSON = (key) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const hourOr = (v, d) => (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 23 && v !== '' && v !== null ? Number(v) : d);
const dateOr = (v, d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? v : d);
const countOr = (v, d) => (Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 100000 && v !== '' && v !== null ? Math.round(Number(v)) : d);
const cleanAliases = (a) => {
  const out = {};
  if (a && typeof a === 'object' && !Array.isArray(a)) {
    Object.entries(a).slice(0, 400).forEach(([k, v]) => {
      if (typeof k === 'string' && typeof v === 'string' && k.length >= 1 && k.length <= 80 && v.length <= 60 && v.trim()) out[k] = v;
    });
  }
  return out;
};
const normalizeSettings = (s) => ({
  ...DEFAULT_SETTINGS,
  ...(s || {}),
  dayTypes: { ...DEFAULT_SETTINGS.dayTypes, ...((s && s.dayTypes) || {}) },
  plates: Array.isArray(s?.plates) && s.plates.length ? s.plates : DEFAULT_SETTINGS.plates,
  customExercises: Array.isArray(s?.customExercises) ? s.customExercises : [],
  widgetStapleIds: Array.isArray(s?.widgetStapleIds) ? s.widgetStapleIds.filter((x) => typeof x === 'string').slice(0, 4) : [],
  trackSteps: !!s?.trackSteps,
  stepGoal: Number.isFinite(Number(s?.stepGoal)) && Number(s.stepGoal) > 0 ? Math.min(200000, Math.round(Number(s.stepGoal))) : 8000,
  widgetLayout: ['auto', 'roomy', 'compact'].includes(s?.widgetLayout) ? s.widgetLayout : 'auto',
  proteinReminders: !!s?.proteinReminders,
  reminderStartHour: hourOr(s?.reminderStartHour, 12),
  reminderEndHour: hourOr(s?.reminderEndHour, 20),
  lastBackupAt: typeof s?.lastBackupAt === 'string' ? s.lastBackupAt.slice(0, 30) : '',
  backupSnoozeUntil: /^\d{4}-\d{2}-\d{2}$/.test(String(s?.backupSnoozeUntil || '')) ? s.backupSnoozeUntil : '',
  sheetDailyThrough: dateOr(s?.sheetDailyThrough, ''),
  sheetSetsThrough: dateOr(s?.sheetSetsThrough, ''),
  sheetTotalRows: s?.sheetTotalRows === undefined ? true : !!s.sheetTotalRows,
  startWeight: Number(s?.startWeight) >= 40 && Number(s?.startWeight) <= 700 ? Number(s.startWeight) : s?.startWeight === 0 ? 0 : 168,
  startDate: dateOr(s?.startDate, '2026-10-26'),
  baseSessions: countOr(s?.baseSessions, 28),
  baseTwoADay: countOr(s?.baseTwoADay, 11),
  baseThroughDate: dateOr(s?.baseThroughDate, '2026-12-11'),
  noteAliases: cleanAliases(s?.noteAliases),
  carbGoal: Number.isFinite(Number(s?.carbGoal)) && Number(s.carbGoal) > 0 && Number(s.carbGoal) <= 1000 ? Math.round(Number(s.carbGoal)) : 0,
  fatGoal: Number.isFinite(Number(s?.fatGoal)) && Number(s.fatGoal) > 0 && Number(s.fatGoal) <= 1000 ? Math.round(Number(s.fatGoal)) : 0,
  quickAddIds: Array.isArray(s?.quickAddIds) ? [...new Set(s.quickAddIds.filter((x) => typeof x === 'string'))].slice(0, 6) : [],
  frequentIds: Array.isArray(s?.frequentIds) ? [...new Set(s.frequentIds.filter((x) => typeof x === 'string'))].slice(0, 8) : [],
  restAlerts: s?.restAlerts === 'notify' ? 'notify' : 'app',
  pinnedExercises: Array.isArray(s?.pinnedExercises) ? [...new Set(s.pinnedExercises.filter((n) => typeof n === 'string' && n.length <= 80))].slice(0, 12) : []
});

// Body measurements other than waist (waist keeps its own field). Only known sites, only text values.
export const BODY_KEYS = ['chest', 'hips', 'arm', 'thigh', 'neck'];
const cleanBody = (b) => {
  const out = {};
  if (b && typeof b === 'object') BODY_KEYS.forEach((k) => { if (b[k] !== undefined && b[k] !== null && String(b[k]).trim() !== '') out[k] = String(b[k]).slice(0, 8); });
  return out;
};
const normalizeDays = (days) => {
  const out = {};
  Object.entries(days || {}).forEach(([date, d]) => {
    out[date] = {
      ...emptyDay(),
      ...d,
      meals: Array.isArray(d?.meals) ? d.meals : [],
      sets: Array.isArray(d?.sets) ? d.sets : [],
      soreness: d && typeof d.soreness === 'object' && d.soreness ? d.soreness : {},
      steps: Number.isFinite(Number(d?.steps)) && Number(d.steps) > 0 ? Math.round(Number(d.steps)) : 0,
      body: cleanBody(d?.body)
    };
  });
  return out;
};

const seedFoods = () =>
  SEED_FOODS.map((f, i) => ({ id: `seed-${i}`, kind: 'food', carbs: 0, fats: 0, uses: 0, lastUsed: '', ...f }));

const GENERIC = new Set(['pasted meal estimate', 'scanned meal', 'meal']);

// First run on this version: learn your frequent foods from meals you already logged, so the
// frequent list and protein-gap ideas are useful on day one. Oldest first, so your latest macros win.
export function foodsFromHistory(days) {
  let foods = seedFoods();
  Object.keys(days)
    .sort()
    .forEach((date) =>
      days[date].meals.forEach((m) => {
        if (m && m.name && !GENERIC.has(String(m.name).trim().toLowerCase())) foods = upsertFood(foods, m, date);
      })
    );
  return foods;
}

export const normalizeStore = (raw) => {
  const days = normalizeDays(raw?.days);
  return {
    days,
    settings: normalizeSettings(raw?.settings),
    foods: Array.isArray(raw?.foods) ? raw.foods : foodsFromHistory(days),
    templates: Array.isArray(raw?.templates) && raw.templates.length ? raw.templates : DEFAULT_TEMPLATES,
    photos: Array.isArray(raw?.photos) ? raw.photos : [],
    // ids of widget-logged actions already applied (idempotency). Device-local bookkeeping: never part of a backup.
    widgetApplied: Array.isArray(raw?.widgetApplied)
      ? raw.widgetApplied.filter((a) => a && typeof a.id === 'string' && Number.isFinite(a.at))
      : []
  };
};

export function loadStore() {
  const saved = readJSON(KEY);
  if (saved && saved.days) return normalizeStore(saved);

  // First run: pull over whatever the old flat v2 keys held, as "today".
  const legacyMeals = readJSON(LEGACY_MEALS);
  const legacySets = readJSON(LEGACY_SETS);
  const days = {};
  if ((legacyMeals && legacyMeals.length) || (legacySets && legacySets.length)) {
    days[todayStr()] = {
      ...emptyDay(),
      meals: legacyMeals || [],
      sets: legacySets || [],
      weight: '161.0',
      dayType: 'Recovery / Sick Day',
      splitFocus: 'Rest / Recovery'
    };
  }
  return normalizeStore({ days });
}

// Returns false when the phone refuses the write (storage full or blocked) so the app can warn you.
export function saveStore(store) {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

// ---- Backup / restore (photos live on the device file system and are not part of the JSON) ----
export const buildBackupJSON = (store) => {
  // widgetApplied is device-local bookkeeping for the home-screen widgets, so it is deliberately left out.
  const { widgetApplied, ...rest } = store; // eslint-disable-line no-unused-vars
  return JSON.stringify({ app: 'RecompOS', version: 4, exportedAt: new Date().toISOString(), ...rest }, null, 2);
};

const okNum = (v) => v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) && Number(v) >= 0;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Backups are checked entry by entry, so a damaged or hand-edited file can never put text or negative
// numbers into your totals. Checks adapted from the ChatGPT v1.2 update.
export function parseBackupJSON(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (!obj || obj.app !== 'RecompOS' || !obj.days || typeof obj.days !== 'object' || Array.isArray(obj.days)) {
    throw new Error('That does not look like a RecompOS backup.');
  }
  for (const [date, day] of Object.entries(obj.days)) {
    if (!DATE_RE.test(date) || !day || !Array.isArray(day.meals) || !Array.isArray(day.sets)) {
      throw new Error(`Invalid day in backup: ${date}`);
    }
    for (const m of day.meals) {
      if (!m || typeof m.name !== 'string' || !okNum(m.calories) || !okNum(m.protein)) throw new Error(`Invalid meal in backup: ${date}`);
    }
    for (const st of day.sets) {
      if (!st || typeof st.exercise !== 'string' || !okNum(st.weight) || !okNum(st.reps) || !okNum(st.volume)) {
        throw new Error(`Invalid set in backup: ${date}`);
      }
    }
  }
  for (const key of ['foods', 'templates', 'photos']) {
    if (obj[key] !== undefined && !Array.isArray(obj[key])) throw new Error(`Invalid ${key} list in backup.`);
  }
  for (const f of obj.foods || []) {
    if (!f || typeof f.name !== 'string' || !okNum(f.calories) || !okNum(f.protein)) throw new Error('Invalid saved food in backup.');
  }
  return normalizeStore(obj);
}

// ---- CSV ----
const csvCell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function buildCsv(store) {
  const { days, settings } = store;
  const header = [
    'Date', 'Day_Type', 'Split_Focus', 'Total_Sets', 'Session_Vol_lbs', 'Cumulative_Vol_lbs',
    'Calories', 'Protein_g', 'Target_Cal_Range', 'Protein_Floor_Check', 'Weight_lbs', 'Waist_in', 'Chest_in', 'Hips_in', 'Arm_in', 'Thigh_in', 'Neck_in', 'Sleep_hrs', 'Steps', 'Meals'
  ];
  let cumulative = Number(settings.baseVol) || 0;
  const rows = Object.keys(days)
    .sort()
    .filter((d) => days[d].sets.length || days[d].meals.length || days[d].weight || days[d].waist || days[d].steps || Object.keys(days[d].body || {}).length)
    .map((date) => {
      const d = days[date];
      const vol = d.sets.reduce((a, s) => a + Number(s.volume || 0), 0);
      cumulative += vol;
      const cal = d.meals.reduce((a, m) => a + Number(m.calories || 0), 0);
      const prot = d.meals.reduce((a, m) => a + Number(m.protein || 0), 0);
      const win = settings.dayTypes[d.dayType];
      return [
        date, d.dayType, d.splitFocus, d.sets.length, vol.toFixed(1), cumulative.toFixed(1), cal, prot,
        win ? `${win.minCal} - ${win.maxCal}` : '',
        prot >= settings.proteinFloor ? `HIT (${settings.proteinFloor}g+)` : 'IN PROGRESS',
        d.weight, d.waist, d.body?.chest || '', d.body?.hips || '', d.body?.arm || '', d.body?.thigh || '', d.body?.neck || '', d.sleep, d.steps || '', d.meals.map((m) => m.name).join('; ')
      ];
    });
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
}

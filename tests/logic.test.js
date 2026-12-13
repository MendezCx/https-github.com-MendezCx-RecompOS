import { describe, it, expect, beforeEach } from 'vitest';
import { addDays, diffDays, weekStart, range } from '../src/logic/dates';
import { trendSeries, weeklyRate, weightSeries, parseWeight } from '../src/logic/trend';
import { estimateTdee, recommendTargets } from '../src/logic/tdee';
import { suggestNext, lastSession, bestScoreByDate } from '../src/logic/progression';
import { platesPerSide } from '../src/logic/plates';
import { weekGroupStats } from '../src/logic/volume';
import { recoveryStatus } from '../src/logic/recovery';
import { recompScore } from '../src/logic/score';
import { weeklyReport } from '../src/logic/weekly';
import { upsertFood, frequentFoods, proteinGapSuggestions } from '../src/logic/foods';
import { isNewPr } from '../src/logic/pr';
import { parseMacroText } from '../src/logic/parse';
import { DEFAULT_SETTINGS, emptyDay, normalizeStore, loadStore, saveStore, buildCsv, buildBackupJSON, parseBackupJSON, foodsFromHistory } from '../src/storage';

const S = DEFAULT_SETTINGS;
const mkDay = (o = {}) => ({ ...emptyDay(), ...o });
const meals = (cal, prot) => [{ id: 'm', name: 'x', calories: cal, protein: prot }];

describe('dates', () => {
  it('adds, diffs, weeks, ranges', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09'); // DST day
    expect(diffDays('2026-12-13', '2026-12-06')).toBe(7);
    expect(weekStart('2026-12-13')).toBe('2026-12-07'); // Sunday -> prior Monday
    expect(weekStart('2026-12-07')).toBe('2026-12-07');
    expect(range('2026-12-01', '2026-12-03')).toHaveLength(3);
  });
});

describe('trend weight', () => {
  it('rejects junk weights', () => {
    expect(parseWeight('161.5')).toBe(161.5);
    expect(parseWeight('')).toBeNull();
    expect(parseWeight('abc')).toBeNull();
    expect(parseWeight('12')).toBeNull();
  });
  it('smooths noise and reports rate', () => {
    const days = {};
    for (let i = 0; i < 21; i += 1) days[addDays('2026-11-20', i)] = mkDay({ weight: String(170 - i * 0.1 + (i % 2 ? 0.8 : -0.8)) });
    const tr = trendSeries(weightSeries(days));
    expect(tr).toHaveLength(21);
    const spread = (a) => Math.max(...a) - Math.min(...a);
    expect(spread(tr.slice(8).map((p) => p.trend))).toBeLessThan(spread(tr.slice(8).map((p) => p.w)));
    const rate = weeklyRate(tr);
    expect(rate).toBeLessThan(0); // losing
    expect(rate).toBeGreaterThan(-1.5);
  });
  it('rate needs a real time span', () => {
    const tr = trendSeries([{ date: '2026-12-01', w: 160 }, { date: '2026-12-02', w: 159 }]);
    expect(weeklyRate(tr)).toBeNull();
  });
});

describe('adaptive TDEE', () => {
  const build = (n, intake, perDay) => {
    const days = {};
    for (let i = n; i >= 1; i -= 1) {
      const d = addDays('2026-12-13', -i);
      days[d] = mkDay({ weight: (170 + perDay * (n - i)).toFixed(2), meals: meals(intake, 150) });
    }
    return days;
  };
  it('is not ready without enough data', () => {
    const est = estimateTdee(build(5, 2000, 0), '2026-12-13');
    expect(est.ready).toBe(false);
  });
  it('recovers maintenance when weight is flat', () => {
    const est = estimateTdee(build(24, 2200, 0), '2026-12-13');
    expect(est.ready).toBe(true);
    expect(est.tdee).toBeGreaterThan(2150);
    expect(est.tdee).toBeLessThan(2250);
  });
  it('estimates higher TDEE when losing on the same intake', () => {
    const est = estimateTdee(build(24, 2200, -0.1), '2026-12-13'); // ~ -0.7 lb/wk ≈ -350 kcal/day
    expect(est.tdee).toBeGreaterThan(2450);
    expect(est.tdee).toBeLessThan(2650);
  });
  it('ignores <800 kcal days as unlogged, not as fasting', () => {
    const days = build(24, 2200, 0);
    Object.keys(days).slice(0, 8).forEach((d) => (days[d].meals = meals(300, 20)));
    const est = estimateTdee(days, '2026-12-13');
    expect(est.completeDays).toBe(16);
  });
  it('recommendation asks before changing: hold vs shift', () => {
    const rec = recommendTargets({ tdee: 2500 }, { ...S, goalMode: 'maintain' });
    expect(rec.target).toBe(2500);
    expect(['raise', 'lower', 'hold']).toContain(rec.action);
    expect(recommendTargets({ tdee: 1990 }, { ...S, goalMode: 'maintain' }).action).toBe('hold');
  });
});

describe('progression', () => {
  const spec = { sets: 3, repMin: 8, repMax: 10 };
  const days = {
    '2026-12-01': mkDay({ sets: [1, 2, 3].map((i) => ({ id: `a${i}`, exercise: 'Bench Press', weight: 135, reps: 10 })) }),
    '2026-12-08': mkDay({ sets: [{ id: 'b1', exercise: 'Bench Press', weight: 140, reps: 8 }, { id: 'b2', exercise: 'Bench Press', weight: 140, reps: 8 }, { id: 'b3', exercise: 'Bench Press', weight: 140, reps: 7 }] })
  };
  it('finds the last session before a date', () => {
    expect(lastSession(days, 'Bench Press', '2026-12-13').date).toBe('2026-12-08');
    expect(lastSession(days, 'Bench Press', '2026-12-08').date).toBe('2026-12-01');
    expect(lastSession(days, 'Bench Press', '2026-12-01')).toBeNull();
    expect(lastSession(days, 'Squat', '2026-12-13')).toBeNull();
  });
  it('adds weight only after every set hits the top of the range', () => {
    expect(suggestNext(lastSession(days, 'Bench Press', '2026-12-08'), spec, 5)).toMatchObject({ weight: 140, progress: true, reps: 8 });
    const s = suggestNext(lastSession(days, 'Bench Press', '2026-12-13'), spec, 5);
    expect(s).toMatchObject({ weight: 140, progress: false });
    expect(s.reps).toBe(8); // min reps at top weight was 7 -> aim 8
  });
  it('handles bodyweight', () => {
    const last = { date: 'x', sets: [{ weight: 0, reps: 15 }, { weight: 0, reps: 15 }, { weight: 0, reps: 15 }] };
    expect(suggestNext(last, { sets: 3, repMin: 8, repMax: 15 })).toMatchObject({ weight: 0, progress: true });
  });
  it('charts best e1RM per day', () => {
    const pts = bestScoreByDate(days, 'Bench Press');
    expect(pts).toHaveLength(2);
    expect(pts[0].y).toBe(180); // 135 x 10
    expect(pts[1].y).toBeCloseTo(177.3, 1); // 140 x 8 is a slightly lower estimated 1RM
  });
});

describe('plates', () => {
  it('loads a bar', () => {
    const r = platesPerSide(135, 45);
    expect(r.perSide).toEqual([{ plate: 45, count: 1 }]);
    expect(r.ok).toBe(true);
    const r2 = platesPerSide(185, 45);
    expect(r2.perSide).toEqual([{ plate: 45, count: 1 }, { plate: 25, count: 1 }]);
    const r3 = platesPerSide(155, 45);
    expect(r3.perSide).toEqual([{ plate: 45, count: 1 }, { plate: 10, count: 1 }]);
    expect(platesPerSide(152.5, 45).ok).toBe(false); // needs a 1.25 plate
    expect(platesPerSide(40, 45).belowBar).toBe(true);
    expect(platesPerSide(136, 45).ok).toBe(false);
  });
});

describe('volume + recovery', () => {
  const days = {
    '2026-12-07': mkDay({ sets: [{ group: 'Chest', volume: 700 }, { group: 'Chest', volume: 650 }, { group: 'Back', volume: 500 }] }),
    '2026-12-11': mkDay({ sets: [{ group: 'Chest', volume: 800 }] })
  };
  it('sums by group for a week', () => {
    const w = weekGroupStats(days, '2026-12-07');
    expect(w.Chest).toEqual({ sets: 3, vol: 2150 });
    expect(w.Back.sets).toBe(1);
  });
  it('recovery categories', () => {
    const r = recoveryStatus(days, '2026-12-12', ['Chest', 'Back', 'Legs']);
    expect(r.Chest.status).toBe('fatigued'); // trained yesterday, needs ~3 days
    expect(r.Back.status).toBe('fresh'); // 5 days ago
    expect(recoveryStatus(days, '2026-12-13', ['Chest']).Chest.status).toBe('recovering'); // 2 of 3 days
  });
  it('untrained group + soreness extends recovery', () => {
    const r = recoveryStatus(days, '2026-12-12', ['Legs']);
    expect(r.Legs.status).toBe('untrained');
    const d2 = { ...days, '2026-12-12': mkDay({ soreness: { Back: 3 } }) };
    expect(recoveryStatus(d2, '2026-12-12', ['Back']).Back.status).not.toBe('fresh');
  });
});

describe('recomp score + weekly report', () => {
  const days = {};
  ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].forEach((d, i) => {
    days[d] = mkDay({ dayType: 'Single Session', meals: meals(1800, i < 4 ? 140 : 100), sets: i < 4 ? [{ id: `${d}`, exercise: 'Bench Press', group: 'Chest', weight: 135 + i, reps: 8, volume: 1000 }] : [], sleep: i % 2 ? '8' : '6' });
  });
  it('never penalises missing data', () => {
    const empty = recompScore({}, '2026-12-13', S);
    expect(empty.overall).toBeNull();
    expect(empty.metrics).toHaveLength(0);
  });
  it('scores what exists', () => {
    const sc = recompScore(days, '2026-12-13', S);
    const protein = sc.metrics.find((m) => m.key === 'protein');
    expect(protein.value).toBeCloseTo(0.8);
    expect(sc.metrics.find((m) => m.key === 'training').value).toBe(1);
    expect(sc.overall).toBeGreaterThan(0.5);
    expect(sc.metrics.find((m) => m.key === 'strength')).toBeUndefined(); // no prior-week data
  });
  it('report summarises', () => {
    const r = weeklyReport(days, '2026-12-13', S);
    expect(r.sessions).toBe(4);
    expect(r.avgProtein).toBe(132);
    expect(r.working.length).toBeGreaterThan(0);
    expect(r.focus.join(' ')).toMatch(/Sleep averaged/);
    const sparse = weeklyReport({ '2026-12-11': days['2026-12-11'] }, '2026-12-13', S);
    expect(sparse.focus.join(' ')).toMatch(/of 7 days logged/);
  });
  it('an unlogged week is no data, a logged week with no workouts is a real zero', () => {
    const only = { '2026-12-11': mkDay({ meals: meals(1800, 140) }) };
    expect(recompScore(only, '2026-12-13', S).metrics.find((m) => m.key === 'training').value).toBe(0);
  });
});

describe('food memory + protein gap', () => {
  it('remembers and learns corrections', () => {
    let f = upsertFood([], { name: 'Chicken & rice', calories: 600, protein: 40 }, '2026-12-01');
    f = upsertFood(f, { name: '  chicken & RICE ', calories: 550, protein: 45 }, '2026-12-02');
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ calories: 550, protein: 45, uses: 2, lastUsed: '2026-12-02' });
    expect(upsertFood(f, { name: '', calories: 1 }, 'x')).toBe(f);
  });
  it('orders by use', () => {
    let f = [];
    ['a', 'b', 'b', 'c', 'c', 'c'].forEach((n) => (f = upsertFood(f, { name: n, calories: 1, protein: 1 }, '2026-12-01')));
    expect(frequentFoods(f, 2).map((x) => x.name)).toEqual(['c', 'b']);
  });
  it('suggests foods that close the gap', () => {
    const foods = [
      { name: 'Yogurt', protein: 15, calories: 120 }, { name: 'Shake', protein: 30, calories: 160 },
      { name: 'Chicken', protein: 45, calories: 240 }, { name: 'Soda', protein: 0, calories: 150 }
    ];
    const s = proteinGapSuggestions(foods, 45, 400);
    expect(s[0].protein).toBeGreaterThanOrEqual(38);
    expect(s.every((x) => !x.items.some((i) => i.name === 'Soda'))).toBe(true);
    expect(proteinGapSuggestions(foods, 0, 400)).toEqual([]);
    expect(proteinGapSuggestions(foods, 200, 50)[0].partial).toBe(true);
  });
});

describe('pr + parse', () => {
  it('edit-aware PR', () => {
    const days = { d: mkDay({ sets: [{ id: 's1', exercise: 'X', weight: 100, reps: 5 }, { id: 's2', exercise: 'X', weight: 90, reps: 5 }] }) };
    expect(isNewPr(days, 'X', 100, 5)).toBe(false);
    expect(isNewPr(days, 'X', 100, 5, 0, 's1')).toBe(true); // excluding itself while editing
  });
  it('parses pasted macros', () => {
    expect(parseMacroText('Bistec: 31g protein, 535 kcal')[0]).toMatchObject({ protein: 31, calories: 535 });
  });
});

describe('storage', () => {
  beforeEach(() => localStorage.clear());
  it('loads a v3 save from the previous build and adds new fields', () => {
    const v3 = { days: { '2026-12-12': { meals: [{ id: 'a', name: 'x', protein: 1, calories: 1 }], sets: [], weight: '161.0', dayType: 'Rest Day', splitFocus: 'Off' } }, settings: { goalWeight: 165, proteinFloor: 140, proteinMax: 150, baseVol: 1, baseSets: 2, dayTypes: {} } };
    localStorage.setItem('recompos_v3', JSON.stringify(v3));
    const st = loadStore();
    expect(st.settings.goalWeight).toBe(165);
    expect(st.settings.restSeconds).toBe(90);
    expect(st.days['2026-12-12'].soreness).toEqual({});
    expect(st.foods.length).toBeGreaterThan(5);
    expect(st.templates.map((t) => t.name)).toEqual(['Push A', 'Pull A', 'Legs A']);
    expect(st.photos).toEqual([]);
  });
  it('migrates v2 flat keys', () => {
    localStorage.setItem('recompos_meals_v2', JSON.stringify([{ id: 'a', name: 'x', protein: 1, calories: 1 }]));
    const st = loadStore();
    expect(Object.values(st.days)[0].meals).toHaveLength(1);
  });
  it('round-trips and exports', () => {
    const st = normalizeStore({ days: { '2026-12-12': mkDay({ meals: [{ name: 'Chicken, "x"', calories: 5, protein: 5 }], waist: '32' }) } });
    saveStore(st);
    expect(JSON.stringify(loadStore())).toBe(JSON.stringify(st));
    expect(buildCsv(st)).toContain('"Chicken, ""x"""');
    expect(parseBackupJSON(buildBackupJSON(st)).days['2026-12-12'].waist).toBe('32');
    expect(() => parseBackupJSON('{"a":1}')).toThrow();
  });
});

// ---- Ported from ChatGPT's v1.2/v1.3 update (parser, backup validation, storage failure), plus the cases that motivated them ----
describe('pasted-text parser', () => {
  it('reads a multi-line block as ONE meal', () => {
    expect(parseMacroText('Chicken and rice\nCalories: 550 kcal\nProtein: 45g\nCarbs: 60g')).toEqual([{ name: 'Chicken and rice', calories: 550, protein: 45 }]);
  });
  it('reads several multi-line meals separated by blank lines', () => {
    const r = parseMacroText('Greek yogurt\nCalories: 130\nProtein: 20g\n\nWhey shake\nCalories: 160\nProtein: 30g');
    expect(r.map((x) => [x.name, x.calories, x.protein])).toEqual([['Greek yogurt', 130, 20], ['Whey shake', 160, 30]]);
  });
  it('ignores a Total line instead of double counting', () => {
    const r = parseMacroText('Chicken 200 kcal 30g protein\nRice 100 kcal 2g protein\nTotal: 300 kcal 32g protein');
    expect(r).toHaveLength(2);
  });
  it('keeps missing values null so they must be confirmed', () => {
    expect(parseMacroText('Rice 100 kcal')[0]).toMatchObject({ calories: 100, protein: null });
    expect(parseMacroText('Shake 30g protein')[0]).toMatchObject({ calories: null, protein: 30 });
  });
  it('cleans names', () => {
    expect(parseMacroText('Bistec con Papas: 31g protein, 535 kcal')[0].name).toBe('Bistec con Papas');
    expect(parseMacroText('- Eggs (2): ~156 kcal, 12g protein')[0].name).toBe('Eggs (2)');
    expect(parseMacroText('Chicken (200 kcal, 30g protein)')[0].name).toBe('Chicken');
    expect(parseMacroText('just words')).toEqual([]);
  });
});

describe('backup validation (entry by entry)', () => {
  const wrap = (days, extra = {}) => JSON.stringify({ app: 'RecompOS', days, ...extra });
  const day = (o) => ({ meals: [], sets: [], ...o });
  it.each([
    ['text where numbers belong', { '2026-12-01': day({ meals: [{ name: 'x', protein: 'lots', calories: 'many' }] }) }],
    ['negative calories', { '2026-12-01': day({ meals: [{ name: 'x', protein: 5, calories: -900 }] }) }],
    ['blank calories', { '2026-12-01': day({ meals: [{ name: 'x', protein: 5, calories: '' }] }) }],
    ['a date key that is not a date', { hello: day({}) }],
    ['a set with no exercise name', { '2026-12-01': day({ sets: [{ weight: 5, reps: 5, volume: 25 }] }) }],
    ['a null day', { '2026-12-01': null }],
    ['meals that are not a list', { '2026-12-01': { meals: 'x', sets: [] } }]
  ])('rejects %s', (_n, days) => {
    expect(() => parseBackupJSON(wrap(days))).toThrow();
  });
  it('rejects null/array days and bad lists', () => {
    expect(() => parseBackupJSON('{"app":"RecompOS","days":null}')).toThrow();
    expect(() => parseBackupJSON('{"app":"RecompOS","days":[]}')).toThrow();
    expect(() => parseBackupJSON(wrap({}, { foods: 'nope' }))).toThrow(/foods/);
    expect(() => parseBackupJSON(wrap({}, { foods: [{ name: 'x', calories: 'a', protein: 1 }] }))).toThrow(/saved food/);
  });
  it('still accepts a good backup, including bodyweight sets at 0 lb', () => {
    const ok = wrap({ '2026-12-01': day({ meals: [{ name: 'x', protein: 0, calories: 0 }], sets: [{ exercise: 'Hanging Leg Raises', weight: 0, reps: 10, volume: 0 }] }) });
    expect(parseBackupJSON(ok).days['2026-12-01'].sets).toHaveLength(1);
  });
});

describe('storage failure + upgrade backfill', () => {
  it('saveStore reports failure instead of swallowing it', () => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new Error('QuotaExceededError'); };
    try { expect(saveStore({ days: {} })).toBe(false); } finally { Storage.prototype.setItem = orig; }
    expect(saveStore({ days: {} })).toBe(true);
  });
  it('learns frequent foods from the meals you already logged (case-insensitive, latest macros win)', () => {
    const days = {
      '2026-12-01': mkDay({ meals: [{ name: 'Chicken Bowl', protein: 40, calories: 600 }, { name: 'Scanned Meal', protein: 1, calories: 1 }] }),
      '2026-12-02': mkDay({ meals: [{ name: 'chicken bowl', protein: 45, calories: 580 }] }),
      '2026-12-03': mkDay({ meals: [{ name: 'CHICKEN BOWL', protein: 46, calories: 570 }] })
    };
    const foods = foodsFromHistory(days);
    const bowl = foods.filter((f) => f.name.toLowerCase() === 'chicken bowl');
    expect(bowl).toHaveLength(1);
    expect(bowl[0]).toMatchObject({ uses: 3, protein: 46, calories: 570, lastUsed: '2026-12-03' });
    expect(foods.find((f) => f.name === 'Scanned Meal')).toBeUndefined(); // generic names are not remembered
    expect(frequentFoods(foods, 1)[0].name.toLowerCase()).toBe('chicken bowl');
  });
  it('does not rebuild foods when a save already has them (keeps your edits)', () => {
    const st = normalizeStore({ days: { '2026-12-01': mkDay({ meals: [{ name: 'Eggs', protein: 12, calories: 150 }] }) }, foods: [{ id: 'f1', name: 'Only this', protein: 1, calories: 1 }] });
    expect(st.foods.map((f) => f.name)).toEqual(['Only this']);
  });
  it('date math across a year boundary, both directions', () => {
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2025-12-31', 1)).toBe('2026-01-01');
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29'); // leap year
  });
});

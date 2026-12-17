import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within, waitFor, act } from '@testing-library/react';

vi.mock('@capacitor/camera', () => ({
  Camera: { getPhoto: vi.fn(async () => ({ base64String: 'AAAA', format: 'jpeg' })) },
  CameraResultType: { Base64: 'base64' },
  CameraSource: { Prompt: 'PROMPT', Camera: 'CAMERA', Photos: 'PHOTOS' }
}));
vi.mock('../src/photos', () => ({
  savePhoto: vi.fn(async () => {}),
  loadPhoto: vi.fn(async () => 'data:image/jpeg;base64,AAAA'),
  removePhoto: vi.fn(async () => {})
}));

import App from '../src/App.jsx';
import { Camera } from '@capacitor/camera';
import { todayStr, normalizeStore, emptyDay } from '../src/storage';
import { addDays } from '../src/logic/dates';

const T = todayStr();
const Y = addDays(T, -1);
const mkDay = (o = {}) => ({ ...emptyDay(), ...o });
const seed = (days = {}, extra = {}) => localStorage.setItem('recompos_v3', JSON.stringify(normalizeStore({ days, ...extra })));
const saved = () => JSON.parse(localStorage.getItem('recompos_v3'));
const go = (name) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}$`) }));
const setVal = (el, v) => fireEvent.change(el, { target: { value: v } });

beforeEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  Camera.getPhoto.mockClear?.();
});
afterEach(() => vi.useRealTimers());

describe('shell + dashboard', () => {
  it('opens on Dashboard with no fake data and 5 tabs', () => {
    render(<App />);
    expect(screen.getByText('Active Day Protocol')).toBeTruthy();
    expect(screen.getByText(/Nothing logged yet/)).toBeTruthy();
    ['Dashboard', 'Nutrition', 'Workout', 'Progress', 'Export'].forEach((n) => expect(screen.getByRole('button', { name: n })).toBeTruthy());
  });

  it('day navigation walks back and returns to today', () => {
    seed({ [Y]: mkDay({ meals: [{ id: 'y1', name: 'Yesterday oats', protein: 10, calories: 300, time: '8:00' }] }) });
    render(<App />);
    go('Nutrition');
    const inIntake = (n) => screen.queryByText(n, { selector: 'div.text-sm' }); // not the quick-log tile
    expect(inIntake('Yesterday oats')).toBeNull();
    fireEvent.click(screen.getByLabelText('Previous day'));
    expect(inIntake('Yesterday oats')).toBeTruthy();
    expect(screen.getByLabelText('Next day').disabled).toBe(false);
    fireEvent.click(screen.getByText('back to today'));
    expect(inIntake('Yesterday oats')).toBeNull();
  });

  it('settings edit persists and cannot make you lose data', () => {
    render(<App />);
    fireEvent.click(screen.getByText('Edit'));
    setVal(screen.getByLabelText('Goal (lb)'), '165');
    expect(screen.getByText('165 lb Goal')).toBeTruthy();
    expect(saved().settings.goalWeight).toBe(165);
  });
});

describe('nutrition', () => {
  it('frequent foods log with one tap and increment memory', () => {
    render(<App />);
    go('Nutrition');
    const grid = () => screen.getByText('ON Whey (1 Scoop)', { selector: 'div.line-clamp-1' }); // frequent-foods tile
    fireEvent.click(grid());
    expect(screen.getByText(/Today's Intake \(1\)/)).toBeTruthy();
    const food = saved().foods.find((f) => f.name === 'ON Whey (1 Scoop)');
    expect(food.uses).toBe(1);
    fireEvent.click(grid());
    expect(saved().foods.find((f) => f.name === 'ON Whey (1 Scoop)').uses).toBe(2);
  });

  it('manual entry is remembered; generic names are not', () => {
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByText('Manual'));
    setVal(screen.getByPlaceholderText(/Chicken Soup/), 'Turkey wrap');
    setVal(screen.getByPlaceholderText('Protein (g)'), '35');
    setVal(screen.getByPlaceholderText('Calories'), '480');
    fireEvent.click(screen.getByText('Log Food'));
    expect(saved().foods.find((f) => f.name === 'Turkey wrap')).toMatchObject({ protein: 35, calories: 480, uses: 1 });
    setVal(screen.getByPlaceholderText(/Chicken Soup/), 'Scanned Meal');
    fireEvent.click(screen.getByText('Log Food'));
    expect(saved().foods.find((f) => f.name === 'Scanned Meal')).toBeUndefined();
  });

  it('protein gap suggests foods, and logging one closes the gap', () => {
    seed({ [T]: mkDay({ meals: [{ id: 'a', name: 'Eggs', protein: 100, calories: 500, time: '8:00' }] }) });
    render(<App />);
    go('Nutrition');
    expect(screen.getByText('Macro gap')).toBeTruthy();
    expect(screen.getByText('30g')).toBeTruthy(); // 130 - 100
    const suggestion = screen.getAllByText(/^\+\d+g$/)[0];
    fireEvent.click(suggestion.closest('button'));
    expect(screen.getByText(/Protein floor reached/)).toBeTruthy();
  });

  it('copy yesterday', () => {
    seed({ [Y]: mkDay({ meals: [{ id: 'y1', name: 'Usual breakfast', protein: 30, calories: 420, time: '8:00' }] }) });
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByText(/Copy yesterday/));
    expect(screen.getByText('Usual breakfast', { selector: 'div.text-sm' })).toBeTruthy();
    expect(saved().days[T].meals).toHaveLength(1);
    expect(saved().days[Y].meals).toHaveLength(1); // source untouched
  });

  it('edit and delete a meal', () => {
    seed({ [T]: mkDay({ meals: [{ id: 'a', name: 'Rice bowl', protein: 20, calories: 500, time: '8:00' }] }) });
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByLabelText('Edit Rice bowl'));
    setVal(screen.getByLabelText('Meal name'), 'Rice bowl XL');
    const p = screen.getByText('Protein (g)').querySelector('input');
    setVal(p, '45');
    fireEvent.click(screen.getByText('Save changes'));
    expect(screen.getByText('Rice bowl XL')).toBeTruthy();
    expect(saved().days[T].meals[0].protein).toBe(45);
    fireEvent.click(screen.getByLabelText('Edit Rice bowl XL'));
    fireEvent.click(screen.getByText('Delete'));
    expect(screen.getByText(/Today's Intake \(0\)/)).toBeTruthy();
  });

  it('describe a meal with Gemini: review, correct, save, and remember the correction', async () => {
    localStorage.setItem('gemini_api_key', 'AIza-test');
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify([{ name: '2 eggs', calories: 156, protein: 12, carbs: 1, fats: 10 }, { name: 'Toast', calories: 160, protein: 6, carbs: 28, fats: 2 }]) }] } }] })
    }));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByText('✨ Describe'));
    setVal(screen.getByLabelText('Describe your meal'), '2 eggs and toast');
    fireEvent.click(screen.getByText('Estimate with Gemini'));
    await waitFor(() => expect(screen.getByText('Save to log')).toBeTruthy());
    // key goes in a header, never the URL
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).not.toMatch(/key=/);
    expect(init.headers['x-goog-api-key']).toBe('AIza-test');
    expect(JSON.parse(init.body).contents[0].parts[0].text).toMatch(/2 eggs and toast/);
    // correct the first item's protein before saving
    const proteinInputs = screen.getAllByLabelText('protein');
    setVal(proteinInputs[0], '14');
    fireEvent.click(screen.getByText('Save to log'));
    expect(screen.getByText(/Today's Intake \(2\)/)).toBeTruthy();
    expect(saved().foods.find((f) => f.name === '2 eggs').protein).toBe(14);
  });

  it('describe reports Gemini errors in plain words', async () => {
    localStorage.setItem('gemini_api_key', 'bad');
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 403, json: async () => ({ error: { message: 'API key not valid' } }) })));
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByText('✨ Describe'));
    setVal(screen.getByLabelText('Describe your meal'), 'soup');
    fireEvent.click(screen.getByText('Estimate with Gemini'));
    await waitFor(() => expect(screen.getByText(/rejected the API key/)).toBeTruthy());
  });

  it('barcode lookup via Open Food Facts, reviewed before logging', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ status: 1, product: { product_name: 'Greek Yogurt', brands: 'Chobani', serving_size: '150 g', nutriments: { 'energy-kcal_serving': 90, proteins_serving: 14, carbohydrates_serving: 6, fat_serving: 0 } } })
    }));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByText('Barcode'));
    expect(screen.getByText('Look up').closest('button').disabled).toBe(true);
    setVal(screen.getByLabelText('Barcode number'), '0818290010055');
    fireEvent.click(screen.getByText('Look up'));
    await waitFor(() => expect(screen.getByText(/Open Food Facts data/)).toBeTruthy());
    expect(fetchMock.mock.calls[0][0]).toMatch(/openfoodfacts\.org\/api\/v2\/product\/0818290010055/);
    fireEvent.click(screen.getByText('Save to log'));
    expect(screen.getByText('Chobani Greek Yogurt')).toBeTruthy();
  });

  it('barcode not found is a readable error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ status: 0 }) })));
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByText('Barcode'));
    setVal(screen.getByLabelText('Barcode number'), '12345678');
    fireEvent.click(screen.getByText('Look up'));
    await waitFor(() => expect(screen.getByText(/not found in Open Food Facts/)).toBeTruthy());
  });

  it('paste flow goes through review', () => {
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByText('Paste'));
    setVal(screen.getByLabelText('Paste meal text'), 'Bistec con Papas: 31g protein, 535 kcal');
    fireEvent.click(screen.getByText('Review & log'));
    fireEvent.click(screen.getByText('Save to log'));
    expect(screen.getByText(/Today's Intake \(1\)/)).toBeTruthy();
  });

  it('save several meals as one reusable meal', () => {
    seed({ [T]: mkDay({ meals: [
      { id: 'a', name: 'Eggs', protein: 12, calories: 150, time: '8:00' },
      { id: 'b', name: 'Toast', protein: 6, calories: 160, time: '8:00' }
    ] }) });
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByText('Select'));
    fireEvent.click(screen.getByLabelText('Select Eggs'));
    fireEvent.click(screen.getByLabelText('Select Toast'));
    fireEvent.click(screen.getByText(/Save 2 as one meal/));
    setVal(screen.getByLabelText('Meal combo name'), 'Morning breakfast');
    fireEvent.click(screen.getByText('Save'));
    const combo = saved().foods.find((f) => f.name === 'Morning breakfast');
    expect(combo).toMatchObject({ kind: 'meal', protein: 18, calories: 310 });
  });

  it('recipe builder computes per-serving macros', () => {
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByText('Manage'));
    fireEvent.click(screen.getByText('Recipe builder'));
    setVal(screen.getByLabelText('Recipe name'), 'Protein oats');
    const sel = screen.getByLabelText('Add ingredient');
    const whey = saved().foods.find((f) => f.name === 'ON Whey (2 Scoops)');
    setVal(sel, whey.id);
    setVal(screen.getByLabelText('Add ingredient'), saved().foods.find((f) => f.name === 'ON Whey (1 Scoop)').id);
    // 240 + 120 kcal, 48 + 24 g protein, over 2 servings
    setVal(screen.getByText('Servings this makes').querySelector('input'), '2');
    expect(screen.getByText(/36g P/)).toBeTruthy();
    fireEvent.click(screen.getByText('Save recipe'));
    expect(saved().foods.find((f) => f.name === 'Protein oats')).toMatchObject({ kind: 'recipe', protein: 36, calories: 180 });
  });

  it('clear day asks first and offers undo', () => {
    seed({ [T]: mkDay({ meals: [{ id: 'a', name: 'Eggs', protein: 12, calories: 150, time: '8:00' }] }) });
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByTitle('Clear Today'));
    fireEvent.click(screen.getByText('Cancel'));
    expect(screen.getByText(/Today's Intake \(1\)/)).toBeTruthy();
    fireEvent.click(screen.getByTitle('Clear Today'));
    fireEvent.click(screen.getByText('Clear'));
    expect(screen.getByText(/Today's Intake \(0\)/)).toBeTruthy();
    fireEvent.click(screen.getByText('Undo'));
    expect(screen.getByText(/Today's Intake \(1\)/)).toBeTruthy();
  });
});

const sets3 = (ex, w, r) => [1, 2, 3].map((i) => ({ id: `${ex}-${i}`, exercise: ex, group: 'Chest', weight: w, reps: r, volume: w * r }));

describe('workout', () => {
  it('template shows last time and a double-progression hint, logs sets, starts rest timer', () => {
    seed({ [Y]: mkDay({ sets: sets3('Bench Press', 135, 10) }) });
    render(<App />);
    go('Workout');
    fireEvent.click(screen.getByRole('button', { name: 'Push A' }));
    expect(screen.getAllByText(/Last \(/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Hit 10 reps on every set last time. Add 5 lb/).length).toBeGreaterThan(0);
    // prefilled with the suggestion
    expect(screen.getByLabelText('Bench Press weight').value).toBe('140');
    setVal(screen.getByLabelText('Bench Press reps'), '8');
    fireEvent.click(screen.getByLabelText('Log set for Bench Press'));
    expect(screen.getByText('1/3 sets')).toBeTruthy();
    expect(screen.getByRole('timer')).toBeTruthy();
    expect(screen.getByText(/Rest 1:3\d|Rest 1:30/)).toBeTruthy();
    expect(saved().days[T].splitFocus).toBe('Push A');
    expect(saved().days[T].sets[0]).toMatchObject({ exercise: 'Bench Press', weight: 140, reps: 8, volume: 1120 });
    // next set prefilled to repeat the one just done
    expect(screen.getByLabelText('Bench Press weight').value).toBe('140');
    fireEvent.click(screen.getByText('Skip'));
    expect(screen.queryByRole('timer')).toBeNull();
  });

  it('rest timer can be turned off in settings', () => {
    seed({}, { settings: { restEnabled: false } });
    render(<App />);
    go('Workout');
    setVal(screen.getByPlaceholderText('Weight (lbs)'), '100');
    setVal(screen.getByPlaceholderText('Reps'), '10');
    fireEvent.click(screen.getByText('Add Set'));
    expect(screen.queryByRole('timer')).toBeNull();
    expect(screen.getByText(/Today's sets \(1\)/)).toBeTruthy();
  });

  it('rest timer extends and fires a vibration at zero', () => {
    // tests/setup.js freezes Date; switch to fully fake timers from that same instant
    const noon = new Date();
    vi.useRealTimers();
    vi.useFakeTimers({ now: noon });
    const vib = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vib, configurable: true });
    seed({}, { settings: { restSeconds: 5 } });
    render(<App />);
    go('Workout');
    setVal(screen.getByPlaceholderText('Weight (lbs)'), '100');
    setVal(screen.getByPlaceholderText('Reps'), '10');
    fireEvent.click(screen.getByText('Add Set'));
    expect(screen.getByText('Rest 0:05')).toBeTruthy();
    fireEvent.click(screen.getByText('+15s'));
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByText(/Rest 0:(19|18)/)).toBeTruthy();
    act(() => vi.advanceTimersByTime(25000));
    expect(vib).toHaveBeenCalled();
    expect(screen.getByText(/Rest over/)).toBeTruthy();
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.queryByRole('timer')).toBeNull();
  });

  it('PR only against your own history; edit a set; delete a set', () => {
    render(<App />);
    go('Workout');
    const w = screen.getByPlaceholderText('Weight (lbs)');
    const r = screen.getByPlaceholderText('Reps');
    const add = () => fireEvent.click(screen.getByText('Add Set'));
    setVal(w, '140'); setVal(r, '5'); add(); // 700 > legacy 135 -> PR
    setVal(w, '100'); setVal(r, '5'); add(); // lighter
    expect(screen.getAllByText('PR')).toHaveLength(1);
    setVal(w, '145'); setVal(r, '5'); add();
    expect(screen.getAllByText('PR')).toHaveLength(2);
    // edit the 145 set down to 105: PR flag goes away
    fireEvent.click(screen.getByLabelText('Edit set 3'));
    const modal = screen.getByText('Edit set').closest('div').parentElement;
    setVal(within(modal).getByText('Weight (lbs)').querySelector('input'), '105');
    fireEvent.click(screen.getByText('Save changes'));
    expect(screen.getAllByText('PR')).toHaveLength(1);
    expect(saved().days[T].sets[2].volume).toBe(525);
    fireEvent.click(screen.getByLabelText('Edit set 2'));
    fireEvent.click(screen.getByText('Delete'));
    expect(screen.getByText(/Today's sets \(2\)/)).toBeTruthy();
  });

  it('plate calculator', () => {
    render(<App />);
    go('Workout');
    setVal(screen.getByText('Target weight (lbs)').querySelector('input'), '185');
    const plates = screen.getByLabelText('Plates per side');
    expect(plates.textContent).toMatch(/1 × 45/);
    expect(plates.textContent).toMatch(/1 × 25/);
    setVal(screen.getByText('Target weight (lbs)').querySelector('input'), '152.5');
    expect(screen.getByText(/Closest you can load is/)).toBeTruthy();
    setVal(screen.getByText('Target weight (lbs)').querySelector('input'), '30');
    expect(screen.getByText(/lighter than the bar/)).toBeTruthy();
  });

  it('edit templates and add a custom exercise', () => {
    render(<App />);
    go('Workout');
    fireEvent.click(screen.getByText('Edit templates'));
    fireEvent.click(within(screen.getByText('Workout templates').parentElement.parentElement).getByText('Push A'));
    setVal(screen.getByLabelText('Template name'), 'Push Heavy');
    fireEvent.click(screen.getByText('Save template'));
    expect(saved().templates.find((t) => t.name === 'Push Heavy')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Close'));
    fireEvent.click(screen.getByText('+ Add a custom exercise'));
    setVal(screen.getByLabelText('New exercise name'), 'Dips');
    fireEvent.click(screen.getByText('Add'));
    expect(saved().settings.customExercises).toEqual([{ name: 'Dips', group: 'Chest' }]);
  });

  it('strength chart appears once a lift has history', () => {
    seed({ [addDays(T, -7)]: mkDay({ sets: sets3('Bench Press', 135, 8) }), [Y]: mkDay({ sets: sets3('Bench Press', 140, 8) }) });
    render(<App />);
    go('Workout');
    expect(screen.getByLabelText('Chart exercise').value).toBe('Bench Press');
    expect(screen.getByText(/Best day:/)).toBeTruthy();
  });
});

const weighIns = (n, start, perDay, intake = 2200) => {
  const days = {};
  for (let i = n; i >= 1; i -= 1) {
    days[addDays(T, -i)] = mkDay({ weight: (start + perDay * (n - i)).toFixed(2), meals: [{ id: `m${i}`, name: 'x', protein: 150, calories: intake, time: '8:00' }], dayType: 'Single Session', sleep: '7.5' });
  }
  return days;
};

describe('progress', () => {
  it('check-in saves weight, waist, sleep and soreness', () => {
    render(<App />);
    go('Progress');
    setVal(screen.getByLabelText('Weight (lbs)'), '161.4');
    setVal(screen.getByLabelText('Waist (in)'), '32');
    setVal(screen.getByLabelText('Sleep (hrs)'), '7.5');
    fireEvent.click(screen.getByLabelText('Soreness Chest'));
    fireEvent.click(screen.getByLabelText('Soreness Chest'));
    const d = saved().days[T];
    expect(d).toMatchObject({ weight: '161.4', waist: '32', sleep: '7.5' });
    expect(d.soreness.Chest).toBe(2);
  });

  it('trend weight + rate with a month of weigh-ins, and on the dashboard', () => {
    seed(weighIns(24, 170, -0.1));
    render(<App />);
    go('Progress');
    expect(screen.getByText('Trend weight')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'chart' })).toBeTruthy();
    go('Dashboard');
    expect(screen.getByText(/lb trend/)).toBeTruthy();
    expect(screen.getByText(/lb\/week/)).toBeTruthy();
  });

  it('adaptive calories: explains what it needs, then recommends and only changes targets after confirmation', () => {
    seed({});
    const { unmount } = render(<App />);
    go('Progress');
    go('Review');
    expect(screen.getByText(/Needs a few weeks of data/)).toBeTruthy();
    unmount();
    cleanup();
    seed(weighIns(24, 170, -0.1, 2300), { settings: { goalMode: 'maintain' } });
    render(<App />);
    go('Progress');
    go('Review');
    expect(screen.getByText('Estimated maintenance')).toBeTruthy();
    const before = JSON.stringify(saved().settings.dayTypes);
    fireEvent.click(screen.getByText(/^Apply/));
    expect(JSON.stringify(saved().settings.dayTypes)).toBe(before); // not yet: needs confirmation
    expect(screen.getByText('Change calorie ranges?')).toBeTruthy();
    fireEvent.click(screen.getByText('Apply', { selector: 'button.flex-1' }));
    expect(JSON.stringify(saved().settings.dayTypes)).not.toBe(before);
  });

  it('weekly report, score, recovery, volume and protein calendar render from real data', () => {
    seed({
      [Y]: mkDay({ dayType: 'Single Session', splitFocus: 'Push A', meals: [{ id: 'a', name: 'x', protein: 140, calories: 1800, time: '8:00' }], sets: sets3('Bench Press', 135, 8), sleep: '8' }),
      [addDays(T, -8)]: mkDay({ sets: sets3('Bench Press', 130, 8) })
    });
    render(<App />);
    go('Progress');
    go('Review');
    expect(screen.getByText('Weekly report (last 7 days)')).toBeTruthy();
    expect(screen.getByText('Recomp score (7 days)')).toBeTruthy();
    expect(screen.getByText('Strength progression')).toBeTruthy();
    expect(screen.getByText('Protein adherence')).toBeTruthy(); // part of the recomp score
    go('Training');
    const rec = screen.getByText('Muscle recovery').closest('div.bg-zinc-900');
    expect(within(rec).getByText('Chest').parentElement.textContent).toMatch(/fatigued|recovering/i);
    expect(screen.getByText('Weekly sets per muscle group')).toBeTruthy();
    go('Intake');
    expect(screen.getByLabelText(new RegExp(`${Y} 140g`))).toBeTruthy();
  });

  it('score can be hidden, and an empty week is not scored', () => {
    render(<App />);
    go('Progress');
    go('Review');
    expect(screen.getByText(/Nothing to score yet/)).toBeTruthy();
    go('Dashboard');
    fireEvent.click(screen.getByText('Edit'));
    fireEvent.click(screen.getByLabelText('Show recomp score in Progress'));
    go('Progress');
    go('Review');
    expect(screen.queryByText('Recomp score (7 days)')).toBeNull();
  });

  it('weekly report: Gemini explanation only sends aggregate stats', async () => {
    localStorage.setItem('gemini_api_key', 'k');
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'Solid week. Keep protein steady.' }] } }] }) }));
    vi.stubGlobal('fetch', fetchMock);
    seed({ [Y]: mkDay({ meals: [{ id: 'secret', name: 'Super private snack', protein: 140, calories: 1800, time: '8:00' }] }) });
    render(<App />);
    go('Progress');
    go('Review');
    fireEvent.click(screen.getByText(/Explain my week/));
    await waitFor(() => expect(screen.getByText(/Solid week/)).toBeTruthy());
    const body = fetchMock.mock.calls[0][1].body;
    expect(body).not.toMatch(/Super private snack/);
  });

  it('progress photos: add, compare, delete (files stay out of the JSON)', async () => {
    render(<App />);
    go('Progress');
    fireEvent.click(screen.getByText('Take photo'));
    await waitFor(() => expect(saved().photos).toHaveLength(1));
    expect(saved().photos[0]).toMatchObject({ date: T, pose: 'front', format: 'jpeg' });
    expect(JSON.stringify(saved())).not.toMatch(/AAAA/); // no image bytes in the store
    setVal(screen.getByLabelText('Photo pose'), 'side');
    fireEvent.click(screen.getByText('Take photo'));
    await waitFor(() => expect(saved().photos).toHaveLength(2));
    expect(screen.getByLabelText('Compare before')).toBeTruthy();
    fireEvent.click(screen.getAllByLabelText(`Delete photo ${T}`)[0]);
    fireEvent.click(screen.getByText('Delete'));
    await waitFor(() => expect(saved().photos).toHaveLength(1));
  });
});

describe('persistence + upgrade', () => {
  it('upgrades the previous build save without losing anything', () => {
    localStorage.setItem('recompos_v3', JSON.stringify({
      days: { [T]: { meals: [{ id: 'a', name: 'Old meal', protein: 31, calories: 535, time: '2:30 PM' }], sets: [], weight: '161.0', dayType: 'Rest Day', splitFocus: 'Off' } },
      settings: { goalWeight: 163, proteinFloor: 140, proteinMax: 150, baseVol: 280397.5, baseSets: 604, dayTypes: {} }
    }));
    render(<App />);
    expect(screen.getByText('163 lb Goal')).toBeTruthy();
    go('Nutrition');
    expect(screen.getByText('Old meal', { selector: 'div.text-sm' })).toBeTruthy();
    go('Workout');
    expect(screen.getByRole('button', { name: 'Push A' })).toBeTruthy();
  });

  it('data survives a remount', () => {
    const { unmount } = render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getAllByText('Chicken Burrito Con Todo').find((el) => el.tagName !== 'OPTION'));
    unmount();
    render(<App />);
    go('Nutrition');
    expect(screen.getByText(/Today's Intake \(1\)/)).toBeTruthy();
  });

  it('backup restore asks first and keeps photos', async () => {
    seed({ [T]: mkDay({ meals: [{ id: 'z', name: 'Current meal', protein: 1, calories: 1, time: '1' }] }) }, { photos: [{ id: 'ph1', date: T, pose: 'front', format: 'jpeg' }] });
    render(<App />);
    go('Export');
    const backup = JSON.stringify({ app: 'RecompOS', version: 4, days: { [Y]: mkDay({ meals: [{ id: 'b', name: 'Backed up meal', protein: 5, calories: 5, time: '1' }] }) } });
    const file = new File([backup], 'b.json', { type: 'application/json' });
    file.text = async () => backup;
    const input = document.querySelector('input[type=file]');
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(screen.getByText('Restore this backup?')).toBeTruthy());
    expect(saved().days[T].meals[0].name).toBe('Current meal'); // untouched until confirmed
    fireEvent.click(screen.getByText('Restore'));
    await waitFor(() => expect(saved().days[T]).toBeUndefined()); // restore also clears the widget outbox first, so it is async
    expect(saved().days[Y].meals[0].name).toBe('Backed up meal');
    expect(saved().photos).toHaveLength(1);
  });

  it('a bad backup file is rejected without touching data', async () => {
    seed({ [T]: mkDay({ meals: [{ id: 'z', name: 'Keep me', protein: 1, calories: 1, time: '1' }] }) });
    render(<App />);
    go('Export');
    const file = new File(['nope'], 'x.json');
    file.text = async () => 'not json';
    fireEvent.change(document.querySelector('input[type=file]'), { target: { files: [file] } });
    await waitFor(() => expect(screen.getByText(/not valid JSON/)).toBeTruthy());
    expect(saved().days[T].meals[0].name).toBe('Keep me');
  });
});

describe('v1.2/v1.3 ideas folded in', () => {
  it('multi-line paste becomes one meal; unknown values must be confirmed before saving', () => {
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByText('Paste'));
    setVal(screen.getByLabelText('Paste meal text'), 'Chicken and rice\nCalories: 550 kcal\nProtein: 45g\nCarbs: 60g');
    expect(screen.getByText(/Detected \(1\)/)).toBeTruthy();
    fireEvent.click(screen.getByText('Review & log'));
    fireEvent.click(screen.getByText('Save to log'));
    expect(screen.getByText(/Today's Intake \(1\)/)).toBeTruthy();
    expect(saved().days[T].meals[0]).toMatchObject({ name: 'Chicken and rice', calories: 550, protein: 45 });
  });

  it('a pasted item missing protein blocks Save until you fill it in', () => {
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByText('Paste'));
    setVal(screen.getByLabelText('Paste meal text'), 'Rice 100 kcal');
    fireEvent.click(screen.getByText('Review & log'));
    expect(screen.getByText(/Some values were not found/)).toBeTruthy();
    const save = screen.getByText('Save to log').closest('button');
    expect(save.disabled).toBe(true);
    setVal(screen.getByLabelText('protein'), '2');
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    expect(saved().days[T].meals[0]).toMatchObject({ name: 'Rice', calories: 100, protein: 2 });
  });

  it('warns loudly when the phone refuses to save', () => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new Error('QuotaExceededError'); };
    try {
      render(<App />);
      expect(screen.getByRole('alert').textContent).toMatch(/Not saving/);
    } finally {
      Storage.prototype.setItem = orig;
    }
  });

  it('copy yesterday twice asks before double counting', () => {
    seed({ [Y]: mkDay({ meals: [{ id: 'y1', name: 'Usual breakfast', protein: 30, calories: 420, time: '8:00' }] }) });
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByText(/Copy yesterday/));
    expect(saved().days[T].meals).toHaveLength(1);
    fireEvent.click(screen.getByText(/Copy yesterday/));
    expect(screen.getByText('Copy again?')).toBeTruthy();
    fireEvent.click(screen.getByText('Cancel'));
    expect(saved().days[T].meals).toHaveLength(1); // cancelled: no duplicate
    fireEvent.click(screen.getByText(/Copy yesterday/));
    fireEvent.click(screen.getByText('Copy anyway'));
    expect(saved().days[T].meals).toHaveLength(2);
  });

  it('portion scaling logs a scaled entry without changing the remembered serving', () => {
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByText('1½×'));
    fireEvent.click(screen.getByText('ON Whey (1 Scoop)', { selector: 'div.line-clamp-1' }));
    const m = saved().days[T].meals[0];
    expect(m).toMatchObject({ name: 'ON Whey (1 Scoop) ×1.5', protein: 36, calories: 180 });
    const food = saved().foods.find((f) => f.name === 'ON Whey (1 Scoop)');
    expect(food).toMatchObject({ protein: 24, calories: 120, uses: 0 }); // unchanged
  });

  it('plate sizes are editable and saved', () => {
    render(<App />);
    go('Workout');
    setVal(screen.getByLabelText('Plate sizes'), '45, 10');
    expect(saved().settings.plates).toEqual([45, 10]);
    setVal(screen.getByText('Target weight (lbs)').querySelector('input'), '185');
    // 70 per side with only 45s and 10s: 45 + 10 + 10 = 65, 5 short per side
    expect(screen.getByLabelText('Plates per side').textContent).toMatch(/1 × 45.*2 × 10/);
    expect(screen.getByText(/Closest you can load is/)).toBeTruthy();
  });

  it('your existing history seeds the frequent-foods list on upgrade', () => {
    localStorage.setItem('recompos_v3', JSON.stringify({
      days: {
        [addDays(T, -2)]: { meals: [{ id: '1', name: 'Steak tacos', protein: 40, calories: 650, time: '1' }], sets: [] },
        [Y]: { meals: [{ id: '2', name: 'steak tacos', protein: 42, calories: 640, time: '1' }], sets: [] }
      },
      settings: {}
    }));
    render(<App />);
    go('Nutrition');
    expect(screen.getByText('Steak tacos', { selector: 'div.line-clamp-1' })).toBeTruthy(); // tile exists on day one
    const f = saved().foods.find((x) => x.name.toLowerCase() === 'steak tacos');
    expect(f).toMatchObject({ uses: 2, protein: 42, calories: 640 }); // counted case-insensitively, latest macros win
  });
});

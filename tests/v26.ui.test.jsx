import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';

vi.mock('@capacitor/camera', () => ({
  Camera: { getPhoto: vi.fn(async () => ({ base64String: 'AAAA', format: 'jpeg' })) },
  CameraResultType: { Base64: 'base64' },
  CameraSource: { Prompt: 'PROMPT', Camera: 'CAMERA', Photos: 'PHOTOS' }
}));
vi.mock('../src/photos', () => ({ savePhoto: vi.fn(async () => {}), loadPhoto: vi.fn(async () => ''), removePhoto: vi.fn(async () => {}) }));
vi.mock('../src/exporter', () => ({ saveAndShare: vi.fn(async () => {}) }));

import App from '../src/App.jsx';
import { todayStr, normalizeStore, emptyDay } from '../src/storage';
import { addDays } from '../src/logic/dates';

const T = todayStr();
const D1 = addDays(T, -3);
const D2 = addDays(T, -2);
const D3 = addDays(T, -1);
const mkDay = (o = {}) => ({ ...emptyDay(), ...o });
const seed = (days = {}, extra = {}) => localStorage.setItem('recompos_v3', JSON.stringify(normalizeStore({ days, ...extra })));
const saved = () => JSON.parse(localStorage.getItem('recompos_v3'));
const go = (name) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}$`) }));
const setVal = (el, v) => fireEvent.change(el, { target: { value: v } });
const aSet = (exercise, group, weight, reps, note) => ({ id: `s-${Math.random()}`, exercise, group, weight, reps, volume: weight * reps, ...(note ? { note } : {}) });
const meal = (name, protein = 10, calories = 100) => ({ id: `m-${name}`, name, protein, calories, time: '1:00 PM' });

let write;
beforeEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  write = vi.fn();
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true });
});
afterEach(() => vi.useRealTimers());

// four days of history: meals only, sets, a weigh-in only, and today with sets
const history = () => ({
  [D1]: mkDay({ dayType: 'Two-a-Day', splitFocus: 'Push', meals: [meal('Eggs', 20, 300)] }),
  [D2]: mkDay({ dayType: 'Single Session', splitFocus: 'Legs', sets: [aSet('Leg Curl', 'Legs', 50, 15), aSet('Leg Curl', 'Legs', 65, 15), aSet('Leg Extension', 'Legs', 50, 15)] }),
  [D3]: mkDay({ weight: '161' }),
  [T]: mkDay({ sets: [aSet('Bench Press', 'Chest', 135, 1, 'failed 140'), aSet('Bench Press', 'Chest', 95, 14)], steps: 4321 })
});

describe('Export: copy a single day in your sheet\'s layout', () => {
  it('works on a brand-new app with nothing logged (this used to crash)', () => {
    render(<App />);
    go('Export');
    fireEvent.click(screen.getByText(/Copy Daily_Log Row/));
    const cols = write.mock.calls[0][0].split('\t');
    expect(cols).toHaveLength(13);
    expect(cols[0]).toBe(T);
  });
  it('has the Steps column before the notes, and your sheet\'s day-type spelling', () => {
    seed(history());
    render(<App />);
    go('Export');
    fireEvent.click(screen.getByText(/Copy Daily_Log Row/));
    const cols = write.mock.calls[0][0].split('\t');
    expect(cols).toHaveLength(13);
    expect(cols[1]).toBe('Single-Session');
    expect(cols[3]).toBe('2');
    expect(cols[11]).toBe('4321');
    expect(cols[12]).toMatch(/^Single-Session /);
  });
  it('set rows are numbered per exercise, carry the note, and end with the Total row', () => {
    seed(history());
    render(<App />);
    go('Export');
    fireEvent.click(screen.getByText(/Copy Lift_Details Rows/));
    const lines = write.mock.calls[0][0].split('\n').map((l) => l.split('\t'));
    expect(lines).toHaveLength(3);
    expect(lines[0]).toEqual([T, 'Bench Press', 'Chest', '1', '135', '1', '135', 'failed 140']);
    expect(lines[1].slice(0, 4)).toEqual([T, 'Bench Press', 'Chest', '2']);
    expect(lines[2][0]).toBe(`Total (${T})`);
    expect(lines[2][1]).toBe('2 Sets');
    expect(lines[2][7]).toBe('1,465.0 lbs total volume across 2 sets');
  });
});

describe('Export: catch up in one paste', () => {
  it('counts what your sheet is missing', () => {
    seed(history());
    render(<App />);
    go('Export');
    expect(screen.getByText('Copy Daily_Log rows (4 days)')).toBeTruthy();
    expect(screen.getByText('Copy set rows (5 sets, 2 days)')).toBeTruthy();
  });

  it('copies every missing day, oldest first, one row each, and moves the marker forward', async () => {
    seed(history());
    render(<App />);
    go('Export');
    fireEvent.click(screen.getByText('Copy Daily_Log rows (4 days)'));
    await waitFor(() => expect(saved().settings.sheetDailyThrough).toBe(T));
    const lines = write.mock.calls[0][0].split('\n');
    expect(lines.map((l) => l.split('\t')[0])).toEqual([D1, D2, D3, T]);
    lines.forEach((l) => expect(l.split('\t')).toHaveLength(13));
    expect(lines[0].split('\t')[1]).toBe('2-a-Day');
    expect(screen.getByText('Copied Daily_Log rows!')).toBeTruthy(); // confirmation, and nothing left to copy
    expect(screen.getByText('Copied Daily_Log rows!').closest('button').disabled).toBe(true);
    expect(saved().settings.sheetSetsThrough).toBe(''); // the other tab is tracked separately
  });

  it('only copies days after the date you say the sheet already has', async () => {
    seed(history());
    render(<App />);
    go('Export');
    setVal(screen.getByLabelText('Daily_Log is up to date through'), D2);
    expect(screen.getByText('Copy Daily_Log rows (2 days)')).toBeTruthy();
    fireEvent.click(screen.getByText('Copy Daily_Log rows (2 days)'));
    await waitFor(() => expect(write).toHaveBeenCalled());
    expect(write.mock.calls[0][0].split('\n').map((l) => l.split('\t')[0])).toEqual([D3, T]);
  });

  it('set rows for several days include each day\'s Total row; the toggle removes them', async () => {
    seed(history());
    render(<App />);
    go('Export');
    fireEvent.click(screen.getByText('Copy set rows (5 sets, 2 days)'));
    await waitFor(() => expect(saved().settings.sheetSetsThrough).toBe(T));
    const first = write.mock.calls[0][0].split('\n');
    expect(first).toHaveLength(5 + 2);
    expect(first.filter((l) => l.startsWith('Total ('))).toHaveLength(2);
    expect(saved().settings.sheetDailyThrough).toBe('');
    // turn the totals off and copy again from the start
    fireEvent.click(screen.getByLabelText('Add a total row after each day'));
    expect(saved().settings.sheetTotalRows).toBe(false);
    setVal(screen.getByLabelText('Lift_Details is up to date through'), '');
    fireEvent.click(screen.getByText(/set rows/i, { selector: 'button' }));
    await waitFor(() => expect(write).toHaveBeenCalledTimes(2));
    expect(write.mock.calls[1][0].split('\n')).toHaveLength(5);
    expect(write.mock.calls[1][0]).not.toMatch(/Total \(/);
  });

  it('a day you log afterwards shows up as the next thing to paste', async () => {
    seed({ [D2]: history()[D2] });
    render(<App />);
    go('Export');
    fireEvent.click(screen.getByText('Copy Daily_Log rows (1 day)'));
    await waitFor(() => expect(saved().settings.sheetDailyThrough).toBe(D2));
    expect(screen.getByText('Copied Daily_Log rows!').closest('button').disabled).toBe(true);
    cleanup();
    seed({ ...{ [D2]: history()[D2] }, [T]: history()[T] }, { settings: { sheetDailyThrough: D2 } });
    render(<App />);
    go('Export');
    expect(screen.getByText('Copy Daily_Log rows (1 day)')).toBeTruthy();
  });

  it('with nothing logged the buttons are off', () => {
    render(<App />);
    go('Export');
    expect(screen.getByText('Copy Daily_Log rows (0 days)').closest('button').disabled).toBe(true);
    expect(screen.getByText(/Copy set rows \(0 sets/).closest('button').disabled).toBe(true);
    expect(screen.getByText('Copy benchmark rows (0 lifts)').closest('button').disabled).toBe(true);
  });

  it('benchmark rows: one per lift, seven columns, and honest about what they cover', async () => {
    seed(history());
    render(<App />);
    go('Export');
    expect(screen.getByText('Copy benchmark rows (3 lifts)')).toBeTruthy();
    fireEvent.click(screen.getByText('Copy benchmark rows (3 lifts)'));
    await waitFor(() => expect(write).toHaveBeenCalled());
    const rows = write.mock.calls[0][0].split('\n').map((l) => l.split('\t'));
    expect(rows).toHaveLength(3);
    rows.forEach((r) => expect(r).toHaveLength(7));
    expect(rows.map((r) => r[0])).toEqual(['Bench Press', 'Leg Curl', 'Leg Extension']);
    expect(rows[0][2]).toBe('135 lbs x 1 rep');
    expect(rows[0][4]).toBe('1,330 lbs (95 x 14 on ' + T.slice(5).replace('-', '/') + ')');
    expect(screen.getByText(/do not include lifts from before it/)).toBeTruthy();
  });
});

describe('a note on each set', () => {
  it('log a set with a note in the Workout tab; it shows, and the note box clears', () => {
    render(<App />);
    go('Workout');
    setVal(screen.getByPlaceholderText('Weight (lbs)'), '135');
    setVal(screen.getByPlaceholderText('Reps'), '1');
    setVal(screen.getByLabelText('New set note'), 'failed 140, rest-pause');
    fireEvent.click(screen.getByText('Add Set'));
    expect(saved().days[T].sets[0].note).toBe('failed 140, rest-pause');
    expect(screen.getByText(/failed 140, rest-pause/)).toBeTruthy();
    expect(screen.getByLabelText('New set note').value).toBe('');
  });

  it('a set without a note has no note field at all (data stays lean)', () => {
    render(<App />);
    go('Workout');
    setVal(screen.getByPlaceholderText('Weight (lbs)'), '100');
    setVal(screen.getByPlaceholderText('Reps'), '10');
    fireEvent.click(screen.getByText('Add Set'));
    expect('note' in saved().days[T].sets[0]).toBe(false);
  });

  it('edit adds, changes and clears a note', () => {
    seed({ [T]: mkDay({ sets: [aSet('Bench Press', 'Chest', 135, 1)] }) });
    render(<App />);
    go('Workout');
    fireEvent.click(screen.getByLabelText('Edit set 1'));
    setVal(screen.getByLabelText('Set note'), 'still really sore');
    fireEvent.click(screen.getByText('Save changes'));
    expect(saved().days[T].sets[0].note).toBe('still really sore');
    fireEvent.click(screen.getByLabelText('Edit set 1'));
    expect(screen.getByLabelText('Set note').value).toBe('still really sore');
    setVal(screen.getByLabelText('Set note'), '   ');
    fireEvent.click(screen.getByText('Save changes'));
    expect('note' in saved().days[T].sets[0]).toBe(false);
  });

  it('editing weight or reps keeps the note', () => {
    seed({ [T]: mkDay({ sets: [aSet('Bench Press', 'Chest', 135, 1, 'milestone')] }) });
    render(<App />);
    go('Workout');
    fireEvent.click(screen.getByLabelText('Edit set 1'));
    const modal = screen.getByText('Edit set').closest('div');
    setVal(within(modal.parentElement).getByText('Weight (lbs)').querySelector('input'), '140');
    fireEvent.click(screen.getByText('Save changes'));
    expect(saved().days[T].sets[0]).toMatchObject({ weight: 140, note: 'milestone' });
  });

  it('long notes are cut to 80 characters and line breaks are removed', () => {
    render(<App />);
    go('Workout');
    setVal(screen.getByPlaceholderText('Weight (lbs)'), '100');
    setVal(screen.getByPlaceholderText('Reps'), '10');
    setVal(screen.getByLabelText('New set note'), `line one\nline two ${'x'.repeat(200)}`);
    fireEvent.click(screen.getByText('Add Set'));
    const note = saved().days[T].sets[0].note;
    expect(note.length).toBe(80);
    expect(note).not.toMatch(/\n/);
  });

  it('shows on a template exercise card too', () => {
    seed({ [T]: mkDay({ templateId: 'tpl-push-a', splitFocus: 'Push A', sets: [aSet('Bench Press', 'Chest', 135, 1, 'milestone')] }) });
    render(<App />);
    go('Workout');
    expect(screen.getAllByText(/milestone/).length).toBeGreaterThanOrEqual(2); // on the exercise card and in today's list
  });

  it('goes into the Notes column of the set rows you copy', () => {
    seed({ [T]: mkDay({ sets: [aSet('Bench Press', 'Chest', 135, 1, 'milestone')] }) });
    render(<App />);
    go('Export');
    fireEvent.click(screen.getByText(/Copy Lift_Details Rows/));
    expect(write.mock.calls[0][0].split('\n')[0].split('\t')[7]).toBe('milestone');
  });
});

describe('your exercises are available to log', () => {
  it('the free-log list includes the lifts from your sheet', () => {
    render(<App />);
    go('Workout');
    [['Deadlift', 'Back'], ['Barbell Squat', 'Legs'], ['Leg Press', 'Legs'], ['Hammer Curl', 'Arms / Grip'], ['Farmer Carry', 'Arms / Grip'], ['Assisted Dips', 'Chest']].forEach(([n, g]) => {
      fireEvent.click(screen.getByRole('button', { name: 'Exercise' }));
      fireEvent.change(screen.getByLabelText('Search exercises'), { target: { value: n } });
      expect(screen.getByRole("button", { name: `${n} (${g})` })).toBeTruthy();
      cleanup();
      render(<App />);
      go('Workout');
    });
  });
});

describe('lifetime stats on the Dashboard', () => {
  it('start as exactly your sheet\'s dashboard', () => {
    render(<App />);
    const card = screen.getByText('Lifetime stats').closest('div.bg-zinc-900');
    expect(card.textContent).toMatch(/28 sessions/);
    expect(card.textContent).toMatch(/11 of 28/);
    expect(card.textContent).toMatch(/39\.3%/);
    expect(card.textContent).toMatch(/464 lb/); // avg volume per set
    expect(card.textContent).toMatch(/Log a weigh-in/);
  });
  it('count what you log on top, and show change since your start weight', () => {
    seed({ [D3]: mkDay({ weight: '161', dayType: 'Two-a-Day', sets: [aSet('Bench Press', 'Chest', 100, 10)] }), [T]: mkDay({ weight: '161' }) });
    render(<App />);
    const card = screen.getByText('Lifetime stats').closest('div.bg-zinc-900');
    expect(card.textContent).toMatch(/29 sessions/);
    expect(card.textContent).toMatch(/12 of 29/);
    expect(card.textContent).toMatch(/-7\.0 lb/);
    expect(card.textContent).toMatch(/Started at 168\.0 lb; trend weight now 161\.0 lb/);
  });
  it('the starting point is editable in settings', () => {
    render(<App />);
    fireEvent.click(screen.getByText('Edit'));
    setVal(screen.getByText('Sessions before the app').querySelector('input'), '30');
    setVal(screen.getByText('Two-a-days before the app').querySelector('input'), '12');
    setVal(screen.getByText('Starting weight (lb)').querySelector('input'), '170');
    setVal(screen.getByLabelText('Start date'), '2026-11-01');
    expect(saved().settings).toMatchObject({ baseSessions: 30, baseTwoADay: 12, startWeight: 170, startDate: '2026-11-01' });
    expect(screen.getByText('Lifetime stats').closest('div.bg-zinc-900').textContent).toMatch(/30 sessions/);
  });
});

describe('a failed copy never marks days as pasted', () => {
  it('when the clipboard refuses, the date does not move and you are told', async () => {
    seed(history());
    write.mockImplementation(() => Promise.reject(new Error('denied')));
    render(<App />);
    go('Export');
    fireEvent.click(screen.getByText('Copy Daily_Log rows (4 days)'));
    await waitFor(() => expect(screen.getByText(/nothing was marked as copied/)).toBeTruthy());
    expect(saved().settings.sheetDailyThrough).toBe('');
    expect(screen.getByText('Copy Daily_Log rows (4 days)')).toBeTruthy(); // still there to try again
  });
  it('when there is no clipboard at all, same thing', async () => {
    seed(history());
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    render(<App />);
    go('Export');
    fireEvent.click(screen.getByText(/set rows/i, { selector: 'button' }));
    await waitFor(() => expect(screen.getByText(/nothing was marked as copied/)).toBeTruthy());
    expect(saved().settings.sheetSetsThrough).toBe('');
  });
  it('a later success clears the warning', async () => {
    seed(history());
    write.mockImplementationOnce(() => Promise.reject(new Error('denied')));
    render(<App />);
    go('Export');
    fireEvent.click(screen.getByText('Copy Daily_Log rows (4 days)'));
    await waitFor(() => screen.getByText(/nothing was marked as copied/));
    fireEvent.click(screen.getByText('Copy Daily_Log rows (4 days)'));
    await waitFor(() => expect(saved().settings.sheetDailyThrough).toBe(T));
    expect(screen.queryByText(/nothing was marked as copied/)).toBeNull();
  });
});

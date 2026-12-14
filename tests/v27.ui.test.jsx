import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

vi.mock('@capacitor/camera', () => ({
  Camera: { getPhoto: vi.fn(async () => ({ base64String: 'AAAA', format: 'jpeg' })) },
  CameraResultType: { Base64: 'base64' },
  CameraSource: { Prompt: 'PROMPT', Camera: 'CAMERA', Photos: 'PHOTOS' }
}));
vi.mock('../src/photos', () => ({ savePhoto: vi.fn(async () => {}), loadPhoto: vi.fn(async () => ''), removePhoto: vi.fn(async () => {}) }));
vi.mock('../src/exporter', () => ({ saveAndShare: vi.fn(async () => {}) }));

import App from '../src/App.jsx';
import { todayStr, normalizeStore, emptyDay } from '../src/storage';
import { inferDate } from '../src/logic/noteParser';

const T = todayStr();
const d = (m, day) => inferDate(m, day, T);
const mkDay = (o = {}) => ({ ...emptyDay(), ...o });
const seed = (days = {}, settings = {}) => localStorage.setItem('recompos_v3', JSON.stringify(normalizeStore({ days, settings })));
const saved = () => JSON.parse(localStorage.getItem('recompos_v3'));
const go = (name) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}$`) }));
const setVal = (el, v) => fireEvent.change(el, { target: { value: v } });

const openImport = () => {
  render(<App />);
  go('Workout');
  fireEvent.click(screen.getByText('Import workouts from a note'));
};
const typeNote = (t) => setVal(screen.getByLabelText('Workout note text'), t);
const read = () => fireEvent.click(screen.getByText('Read the workout'));
const pasteAndRead = (t) => {
  typeNote(t);
  read();
};
const fileInput = () => screen.getByLabelText('Choose screenshots, PDF or text files');
const png = (name = 'shot.png') => new File(['pixels'], name, { type: 'image/png' });
const pdf = (name = 'note.pdf') => new File(['%PDF'], name, { type: 'application/pdf' });
const txt = (content, name = 'note.txt') => {
  const f = new File([content], name, { type: 'text/plain' });
  f.text = async () => content;
  return f;
};
const geminiSays = (...texts) => {
  const q = [...texts];
  return vi.fn(async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: q.shift() ?? '' }] } }] }) }));
};
const sentToGemini = (fetchMock, i = 0) => JSON.parse(fetchMock.mock.calls[i][1].body).contents[0].parts;

const NOTE = '12/1\nBench Press\n45lb x 10\n135lb x 8\n';

beforeEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});
afterEach(() => vi.useRealTimers());

describe('the Import card', () => {
  it('is on the Workout tab and opens a window that explains what is sent where', () => {
    openImport();
    expect(screen.getByText('Import from a note', { selector: 'h3.text-sm' })).toBeTruthy();
    expect(screen.getByText(/typed or pasted text never leaves your phone/)).toBeTruthy();
    expect(screen.getByText('Read the workout').closest('button').disabled).toBe(true);
  });
  it('can be closed', () => {
    openImport();
    fireEvent.click(screen.getByLabelText('Close'));
    expect(screen.queryByLabelText('Workout note text')).toBeNull();
  });
});

describe('paste, review, save', () => {
  it('reads a pasted note into days, exercises and sets you can see before anything is saved', () => {
    openImport();
    pasteAndRead(NOTE);
    expect(screen.getByText('Check your workout')).toBeTruthy();
    expect(screen.getByLabelText('Date for day 1').value).toBe(d(12, 1));
    expect(screen.getByLabelText('Exercise for Bench Press').value).toBe('Bench Press');
    expect(screen.getByLabelText('Bench Press set 1 weight').value).toBe('45');
    expect(screen.getByLabelText('Bench Press set 2 reps').value).toBe('8');
    expect(screen.getByText('Save 2 sets (1,530 lb)')).toBeTruthy();
    expect(saved().days[d(12, 1)]).toBeUndefined(); // nothing saved yet
  });

  it('Save stores the sets and shows what happened', () => {
    openImport();
    pasteAndRead(NOTE);
    fireEvent.click(screen.getByText('Save 2 sets (1,530 lb)'));
    expect(screen.getByText('Workouts saved')).toBeTruthy();
    expect(screen.getByText('Workouts saved').closest('div.bg-zinc-900').textContent).toMatch(/Saved 2 sets across 1 day \(1,530 lb\)/);
    const sets = saved().days[d(12, 1)].sets;
    expect(sets.map((s) => [s.exercise, s.weight, s.reps, s.volume])).toEqual([['Bench Press', 45, 10, 450], ['Bench Press', 135, 8, 1080]]);
    fireEvent.click(screen.getByText('Done'));
    expect(screen.queryByText('Workouts saved')).toBeNull();
  });

  it('the saved sets appear in the Workout tab for that day', () => {
    openImport();
    pasteAndRead('Bench Press\n45lb x 10');
    fireEvent.click(screen.getByText(/^Save 1 sets/));
    fireEvent.click(screen.getByText('Done'));
    expect(screen.getByText(/Today's sets \(1\)/)).toBeTruthy();
  });

  it('a note with no date is put on today and says so', () => {
    openImport();
    pasteAndRead('Bench Press\n45lb x 10');
    expect(screen.getByLabelText('Date for day 1').value).toBe(T);
    expect(screen.getByText(/No date was found in the note/)).toBeTruthy();
  });

  it('says plainly when it cannot find a set, and stays put', () => {
    openImport();
    pasteAndRead('hello there\nnothing here');
    expect(screen.getByText(/I could not find any sets/)).toBeTruthy();
    expect(screen.getByLabelText('Workout note text').value).toContain('hello there');
  });

  it('Back returns to your text', () => {
    openImport();
    pasteAndRead(NOTE);
    fireEvent.click(screen.getByText('Back'));
    expect(screen.getByLabelText('Workout note text').value).toBe(NOTE);
  });

  it('a two-a-day is labelled and saved as one', () => {
    openImport();
    pasteAndRead('12/1\nBench Press\n45lb x 10\nPart 2\nLeg Curl\n50lb x 10');
    expect(screen.getByText('two-a-day')).toBeTruthy();
    fireEvent.click(screen.getByText(/^Save 2 sets/));
    expect(saved().days[d(12, 1)]).toMatchObject({ dayType: 'Two-a-Day', splitFocus: 'Push + Legs' });
  });
});

describe('fixing things in the review', () => {
  it('weights, reps and notes can be edited, and a set can be removed', () => {
    openImport();
    pasteAndRead(NOTE);
    setVal(screen.getByLabelText('Bench Press set 1 weight'), '50');
    setVal(screen.getByLabelText('Bench Press set 2 note'), 'felt heavy');
    fireEvent.click(screen.getByLabelText('Remove Bench Press set 1'));
    expect(screen.getByText(/^Save 1 sets/)).toBeTruthy();
    fireEvent.click(screen.getByText(/^Save 1 sets/));
    const sets = saved().days[d(12, 1)].sets;
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatchObject({ weight: 135, reps: 8, note: 'felt heavy' });
  });

  it('the date can be changed', () => {
    openImport();
    pasteAndRead(NOTE);
    setVal(screen.getByLabelText('Date for day 1'), '2026-12-05');
    fireEvent.click(screen.getByText(/^Save 2 sets/));
    expect(Object.keys(saved().days)).toEqual(['2026-12-05']);
  });

  it('a day can be switched off', () => {
    openImport();
    pasteAndRead('12/1\nBench Press\n45lb x 10\n12/2\nBench Press\n45lb x 10');
    fireEvent.click(screen.getByLabelText('Import day 1'));
    fireEvent.click(screen.getByText(/^Save 1 sets/));
    expect(saved().days[d(12, 1)]).toBeUndefined();
    expect(saved().days[d(12, 2)].sets).toHaveLength(1);
  });

  it('an exercise can be re-pointed at another one of yours', () => {
    openImport();
    pasteAndRead('12/1\nLat Pulldown wide grip\n50lb x 12');
    expect(screen.getByText('check this match')).toBeTruthy();
    setVal(screen.getByLabelText('Exercise for Lat Pulldown wide grip'), 'Seated Cable Row');
    expect(screen.queryByText('check this match')).toBeNull();
    fireEvent.click(screen.getByText(/^Save 1 sets/));
    expect(saved().days[d(12, 1)].sets[0]).toMatchObject({ exercise: 'Seated Cable Row', group: 'Back' });
  });

  it('a set with 0 reps or a missing weight blocks Save and says which', () => {
    openImport();
    pasteAndRead(NOTE);
    setVal(screen.getByLabelText('Bench Press set 2 reps'), '0');
    expect(screen.getByText(/set 2 needs a weight and at least 1 rep/)).toBeTruthy();
    expect(screen.getByText(/^Save 2 sets/).closest('button').disabled).toBe(true);
    setVal(screen.getByLabelText('Bench Press set 2 reps'), '8');
    expect(screen.getByText(/^Save 2 sets/).closest('button').disabled).toBe(false);
  });

  it('a day that already has sets is left alone by default, and can be added to', () => {
    seed({ [d(12, 1)]: mkDay({ sets: [{ id: 'o', exercise: 'Squat', group: 'Legs', weight: 95, reps: 5, volume: 475 }] }) });
    openImport();
    pasteAndRead(NOTE);
    expect(screen.getByText(/already has 1 sets in the app/)).toBeTruthy();
    expect(screen.getByText('Save 0 sets').closest('button').disabled).toBe(true);
    setVal(screen.getByLabelText(`What to do with ${d(12, 1)}`), 'add');
    fireEvent.click(screen.getByText(/^Save 2 sets/));
    expect(saved().days[d(12, 1)].sets).toHaveLength(3);
  });

  it('importing the same note twice does not duplicate it', () => {
    openImport();
    pasteAndRead(NOTE);
    fireEvent.click(screen.getByText(/^Save 2 sets/));
    fireEvent.click(screen.getByText('Done'));
    fireEvent.click(screen.getByText('Import workouts from a note'));
    pasteAndRead(NOTE);
    expect(screen.getByText('Save 0 sets').closest('button').disabled).toBe(true);
    expect(saved().days[d(12, 1)].sets).toHaveLength(2);
  });
});

describe('exercises it does not know', () => {
  it('a new exercise needs a muscle group before Save, and is added to your list', () => {
    openImport();
    pasteAndRead('12/1\nMystery Move\n20lb x 10');
    expect(screen.getByText('not in your list')).toBeTruthy();
    expect(screen.getByText(/Pick a muscle group/)).toBeTruthy();
    expect(screen.getByText(/^Save 1 sets/).closest('button').disabled).toBe(true);
    setVal(screen.getByLabelText('Muscle group for Mystery Move'), 'Back');
    expect(screen.getByText(/^Save 1 sets/).closest('button').disabled).toBe(false);
    fireEvent.click(screen.getByText(/^Save 1 sets/));
    expect(screen.getByText(/Added 1 new exercise: Mystery Move/)).toBeTruthy();
    expect(saved().settings.customExercises).toContainEqual({ name: 'Mystery Move', group: 'Back' });
    expect(saved().days[d(12, 1)].sets[0]).toMatchObject({ exercise: 'Mystery Move', group: 'Back' });
  });

  it('the group is guessed when it can be (a curl is arms)', () => {
    openImport();
    pasteAndRead('12/1\nWrist Curls\n30lb x 10');
    expect(screen.getByLabelText('Muscle group for Wrist Curls').value).toBe('Arms / Grip');
    expect(screen.getByText(/^Save 1 sets/).closest('button').disabled).toBe(false);
  });

  it('the new name can be edited', () => {
    openImport();
    pasteAndRead('12/1\nWrist Curls\n30lb x 10');
    setVal(screen.getByLabelText('New exercise name for Wrist Curls'), 'EZ Wrist Curl');
    fireEvent.click(screen.getByText(/^Save 1 sets/));
    expect(saved().settings.customExercises.map((e) => e.name)).toContain('EZ Wrist Curl');
  });

  it('next time that exercise is recognised by itself', () => {
    openImport();
    pasteAndRead('12/1\nMystery Move\n20lb x 10');
    setVal(screen.getByLabelText('Muscle group for Mystery Move'), 'Back');
    fireEvent.click(screen.getByText(/^Save 1 sets/));
    fireEvent.click(screen.getByText('Done'));
    fireEvent.click(screen.getByText('Import workouts from a note'));
    pasteAndRead('12/2\nMystery Move\n25lb x 10');
    expect(screen.queryByText('not in your list')).toBeNull();
    expect(screen.getByLabelText('Exercise for Mystery Move').value).toBe('Mystery Move');
  });

  it('a spelling you matched is remembered and said so', () => {
    openImport();
    pasteAndRead('12/1\nPec Fly\n55lb x 12');
    fireEvent.click(screen.getByText(/^Save 1 sets/));
    expect(screen.getByText(/Remembered 1 spelling/)).toBeTruthy();
    fireEvent.click(screen.getByText('Done'));
    fireEvent.click(screen.getByText('Import workouts from a note'));
    pasteAndRead('12/2\nPec Fly\n55lb x 12');
    expect(screen.getByLabelText('Exercise for Pec Fly').value).toBe('Pec Fly Machine');
    expect(screen.queryByText('check this match')).toBeNull();
  });
});

describe('what is not a set', () => {
  it('failed attempts become a note on the last set, unless you untick it', () => {
    openImport();
    pasteAndRead('12/1\nBench Press\n115lb x 3\n135 - failed\n135 - failed');
    expect(screen.getByText(/2 failed attempts \(135, 135\)/)).toBeTruthy();
    fireEvent.click(screen.getByText(/^Save 1 sets/));
    expect(saved().days[d(12, 1)].sets[0].note).toBe('failed 135 x2');
  });
  it('unticking leaves no note', () => {
    openImport();
    pasteAndRead('12/1\nBench Press\n115lb x 3\n135 - failed');
    fireEvent.click(screen.getByLabelText('Add failed attempts as a note for Bench Press'));
    fireEvent.click(screen.getByText(/^Save 1 sets/));
    expect('note' in saved().days[d(12, 1)].sets[0]).toBe(false);
  });
  it('timed holds and cardio are listed as not saved, and counted when you save', () => {
    openImport();
    pasteAndRead('12/1\nBench Press\n45lb x 10\nDead hangs\n20sec\n.50 miles run');
    expect(screen.getByText(/Timed holds not saved: 20sec/)).toBeTruthy();
    expect(screen.getByText(/Cardio not saved .*\.50 miles run/)).toBeTruthy();
    fireEvent.click(screen.getByText(/^Save 1 sets/));
    expect(screen.getByText(/1 timed holds, 1 cardio lines/)).toBeTruthy();
  });
  it('a bar weight that was assumed is called out', () => {
    openImport();
    pasteAndRead('12/1\nBench Press\nBar x 8\n135lb x 3');
    expect(screen.getByText(/usual bar weight/)).toBeTruthy();
    expect(screen.getByLabelText('Bench Press set 1 weight').value).toBe('45');
  });
  it('lines it cannot use are listed, not dropped', () => {
    openImport();
    pasteAndRead('12/1\n20lb x 10\nBench Press\n45lb x 10');
    expect(screen.getByText(/I could not use 1 line/)).toBeTruthy();
    expect(screen.getByText(/a set with no exercise name above it/)).toBeTruthy();
  });
});

describe('your starting totals', () => {
  it('days your totals already cover offer to lower them, and lifetime numbers stay the same', () => {
    openImport();
    pasteAndRead('10/26\nBench Press\n100lb x 10\n100lb x 10');
    const box = screen.getByLabelText('Lower my starting totals');
    expect(box.checked).toBe(true);
    fireEvent.click(screen.getByText(/^Save 2 sets/));
    expect(saved().settings).toMatchObject({ baseVol: 280397.5 - 2000, baseSets: 602, baseSessions: 27 });
    go('Dashboard');
    expect(screen.getByText('Lifetime stats').closest('div.bg-zinc-900').textContent).toMatch(/28 sessions/); // unchanged
    expect(screen.getByText('Lifetime & session volume').closest('div.bg-zinc-900').textContent).toMatch(/280,397\.5 lbs/);
  });
  it('can be left alone', () => {
    openImport();
    pasteAndRead('10/26\nBench Press\n100lb x 10');
    fireEvent.click(screen.getByLabelText('Lower my starting totals'));
    fireEvent.click(screen.getByText(/^Save 1 sets/));
    expect(saved().settings).toMatchObject({ baseVol: 280397.5, baseSets: 604, baseSessions: 28 });
  });
  it('a new day (after your totals end) shows no such option', () => {
    openImport();
    pasteAndRead('Bench Press\n100lb x 10');
    expect(screen.queryByLabelText('Lower my starting totals')).toBeNull();
  });
});

describe('screenshots, PDFs and text files', () => {
  it('a screenshot is sent to Gemini to be read, and the words land in the box for you to check', async () => {
    localStorage.setItem('gemini_api_key', 'k');
    const fetchMock = geminiSays('Bench Press\n45lb x 10\n135lb x 8');
    vi.stubGlobal('fetch', fetchMock);
    openImport();
    fireEvent.change(fileInput(), { target: { files: [png()] } });
    await waitFor(() => expect(screen.getByLabelText('Workout note text').value).toBe('Bench Press\n45lb x 10\n135lb x 8'));
    const parts = sentToGemini(fetchMock);
    expect(parts[0].text).toMatch(/Transcribe ALL the text/);
    expect(parts[0].text).toMatch(/Do not correct/);
    expect(parts[1].inline_data.mime_type).toBe('image/png');
    expect(parts[1].inline_data.data).toBe(btoa('pixels'));
    expect(fetchMock.mock.calls[0][1].headers['x-goog-api-key']).toBe('k');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).generationConfig).toBeUndefined(); // plain text back, not JSON
  });

  it('then reads and saves it end to end', async () => {
    localStorage.setItem('gemini_api_key', 'k');
    vi.stubGlobal('fetch', geminiSays('12/1\nBench Press\n45lb x 10\n135lb x 8'));
    openImport();
    fireEvent.change(fileInput(), { target: { files: [png()] } });
    await waitFor(() => expect(screen.getByLabelText('Workout note text').value).toMatch(/Bench Press/));
    read();
    fireEvent.click(screen.getByText(/^Save 2 sets/));
    expect(saved().days[d(12, 1)].sets).toHaveLength(2);
  });

  it('the transcribed text can be corrected before it is read (a screenshot can be misread)', async () => {
    localStorage.setItem('gemini_api_key', 'k');
    vi.stubGlobal('fetch', geminiSays('12/1\nBench Press\n201b x 10')); // "20lb" misread as "201b"
    openImport();
    fireEvent.change(fileInput(), { target: { files: [png()] } });
    await waitFor(() => expect(screen.getByLabelText('Workout note text').value).toMatch(/201b/));
    read();
    expect(screen.getByText(/I could not find any sets/)).toBeTruthy();
    typeNote('12/1\nBench Press\n20lb x 10');
    read();
    expect(screen.getByLabelText('Bench Press set 1 weight').value).toBe('20');
  });

  it('several screenshots are joined in order, and the overlap between them is not counted twice', async () => {
    localStorage.setItem('gemini_api_key', 'k');
    const fetchMock = geminiSays('12/1\nBench Press\n45lb x 10\n135lb x 8', 'Bench Press\n45lb x 10\n135lb x 8\n155lb x 4');
    vi.stubGlobal('fetch', fetchMock);
    openImport();
    fireEvent.change(fileInput(), { target: { files: [png('a.png'), png('b.png')] } });
    await waitFor(() => expect(screen.getByLabelText('Workout note text').value).toMatch(/155lb/));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText('Workout note text').value.split('\n')).toEqual(['12/1', 'Bench Press', '45lb x 10', '135lb x 8', '155lb x 4']);
    read();
    expect(screen.getByText(/^Save 3 sets/)).toBeTruthy();
  });

  it('a PDF is sent as a PDF', async () => {
    localStorage.setItem('gemini_api_key', 'k');
    const fetchMock = geminiSays('Bench Press\n45lb x 10');
    vi.stubGlobal('fetch', fetchMock);
    openImport();
    fireEvent.change(fileInput(), { target: { files: [pdf()] } });
    await waitFor(() => expect(screen.getByLabelText('Workout note text').value).toMatch(/Bench/));
    expect(sentToGemini(fetchMock)[1].inline_data.mime_type).toBe('application/pdf');
  });

  it('a text file needs no Gemini and no key at all', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    openImport();
    fireEvent.change(fileInput(), { target: { files: [txt('12/1\nBench Press\n45lb x 10')] } });
    await waitFor(() => expect(screen.getByLabelText('Workout note text').value).toMatch(/Bench Press/));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('text and screenshots can be mixed, in the order chosen', async () => {
    localStorage.setItem('gemini_api_key', 'k');
    vi.stubGlobal('fetch', geminiSays('Squat\n95lb x 5'));
    openImport();
    fireEvent.change(fileInput(), { target: { files: [txt('Bench Press\n45lb x 10'), png()] } });
    await waitFor(() => expect(screen.getByLabelText('Workout note text').value).toMatch(/Squat/));
    expect(screen.getByLabelText('Workout note text').value.split('\n')).toEqual(['Bench Press', '45lb x 10', 'Squat', '95lb x 5']);
  });

  it('without a Gemini key a screenshot says why it cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn());
    openImport();
    fireEvent.change(fileInput(), { target: { files: [png()] } });
    await waitFor(() => expect(screen.getByText(/It is needed to read screenshots and PDFs/)).toBeTruthy());
    expect(fetch).not.toHaveBeenCalled();
  });

  it('a file that is not a screenshot, PDF or text file is refused', async () => {
    localStorage.setItem('gemini_api_key', 'k');
    vi.stubGlobal('fetch', vi.fn());
    openImport();
    fireEvent.change(fileInput(), { target: { files: [new File(['x'], 'notes.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })] } });
    await waitFor(() => expect(screen.getByText(/notes\.docx is not a screenshot, PDF or text file/)).toBeTruthy());
    expect(fetch).not.toHaveBeenCalled();
  });

  it('a file that is too big is refused', async () => {
    localStorage.setItem('gemini_api_key', 'k');
    vi.stubGlobal('fetch', vi.fn());
    openImport();
    const big = png('huge.png');
    Object.defineProperty(big, 'size', { value: 9 * 1024 * 1024 });
    fireEvent.change(fileInput(), { target: { files: [big] } });
    await waitFor(() => expect(screen.getByText(/huge\.png is too large/)).toBeTruthy());
    expect(fetch).not.toHaveBeenCalled();
  });

  it('if Gemini fails on the second screenshot, the first one is kept and you are told', async () => {
    localStorage.setItem('gemini_api_key', 'k');
    let call = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        call += 1;
        if (call === 1) return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'Bench Press\n45lb x 10' }] } }] }) };
        return { ok: false, status: 429, json: async () => ({ error: { message: 'quota' } }) };
      })
    );
    openImport();
    fireEvent.change(fileInput(), { target: { files: [png('a.png'), png('b.png')] } });
    await waitFor(() => expect(screen.getByText(/rate limit or quota/)).toBeTruthy());
    expect(screen.getByLabelText('Workout note text').value).toBe('Bench Press\n45lb x 10');
  });

  it('screenshots add to what you already typed instead of replacing it', async () => {
    localStorage.setItem('gemini_api_key', 'k');
    vi.stubGlobal('fetch', geminiSays('Squat\n95lb x 5'));
    openImport();
    typeNote('12/1\nBench Press\n45lb x 10');
    fireEvent.change(fileInput(), { target: { files: [png()] } });
    await waitFor(() => expect(screen.getByLabelText('Workout note text').value).toMatch(/Squat/));
    expect(screen.getByLabelText('Workout note text').value).toMatch(/Bench Press/);
  });

  it('Gemini wrapping its answer in a code fence does not leak into your note', async () => {
    localStorage.setItem('gemini_api_key', 'k');
    vi.stubGlobal('fetch', geminiSays('```text\nBench Press\n45lb x 10\n```'));
    openImport();
    fireEvent.change(fileInput(), { target: { files: [png()] } });
    await waitFor(() => expect(screen.getByLabelText('Workout note text').value).toBe('Bench Press\n45lb x 10'));
  });
});

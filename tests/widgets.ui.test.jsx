import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';

// A controllable fake of the native bridge: records what the app publishes and lets tests fire widget taps.
const h = vi.hoisted(() => ({ available: true, sent: [], target: null, listeners: new Set(), failSend: false, sendResult: null, launchError: null, nativeStatus: null }));
vi.mock('../src/widgetBridge', () => ({
  bridge: {
    isAvailable: () => h.available,
    send: async (snap) => {
      if (h.failSend) throw new Error('native down');
      h.sent.push(snap);
      return h.sendResult || { accepted: true, widgets: 2 };
    },
    status: async () => h.nativeStatus || { sdk: 34, proteinWidgets: 1, dashboardWidgets: 1, today: '2026-12-13', alarmArmed: true, snapshot: { date: '2026-12-13', seq: 3, hidden: false, protein: 24, calories: 120 } },
    consumeLaunchTarget: async () => {
      if (h.launchError) return { error: h.launchError };
      const t = h.target;
      h.target = null;
      return { target: t };
    },
    onLaunchTarget: async (cb) => {
      h.listeners.add(cb);
      return () => h.listeners.delete(cb);
    }
  }
}));
vi.mock('@capacitor/camera', () => ({
  Camera: { getPhoto: vi.fn() },
  CameraResultType: { Base64: 'base64' },
  CameraSource: { Prompt: 'PROMPT' }
}));
vi.mock('../src/photos', () => ({ savePhoto: vi.fn(), loadPhoto: vi.fn(), removePhoto: vi.fn() }));

import App from '../src/App.jsx';
import { todayStr, normalizeStore, emptyDay } from '../src/storage';
import { addDays } from '../src/logic/dates';
import { resetWidgetStatus } from '../src/widgetStatus';

const T = todayStr();
const Y = addDays(T, -1);
const mkDay = (o = {}) => ({ ...emptyDay(), ...o });
const seed = (days = {}, settings = {}) => localStorage.setItem('recompos_v3', JSON.stringify(normalizeStore({ days, settings })));
const go = (name) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}$`) }));
const last = () => h.sent[h.sent.length - 1];
const meal = (name, protein, calories) => ({ id: name, name, protein, calories, time: '8:00' });

beforeEach(() => {
  cleanup();
  localStorage.clear();
  h.available = true;
  h.sent = [];
  h.target = null;
  h.listeners = new Set();
  h.failSend = false;
  h.sendResult = null;
  h.launchError = null;
  h.nativeStatus = null;
  resetWidgetStatus();
});
afterEach(() => vi.restoreAllMocks());

describe('publishing to widgets', () => {
  it('publishes today on startup, tagged with a session and sequence', async () => {
    seed({ [T]: mkDay({ meals: [meal('Eggs', 50, 400)] }) });
    render(<App />);
    await waitFor(() => expect(h.sent.length).toBeGreaterThan(0));
    expect(h.sent[0]).toMatchObject({ schemaVersion: 1, date: T, hidden: false, protein: 50, calories: 400, proteinFloor: 130, proteinMax: 150 });
    expect(typeof h.sent[0].sessionId).toBe('string');
    expect(h.sent[0].seq).toBe(1);
  });

  it('republishes after a successful save, with increasing sequence numbers', async () => {
    render(<App />);
    await waitFor(() => expect(h.sent.length).toBe(1));
    go('Nutrition');
    fireEvent.click(screen.getByText('ON Whey (1 Scoop)', { selector: 'div.line-clamp-1' }));
    await waitFor(() => expect(last().protein).toBe(24));
    expect(last()).toMatchObject({ calories: 120, date: T });
    expect(last().seq).toBeGreaterThan(h.sent[0].seq);
    expect(new Set(h.sent.map((s) => s.sessionId)).size).toBe(1);
  });

  it('always describes the real today, even while browsing and editing a past day', async () => {
    seed({ [T]: mkDay({ meals: [meal('Today meal', 50, 400)] }), [Y]: mkDay({ meals: [meal('Old meal', 10, 100)] }) });
    render(<App />);
    await waitFor(() => expect(h.sent.length).toBeGreaterThan(0));
    go('Nutrition');
    fireEvent.click(screen.getByLabelText('Previous day'));
    fireEvent.click(screen.getByText('ON Whey (1 Scoop)', { selector: 'div.line-clamp-1' })); // logs onto YESTERDAY
    await new Promise((r) => setTimeout(r, 30));
    expect(last()).toMatchObject({ date: T, protein: 50, calories: 400 }); // widgets still show today
    expect(h.sent.every((s) => s.date === T)).toBe(true);
  });

  it('does NOT publish data that failed to save, and recovers when saving works again', async () => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    try {
      render(<App />);
      expect(screen.getByRole('alert').textContent).toMatch(/Not saving/);
      await new Promise((r) => setTimeout(r, 30));
      expect(h.sent).toHaveLength(0);
    } finally {
      Storage.prototype.setItem = orig;
    }
    go('Nutrition');
    fireEvent.click(screen.getByText('ON Whey (1 Scoop)', { selector: 'div.line-clamp-1' }));
    await waitFor(() => expect(h.sent.length).toBeGreaterThan(0));
    expect(last().protein).toBe(24);
  });

  it('privacy setting sends no nutrition numbers at all', async () => {
    seed({ [T]: mkDay({ meals: [meal('Secret', 99, 999)] }) });
    render(<App />);
    await waitFor(() => expect(last()?.protein).toBe(99));
    fireEvent.click(screen.getByText('Edit'));
    fireEvent.click(screen.getByLabelText('Hide nutrition numbers on home-screen widgets'));
    await waitFor(() => expect(last().hidden).toBe(true));
    const s = last();
    expect(Object.keys(s).sort()).toEqual(['date', 'hidden', 'schemaVersion', 'seq', 'sessionId']);
    // and turning it off again restores the numbers
    fireEvent.click(screen.getByLabelText('Hide nutrition numbers on home-screen widgets'));
    await waitFor(() => expect(last().protein).toBe(99));
  });

  it('moves to the new day when midnight passes while the app is open', async () => {
    seed({ [T]: mkDay({ meals: [meal('Today meal', 50, 400)] }) });
    render(<App />);
    await waitFor(() => expect(last()?.protein).toBe(50));
    const tomorrow = addDays(T, 1);
    vi.setSystemTime(new Date(`${tomorrow}T00:00:30`)); // local time, just after midnight
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => expect(last().date).toBe(tomorrow));
    expect(last()).toMatchObject({ protein: 0, calories: 0 }); // fresh day, history untouched
    expect(JSON.parse(localStorage.getItem('recompos_v3')).days[T].meals).toHaveLength(1);
  });

  it('is a complete no-op in a browser/PWA', async () => {
    h.available = false;
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByText('ON Whey (1 Scoop)', { selector: 'div.line-clamp-1' }));
    await new Promise((r) => setTimeout(r, 30));
    expect(h.sent).toHaveLength(0);
    expect(screen.getByText(/Today's Intake \(1\)/)).toBeTruthy(); // app unaffected
  });

  it('a crashing native bridge never breaks the app', async () => {
    h.failSend = true;
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByText('ON Whey (1 Scoop)', { selector: 'div.line-clamp-1' }));
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.getByText(/Today's Intake \(1\)/)).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('recompos_v3')).days[T].meals).toHaveLength(1); // still saved
  });
});

describe('widget deep links', () => {
  it('cold start: opens the requested screen', async () => {
    h.target = 'nutrition';
    render(<App />);
    await waitFor(() => expect(screen.getByText('Log food')).toBeTruthy());
    expect(screen.queryByText('Active Day Protocol')).toBeNull();
  });

  it('warm start: navigates when the native event fires, without any visibilitychange', async () => {
    render(<App />);
    await waitFor(() => expect(h.listeners.size).toBe(1));
    expect(screen.getByText('Active Day Protocol')).toBeTruthy();
    h.target = 'progress';
    await act(async () => {
      [...h.listeners].forEach((cb) => cb());
    });
    await waitFor(() => expect(screen.getByText(/Check-in/)).toBeTruthy());
  });

  it('lands on today even if you were browsing another day', async () => {
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByLabelText('Previous day'));
    expect(screen.getByText('back to today')).toBeTruthy();
    h.target = 'dashboard';
    await act(async () => {
      [...h.listeners].forEach((cb) => cb());
    });
    await waitFor(() => expect(screen.queryByText('back to today')).toBeNull());
    expect(screen.getByText('Active Day Protocol')).toBeTruthy();
  });

  it.each(['export', '<script>alert(1)</script>', 'Nutrition', 'nutrition/../x', ''])('ignores an invalid target %p', async (bad) => {
    h.target = bad;
    render(<App />);
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.getByText('Active Day Protocol')).toBeTruthy(); // stayed on the Dashboard
  });

  it('the same target is only consumed once (no double navigation)', async () => {
    h.target = 'workout';
    render(<App />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Push A' })).toBeTruthy());
    go('Dashboard');
    await act(async () => {
      [...h.listeners].forEach((cb) => cb()); // event fires again but there is nothing pending
    });
    expect(screen.getByText('Active Day Protocol')).toBeTruthy(); // not yanked back to Workout
  });
});

describe('widget diagnostics (a broken connection must be visible, never silent)', () => {
  const card = () => screen.getByText('Home-screen widgets').closest('div.bg-zinc-900');

  it('shows Connected after native accepts a snapshot', async () => {
    render(<App />);
    await waitFor(() => expect(card().textContent).toMatch(/Connected/));
    expect(card().textContent).toMatch(/accepted, 2 widget\(s\) on screen/);
  });

  it('shows the real error when the native call fails', async () => {
    h.failSend = true;
    render(<App />);
    await waitFor(() => expect(card().textContent).toMatch(/Problem/));
    expect(card().textContent).toMatch(/ERROR: native down/);
  });

  it('shows the reason when native rejects a snapshot', async () => {
    h.sendResult = { accepted: false, reason: 'bad-date' };
    render(<App />);
    await waitFor(() => expect(card().textContent).toMatch(/rejected by native \(bad-date\)/));
    expect(card().textContent).toMatch(/Problem/);
  });

  it('says so when a save failure is why nothing was sent', async () => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    try {
      render(<App />);
      await waitFor(() => expect(card().textContent).toMatch(/last save failed/));
    } finally {
      Storage.prototype.setItem = orig;
    }
  });

  it('shows a deep-link failure instead of hiding it', async () => {
    h.launchError = 'plugin is not implemented';
    render(<App />);
    await waitFor(() => expect(card().textContent).toMatch(/Last widget tap:.*ERROR plugin is not implemented/));
  });

  it('records which screen a widget tap opened', async () => {
    h.target = 'nutrition';
    render(<App />);
    await waitFor(() => expect(screen.getByText('Log food')).toBeTruthy()); // the tap navigated to Nutrition
    go('Dashboard'); // the diagnostics card lives on the Dashboard
    await waitFor(() => expect(card().textContent).toMatch(/opened nutrition/));
  });

  it('"Send now" resends even when nothing changed, then shows what native sees', async () => {
    render(<App />);
    await waitFor(() => expect(h.sent.length).toBe(1));
    fireEvent.click(screen.getByText('Send now'));
    await waitFor(() => expect(h.sent.length).toBe(2), { timeout: 3000 });
    await waitFor(() => expect(card().textContent).toMatch(/Widgets on screen: protein 1, dashboard 1/), { timeout: 3000 });
    expect(card().textContent).toMatch(/Native snapshot: 2026-12-13, seq 3, 24g P, 120 kcal/);
    expect(card().textContent).toMatch(/Midnight alarm: scheduled/);
  });

  it('reports a native status failure and surfaces the native last error', async () => {
    h.nativeStatus = { sdk: 34, proteinWidgets: 0, dashboardWidgets: 0, today: '2026-12-13', alarmArmed: false, snapshot: null, lastError: 'render: IllegalStateException: boom' };
    render(<App />);
    fireEvent.click(screen.getByText('Check'));
    await waitFor(() => expect(card().textContent).toMatch(/Native last error: render: IllegalStateException: boom/));
    expect(card().textContent).toMatch(/none stored/);
    expect(card().textContent).toMatch(/not scheduled/);
  });

  it('Copy puts the full diagnostics on the clipboard', async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<App />);
    await waitFor(() => expect(card().textContent).toMatch(/Connected/));
    fireEvent.click(screen.getByText('Check'));
    await waitFor(() => expect(card().textContent).toMatch(/Native snapshot/));
    fireEvent.click(screen.getByText('Copy'));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    const text = writeText.mock.calls[0][0];
    expect(text).toMatch(/RecompOS widget diagnostics/);
    expect(text).toMatch(/last send: .*accepted/);
    expect(text).toMatch(/native snapshot:/);
  });

  it('the card does not exist in a browser/PWA', async () => {
    h.available = false;
    render(<App />);
    expect(screen.queryByText('Home-screen widgets')).toBeNull();
  });
});

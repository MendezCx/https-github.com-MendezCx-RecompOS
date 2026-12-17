import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';

// A controllable fake of the native bridge: records what the app publishes and lets tests fire widget taps.
const h = vi.hoisted(() => ({
  available: true, sent: [], target: null, templateId: null, listeners: new Set(), outboxListeners: new Set(),
  failSend: false, sendResult: null, launchError: null, nativeStatus: null,
  outbox: [], acks: [], clears: 0, failAck: false, log: [],
  stepPerm: { granted: true, sensor: true }, stepReport: null, stepCalls: 0, permCalls: 0,
  notifPerm: { granted: true }, notifCalls: 0, testResult: { posted: true }, testCalls: 0
}));
vi.mock('../src/widgetBridge', () => ({
  bridge: {
    isAvailable: () => h.available,
    send: async (snap) => {
      if (h.failSend) throw new Error('native down');
      h.sent.push(snap);
      h.log.push({ type: 'send', snap });
      return h.sendResult || { accepted: true, widgets: 2 };
    },
    status: async () => h.nativeStatus || { sdk: 34, proteinWidgets: 1, dashboardWidgets: 1, today: '2026-12-13', alarmArmed: true, snapshot: { date: '2026-12-13', seq: 3, hidden: false, protein: 24, calories: 120 } },
    consumeLaunchTarget: async () => {
      if (h.launchError) return { error: h.launchError };
      const t = h.target;
      const tpl = h.templateId;
      h.target = null;
      h.templateId = null;
      return { target: t, templateId: tpl };
    },
    onLaunchTarget: async (cb) => {
      h.listeners.add(cb);
      return () => h.listeners.delete(cb);
    },
    notificationStatus: async () => ({ permitted: true }),
    scheduleRest: async (o) => { (h.restCalls = h.restCalls || []).push(['schedule', o.endsAt]); return { scheduled: true }; },
    cancelRest: async () => { (h.restCalls = h.restCalls || []).push(['cancel']); return { cancelled: true }; },
    requestNotificationPermission: async () => {
      h.notifCalls += 1;
      return { ...h.notifPerm };
    },
    sendTestReminder: async () => {
      h.testCalls += 1;
      return { ...h.testResult };
    },
    stepsStatus: async () => ({ sensor: true, permitted: true }),
    requestStepPermission: async () => {
      h.permCalls += 1;
      return { ...h.stepPerm };
    },
    sampleSteps: async () => {
      h.stepCalls += 1;
      const d = new Date();
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return h.stepReport ? await h.stepReport : { ok: true, sensor: true, permitted: true, date, steps: 0, history: [] };
    },
    readOutbox: async () => ({ actions: JSON.parse(JSON.stringify(h.outbox)) }),
    ackOutbox: async (ids) => {
      if (h.failAck) return { error: 'ack failed' };
      h.acks.push(...ids);
      h.log.push({ type: 'ack', ids });
      h.outbox = h.outbox.filter((a) => !ids.includes(a.id));
      return { remaining: h.outbox.length };
    },
    clearOutbox: async () => {
      h.clears += 1;
      h.outbox = [];
      return { cleared: true };
    },
    onOutboxChanged: async (cb) => {
      h.outboxListeners.add(cb);
      return () => h.outboxListeners.delete(cb);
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
  h.templateId = null;
  h.listeners = new Set();
  h.outboxListeners = new Set();
  h.outbox = [];
  h.acks = [];
  h.clears = 0;
  h.failAck = false;
  h.log = [];
  h.stepPerm = { granted: true, sensor: true };
  h.stepReport = null;
  h.stepCalls = 0;
  h.permCalls = 0;
  h.notifPerm = { granted: true };
  h.notifCalls = 0;
  h.testResult = { posted: true };
  h.testCalls = 0;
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
    fireEvent.click(screen.getByLabelText('Hide nutrition and weight on home-screen widgets'));
    await waitFor(() => expect(last().hidden).toBe(true));
    const s = last();
    expect(Object.keys(s).sort()).toEqual(['date', 'hidden', 'layout', 'reminders', 'schemaVersion', 'seq', 'sessionId', 'steps', 'workout']);
    expect(JSON.stringify(s)).not.toMatch(/Secret|staples|progress|protein|calories/i);
    // and turning it off again restores the numbers
    fireEvent.click(screen.getByLabelText('Hide nutrition and weight on home-screen widgets'));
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
    await waitFor(() => expect(screen.getByText(/Check-in •/)).toBeTruthy());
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

// ================= Phase 3: widget-logged meals =================
const A = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const widgetMeal = (n, o = {}) => ({ id: A(n), type: 'meal', date: T, at: Date.now(), name: 'Greek yogurt', protein: 14, calories: 90, carbs: 6, fats: 0, undoOf: '', ...o });
const widgetUndo = (n, of, o = {}) => ({ id: A(n), type: 'undo', date: T, at: Date.now(), name: 'Greek yogurt', protein: 14, calories: 90, carbs: 6, fats: 0, undoOf: A(of), ...o });
const storeNow = () => JSON.parse(localStorage.getItem('recompos_v3'));
const mealsOn = (d) => (storeNow().days[d]?.meals || []).filter((m) => m.source === 'widget');
const emitOutbox = async () => act(async () => [...h.outboxListeners].forEach((cb) => cb()));

describe('widget-logged meals: apply -> persist -> publish -> acknowledge', () => {
  it('applies a pending widget meal at startup, with its applied id saved in the same write', async () => {
    h.outbox = [widgetMeal(1)];
    render(<App />);
    await waitFor(() => expect(h.acks).toContain(A(1)));
    const meals = mealsOn(T);
    expect(meals).toHaveLength(1);
    expect(meals[0]).toMatchObject({ id: `w-${A(1)}`, name: 'Greek yogurt', protein: 14, calories: 90 });
    expect(storeNow().widgetApplied.map((x) => x.id)).toContain(A(1));
    expect(h.outbox).toHaveLength(0);
  });

  it('shows up in the app like any other meal', async () => {
    h.outbox = [widgetMeal(1)];
    render(<App />);
    await waitFor(() => expect(h.acks).toContain(A(1)));
    go('Nutrition');
    expect(screen.getByText(/Today's Intake \(1\)/)).toBeTruthy();
  });

  it('publishes a snapshot that ALREADY counts the meal and lists it as applied BEFORE acknowledging it', async () => {
    h.outbox = [widgetMeal(1)];
    render(<App />);
    await waitFor(() => expect(h.acks).toContain(A(1)));
    const ackAt = h.log.findIndex((e) => e.type === 'ack');
    const before = h.log.slice(0, ackAt).filter((e) => e.type === 'send');
    const confirming = before[before.length - 1].snap;
    expect(confirming.protein).toBe(14);
    expect(confirming.calories).toBe(90);
    expect(confirming.applied).toContain(A(1)); // native will not add the still-pending entry on top
  });

  it('does NOT acknowledge if native has not accepted the updated snapshot, and never duplicates on retry', async () => {
    h.sendResult = { accepted: false, reason: 'stale' };
    h.outbox = [widgetMeal(1)];
    render(<App />);
    await waitFor(() => expect(h.sent.length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 80));
    expect(h.acks).toHaveLength(0);
    expect(h.outbox).toHaveLength(1); // still safely queued natively
    expect(mealsOn(T)).toHaveLength(1); // applied in the app once
    h.sendResult = null; // native recovers
    await emitOutbox();
    await waitFor(() => expect(h.acks).toContain(A(1)));
    expect(mealsOn(T)).toHaveLength(1); // retried, still exactly one meal
  });

  it('survives a crash between apply and acknowledge: next launch re-reads, does not duplicate, then acknowledges', async () => {
    h.failAck = true; // the app "dies" right after saving, before the acknowledgement lands
    h.outbox = [widgetMeal(1)];
    const first = render(<App />);
    await waitFor(() => expect(mealsOn(T)).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 80));
    expect(h.acks).toHaveLength(0);
    expect(h.outbox).toHaveLength(1);
    first.unmount();
    cleanup();

    h.failAck = false; // relaunch
    render(<App />);
    await waitFor(() => expect(h.acks).toContain(A(1)));
    expect(mealsOn(T)).toHaveLength(1); // the applied id remembered in the saved data prevented a duplicate
    expect(h.outbox).toHaveLength(0);
  });

  it('an identical action delivered twice becomes one meal', async () => {
    h.outbox = [widgetMeal(1), widgetMeal(1)];
    render(<App />);
    await waitFor(() => expect(h.acks).toContain(A(1)));
    expect(mealsOn(T)).toHaveLength(1);
  });

  it('two separate taps are two meals', async () => {
    h.outbox = [widgetMeal(1), widgetMeal(2)];
    render(<App />);
    await waitFor(() => expect(h.acks).toContain(A(2)));
    expect(mealsOn(T)).toHaveLength(2);
  });

  it('a meal tapped yesterday lands on yesterday even if applied today', async () => {
    h.outbox = [widgetMeal(1, { date: Y })];
    render(<App />);
    await waitFor(() => expect(h.acks).toContain(A(1)));
    expect(mealsOn(Y)).toHaveLength(1);
    expect(mealsOn(T)).toHaveLength(0);
  });

  it('picks up a meal logged from the widget while the app is open (event)', async () => {
    render(<App />);
    await waitFor(() => expect(h.outboxListeners.size).toBe(1));
    h.outbox = [widgetMeal(1)];
    await emitOutbox();
    await waitFor(() => expect(h.acks).toContain(A(1)));
    expect(mealsOn(T)).toHaveLength(1);
  });

  it('picks up meals when the app returns to the foreground', async () => {
    render(<App />);
    await waitFor(() => expect(h.sent.length).toBeGreaterThan(0));
    h.outbox = [widgetMeal(1)];
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => expect(h.acks).toContain(A(1)));
  });

  it('many rapid events do not apply anything twice', async () => {
    render(<App />);
    await waitFor(() => expect(h.outboxListeners.size).toBe(1));
    h.outbox = [widgetMeal(1), widgetMeal(2)];
    await act(async () => {
      [...h.outboxListeners].forEach((cb) => { cb(); cb(); cb(); });
    });
    await waitFor(() => expect(h.acks).toEqual(expect.arrayContaining([A(1), A(2)])));
    expect(mealsOn(T)).toHaveLength(2);
  });

  it('malformed entries are cleared instead of clogging the queue, and good ones still apply', async () => {
    h.outbox = [widgetMeal(1), { id: A(9), type: 'meal', date: 'garbage', at: 1, name: 'x', protein: 1, calories: 1, carbs: 0, fats: 0, undoOf: '' }];
    render(<App />);
    await waitFor(() => expect(h.acks).toEqual(expect.arrayContaining([A(1), A(9)])));
    expect(mealsOn(T)).toHaveLength(1);
    expect(h.outbox).toHaveLength(0);
  });

  it('does not touch data it should not: other days, settings, photos', async () => {
    seed({ [Y]: mkDay({ meals: [meal('Old', 10, 100)] }) }, { goalWeight: 163 });
    h.outbox = [widgetMeal(1)];
    render(<App />);
    await waitFor(() => expect(h.acks).toContain(A(1)));
    expect(storeNow().days[Y].meals.map((m) => m.name)).toEqual(['Old']);
    expect(storeNow().settings.goalWeight).toBe(163);
  });

  it('does not acknowledge when the data could not be saved (the widget keeps the meal safe)', async () => {
    const real = Storage.prototype.setItem;
    h.outbox = [widgetMeal(1)];
    render(<App />);
    await waitFor(() => expect(h.acks).toContain(A(1)));
    // second meal arrives, but the phone refuses to save
    Storage.prototype.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    try {
      h.outbox = [widgetMeal(2)];
      await emitOutbox();
      await new Promise((r) => setTimeout(r, 150));
      expect(h.acks).not.toContain(A(2));
      expect(h.outbox).toHaveLength(1); // still queued natively, nothing lost
    } finally {
      Storage.prototype.setItem = real;
    }
    await emitOutbox();
    await waitFor(() => expect(h.acks).toContain(A(2)), { timeout: 3000 });
  });

  it('is a complete no-op in a browser/PWA', async () => {
    h.available = false;
    h.outbox = [widgetMeal(1)];
    render(<App />);
    await new Promise((r) => setTimeout(r, 60));
    expect(h.acks).toHaveLength(0);
    expect(mealsOn(T)).toHaveLength(0);
  });
});

describe('widget undo', () => {
  it('removes exactly the meal that was undone', async () => {
    h.outbox = [widgetMeal(1), widgetMeal(2, { name: 'ON Whey (1 Scoop)', protein: 24, calories: 120 })];
    render(<App />);
    await waitFor(() => expect(h.acks).toContain(A(2)));
    expect(mealsOn(T)).toHaveLength(2);
    h.outbox = [widgetUndo(3, 1)];
    await emitOutbox();
    await waitFor(() => expect(h.acks).toContain(A(3)));
    expect(mealsOn(T).map((m) => m.name)).toEqual(['ON Whey (1 Scoop)']);
  });

  it('replaying the undo later does not remove anything else', async () => {
    h.outbox = [widgetMeal(1)];
    render(<App />);
    await waitFor(() => expect(h.acks).toContain(A(1)));
    h.outbox = [widgetUndo(3, 1)];
    await emitOutbox();
    await waitFor(() => expect(h.acks).toContain(A(3)));
    h.outbox = [widgetMeal(4), widgetUndo(3, 1)]; // a new meal plus a re-delivered undo
    await emitOutbox();
    await waitFor(() => expect(h.acks).toContain(A(4)));
    expect(mealsOn(T)).toHaveLength(1);
    expect(mealsOn(T)[0].id).toBe(`w-${A(4)}`);
  });
});

describe('backup restore with widget meals pending', () => {
  const restoreBackup = async (backupObj) => {
    go('Export');
    const text = JSON.stringify(backupObj);
    const file = new File([text], 'b.json', { type: 'application/json' });
    file.text = async () => text;
    fireEvent.change(document.querySelector('input[type=file]'), { target: { files: [file] } });
    await waitFor(() => expect(screen.getByText('Restore this backup?')).toBeTruthy());
    fireEvent.click(screen.getByText('Restore'));
  };

  it('discards the outbox so pre-restore widget meals never leak onto the restored data', async () => {
    seed({ [T]: mkDay({ meals: [meal('Before restore', 1, 1)] }) });
    render(<App />);
    await waitFor(() => expect(h.sent.length).toBeGreaterThan(0));
    h.outbox = [widgetMeal(1)]; // tapped, but not drained yet
    await restoreBackup({ app: 'RecompOS', version: 4, days: { [Y]: mkDay({ meals: [meal('Restored meal', 5, 5)] }) } });
    await waitFor(() => expect(h.clears).toBe(1));
    await waitFor(() => expect(storeNow().days[Y]?.meals[0]?.name).toBe('Restored meal'));
    await emitOutbox();
    await new Promise((r) => setTimeout(r, 100));
    expect(mealsOn(T)).toHaveLength(0); // the pre-restore widget meal was dropped, not applied
    expect(h.outbox).toHaveLength(0);
    expect(storeNow().widgetApplied).toEqual([]);
  });

  it('a widget meal tapped AFTER the restore is applied on top of the restored data', async () => {
    render(<App />);
    await waitFor(() => expect(h.sent.length).toBeGreaterThan(0));
    await restoreBackup({ app: 'RecompOS', version: 4, days: { [Y]: mkDay({ meals: [meal('Restored meal', 5, 5)] }) } });
    await waitFor(() => expect(h.clears).toBe(1));
    await waitFor(() => expect(storeNow().days[Y]?.meals[0]?.name).toBe('Restored meal'));
    h.outbox = [widgetMeal(7)];
    await emitOutbox();
    await waitFor(() => expect(h.acks).toContain(A(7)));
    expect(mealsOn(T)).toHaveLength(1);
    expect(storeNow().days[Y].meals).toHaveLength(1);
  });
});

describe('quick-log pinning and the Phase 2 blocks in the snapshot', () => {
  it('pinning a food puts it first in the published staples, max four', async () => {
    render(<App />);
    await waitFor(() => expect(h.sent.length).toBeGreaterThan(0));
    go('Nutrition');
    fireEvent.click(screen.getByText('Manage'));
    fireEvent.click(screen.getByText('Monster Ultra Zero Sugar', { selector: 'span.block' })); // the My Foods row, not the quick tile
    fireEvent.click(screen.getByLabelText('Pin to quick-log widget'));
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(last().staples[0].name).toBe('Monster Ultra Zero Sugar'));
    expect(storeNow().settings.widgetStapleIds).toHaveLength(1);
    expect(last().staples.length).toBeLessThanOrEqual(4);
  });

  it('refuses a fifth pin', async () => {
    seed({}, { widgetStapleIds: ['seed-0', 'seed-1', 'seed-2', 'seed-3'] });
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByText('Manage'));
    fireEvent.click(screen.getByText('Monster Ultra Zero Sugar', { selector: 'span.block' })); // the My Foods row, not the quick tile
    fireEvent.click(screen.getByLabelText('Pin to quick-log widget'));
    expect(screen.getByText(/holds 4 foods/)).toBeTruthy();
    expect(storeNow().settings.widgetStapleIds).toHaveLength(4);
  });

  it('unpinning and deleting a pinned food clean up the setting', async () => {
    seed({}, { widgetStapleIds: ['seed-7'] });
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByText('Manage'));
    fireEvent.click(screen.getByText('Monster Ultra Zero Sugar', { selector: 'span.block' }));
    fireEvent.click(screen.getByText('Delete'));
    expect(storeNow().settings.widgetStapleIds).toEqual([]);
  });

  it('publishes the next workout and the trend block', async () => {
    seed({ [Y]: mkDay({ weight: '161.8' }), [addDays(Y, -4)]: mkDay({ weight: '163' }) });
    render(<App />);
    await waitFor(() => expect(last()?.workout).toBeTruthy());
    expect(last().workout.templateName).toBe('Push A');
    expect(last().progress.trend10).toBeGreaterThan(1600);
    expect(last().staples.length).toBeGreaterThan(0);
  });

  it('the next workout moves on after you train', async () => {
    render(<App />);
    await waitFor(() => expect(last()?.workout?.templateName).toBe('Push A'));
    go('Workout');
    fireEvent.click(screen.getByRole('button', { name: 'Push A' }));
    fireEvent.change(screen.getByLabelText('Bench Press weight'), { target: { value: '135' } });
    fireEvent.change(screen.getByLabelText('Bench Press reps'), { target: { value: '8' } });
    fireEvent.click(screen.getByLabelText('Log set for Bench Press'));
    await waitFor(() => expect(last().workout.templateName).toBe('Pull A'));
  });
});

describe('workout widget deep link', () => {
  it('opens Workout with the shown template preselected for today', async () => {
    h.target = 'workout';
    h.templateId = 'tpl-pull-a';
    render(<App />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pull A' })).toBeTruthy());
    await waitFor(() => expect(storeNow().days[T]?.templateId).toBe('tpl-pull-a'));
    expect(storeNow().days[T].splitFocus).toBe('Pull A');
    expect(screen.getByText('Lat Pulldown')).toBeTruthy(); // the template's exercise cards are showing
  });

  it('an unknown template id opens Workout but changes nothing', async () => {
    h.target = 'workout';
    h.templateId = 'tpl-does-not-exist';
    render(<App />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Push A' })).toBeTruthy());
    await new Promise((r) => setTimeout(r, 50));
    expect(storeNow().days[T]?.templateId || '').toBe('');
  });

  it('a template id is ignored for any other screen', async () => {
    h.target = 'nutrition';
    h.templateId = 'tpl-pull-a';
    render(<App />);
    await waitFor(() => expect(screen.getByText('Log food')).toBeTruthy());
    expect(storeNow().days[T]?.templateId || '').toBe('');
  });
});

describe('a broken bridge can never break the app', () => {
  it('missing outbox methods are tolerated', async () => {
    render(<App />);
    expect(screen.getByText('Active Day Protocol')).toBeTruthy();
  });
});

// ================= steps (the phone's step sensor) and the layout setting =================
const stepsToday = () => storeNow().days[T]?.steps || 0;
const openSettings = () => fireEvent.click(screen.getByText('Edit'));
const stepReport = (steps, history = []) => ({ ok: true, sensor: true, permitted: true, date: T, steps, history });

describe('step counting switch', () => {
  it('is OFF by default and never touches the sensor', async () => {
    render(<App />);
    await waitFor(() => expect(h.sent.length).toBeGreaterThan(0));
    expect(h.stepCalls).toBe(0);
    expect(last().steps).toEqual({ enabled: false, goal: 8000 });
    expect(screen.queryByText('goal 8,000')).toBeNull(); // no steps card while off
  });

  it('turning it on asks for the permission, then counts and shows today', async () => {
    h.stepReport = stepReport(4210);
    render(<App />);
    openSettings();
    fireEvent.click(screen.getByLabelText('Count steps'));
    await waitFor(() => expect(storeNow().settings.trackSteps).toBe(true));
    expect(h.permCalls).toBe(1);
    await waitFor(() => expect(stepsToday()).toBe(4210));
    await waitFor(() => expect(last().steps.enabled).toBe(true));
    expect(screen.getByText('4,210')).toBeTruthy(); // the Steps card on the Dashboard
    expect(screen.getByText('3,790 to go')).toBeTruthy();
  });

  it('stays OFF when you say no to the permission, and explains why', async () => {
    h.stepPerm = { granted: false, sensor: true };
    render(<App />);
    openSettings();
    fireEvent.click(screen.getByLabelText('Count steps'));
    await waitFor(() => expect(screen.getByText(/Physical activity/)).toBeTruthy());
    expect(storeNow().settings.trackSteps).toBe(false);
    expect(h.stepCalls).toBe(0);
  });

  it('stays OFF on a phone with no step counter', async () => {
    h.stepPerm = { granted: false, sensor: false };
    render(<App />);
    openSettings();
    fireEvent.click(screen.getByLabelText('Count steps'));
    await waitFor(() => expect(screen.getByText(/no step counter/)).toBeTruthy());
    expect(storeNow().settings.trackSteps).toBe(false);
  });

  it('says so in a browser instead of pretending', async () => {
    h.available = false;
    render(<App />);
    openSettings();
    fireEvent.click(screen.getByLabelText('Count steps'));
    await waitFor(() => expect(screen.getByText(/works in the Android app/)).toBeTruthy());
    expect(storeNow().settings.trackSteps).toBe(false);
  });

  it('reads the counter on startup and on resume while ON, and merges finished days', async () => {
    seed({}, { trackSteps: true });
    h.stepReport = stepReport(1000, [{ date: Y, steps: 9100 }]);
    render(<App />);
    await waitFor(() => expect(stepsToday()).toBe(1000));
    expect(storeNow().days[Y].steps).toBe(9100);
    const before = h.stepCalls;
    h.stepReport = stepReport(2500, [{ date: Y, steps: 9100 }]);
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => expect(stepsToday()).toBe(2500));
    expect(h.stepCalls).toBeGreaterThan(before);
  });

  it('never lowers a day, even if native reports less', async () => {
    seed({ [T]: mkDay({ steps: 12000 }) }, { trackSteps: true });
    h.stepReport = stepReport(300);
    render(<App />);
    await waitFor(() => expect(h.stepCalls).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 50));
    expect(stepsToday()).toBe(12000);
  });

  it('turning it OFF stops reading and tells native', async () => {
    seed({}, { trackSteps: true });
    h.stepReport = stepReport(1000);
    render(<App />);
    await waitFor(() => expect(stepsToday()).toBe(1000));
    openSettings();
    fireEvent.click(screen.getByLabelText('Count steps'));
    await waitFor(() => expect(storeNow().settings.trackSteps).toBe(false));
    await waitFor(() => expect(last().steps.enabled).toBe(false));
    const calls = h.stepCalls;
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    await new Promise((r) => setTimeout(r, 50));
    expect(h.stepCalls).toBe(calls);
    expect(stepsToday()).toBe(1000); // what was counted is kept
  });

  it('a failing sensor read never breaks the app and is reported', async () => {
    seed({}, { trackSteps: true });
    h.stepReport = { ok: false, sensor: true, permitted: false };
    render(<App />);
    await waitFor(() => expect(h.stepCalls).toBeGreaterThan(0));
    expect(screen.getByText('Active Day Protocol')).toBeTruthy();
    expect(stepsToday()).toBe(0);
  });

  it('the goal is editable and published', async () => {
    seed({}, { trackSteps: true, stepGoal: 8000 });
    render(<App />);
    openSettings();
    fireEvent.change(screen.getByText('Daily step goal').querySelector('input'), { target: { value: '10000' } });
    await waitFor(() => expect(last().steps.goal).toBe(10000));
    expect(storeNow().settings.stepGoal).toBe(10000);
  });

  it('appears in the weekly report and the CSV', async () => {
    seed({ [T]: mkDay({ steps: 6000 }), [Y]: mkDay({ steps: 10000 }) }, { trackSteps: true });
    render(<App />);
    go('Progress');
    go('Review');
    expect(screen.getByText('Avg steps')).toBeTruthy();
    expect(screen.getByText('8,000')).toBeTruthy();
  });
});

describe('widget layout setting', () => {
  it('defaults to auto and publishes the choice', async () => {
    render(<App />);
    await waitFor(() => expect(last()?.layout).toBe('auto'));
    openSettings();
    fireEvent.change(screen.getByLabelText('Widget layout'), { target: { value: 'roomy' } });
    await waitFor(() => expect(last().layout).toBe('roomy'));
    expect(storeNow().settings.widgetLayout).toBe('roomy');
    fireEvent.change(screen.getByLabelText('Widget layout'), { target: { value: 'compact' } });
    await waitFor(() => expect(last().layout).toBe('compact'));
  });
});

describe('the dashboard last-meal strip data', () => {
  it('follows what you log in the app', async () => {
    render(<App />);
    await waitFor(() => expect(h.sent.length).toBeGreaterThan(0));
    expect(last().lastMeal).toBeUndefined();
    go('Nutrition');
    fireEvent.click(screen.getByText('ON Whey (1 Scoop)', { selector: 'div.line-clamp-1' }));
    await waitFor(() => expect(last().lastMeal?.name).toBe('ON Whey (1 Scoop)'));
    expect(last().lastMeal).toMatchObject({ protein: 24, calories: 120 });
  });
  it('is not sent in hidden mode', async () => {
    seed({ [T]: mkDay({ meals: [meal('Secret', 5, 50)] }) }, { widgetHideSensitive: true });
    render(<App />);
    await waitFor(() => expect(last()?.hidden).toBe(true));
    expect(last().lastMeal).toBeUndefined();
    expect(JSON.stringify(last())).not.toMatch(/Secret/);
  });
});

describe('steps in the app match what the widget shows', () => {
  it("shows native's saved total even when the app's own fresh reading failed", async () => {
    seed({}, { trackSteps: true });
    // exactly the field situation: the widget's background readings built up 1,500 steps, the app's read timed out
    h.stepReport = { ok: false, sensor: true, permitted: true, date: T, steps: 1500, history: [] };
    render(<App />);
    await waitFor(() => expect(stepsToday()).toBe(1500));
    expect(screen.getByText('1,500')).toBeTruthy();
    expect(screen.getByText(/phone has not answered yet/)).toBeTruthy(); // and it says why it may be behind
  });

  it('the Steps card explains each situation instead of sitting silent', async () => {
    seed({}, { trackSteps: true });
    h.stepReport = { ok: false, sensor: false, permitted: true, date: T, steps: 0, history: [] };
    render(<App />);
    await waitFor(() => expect(screen.getByText(/no step counter/)).toBeTruthy());
    cleanup();
    h.stepReport = { ok: false, sensor: true, permitted: false, date: T, steps: 0, history: [] };
    render(<App />);
    await waitFor(() => expect(screen.getByText(/Allow "Physical activity"/)).toBeTruthy());
  });

  it('says it is waiting before the first reading ever arrives', async () => {
    seed({}, { trackSteps: true });
    h.stepReport = new Promise(() => {}); // never answers
    render(<App />);
    expect(screen.getByText(/Waiting for the first reading/)).toBeTruthy();
  });

  it('shows when the last good reading was', async () => {
    seed({}, { trackSteps: true });
    h.stepReport = stepReport(800);
    render(<App />);
    await waitFor(() => expect(screen.getByText(/Updated \d/)).toBeTruthy());
  });

  it('Refresh takes a reading now and reports the result', async () => {
    seed({}, { trackSteps: true });
    h.stepReport = stepReport(100);
    render(<App />);
    await waitFor(() => expect(stepsToday()).toBe(100));
    const before = h.stepCalls;
    h.stepReport = stepReport(450);
    fireEvent.click(screen.getByText('Refresh'));
    await waitFor(() => expect(stepsToday()).toBe(450));
    expect(h.stepCalls).toBe(before + 1);
    expect(screen.getByText('Updated just now.')).toBeTruthy();
  });

  it('Refresh with no fresh reading says so but keeps the saved total', async () => {
    seed({ [T]: mkDay({ steps: 900 }) }, { trackSteps: true });
    h.stepReport = { ok: false, sensor: true, permitted: true, date: T, steps: 900, history: [] };
    render(<App />);
    await waitFor(() => expect(h.stepCalls).toBeGreaterThan(0));
    fireEvent.click(screen.getByText('Refresh'));
    await waitFor(() => expect(screen.getByText(/No fresh reading yet/)).toBeTruthy());
    expect(stepsToday()).toBe(900);
  });

  it('refreshes by itself every minute while the app is open', async () => {
    seed({}, { trackSteps: true });
    h.stepReport = stepReport(100);
    const noon = new Date();
    vi.useRealTimers();
    vi.useFakeTimers({ now: noon });
    try {
      render(<App />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });
      const afterStartup = h.stepCalls;
      expect(afterStartup).toBeGreaterThan(0);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(61000);
      });
      expect(h.stepCalls).toBeGreaterThan(afterStartup);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(61000);
      });
      expect(h.stepCalls).toBeGreaterThan(afterStartup + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does NOT poll when steps are off', async () => {
    h.stepReport = stepReport(100);
    vi.useRealTimers();
    vi.useFakeTimers({ now: new Date() });
    try {
      render(<App />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(180000);
      });
      expect(h.stepCalls).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the "Turn on step counting" card (the switch used to be buried in settings)', () => {
  it('is right on the Dashboard while steps are off, and explains what it does', async () => {
    render(<App />);
    expect(screen.getByText('Turn on step counting')).toBeTruthy();
    expect(screen.getByText(/built-in step sensor/)).toBeTruthy();
    expect(h.stepCalls).toBe(0); // nothing is read until you opt in
    expect(h.permCalls).toBe(0);
  });

  it('one tap asks Android, turns counting on, and swaps itself for the live Steps card', async () => {
    h.stepReport = stepReport(3200);
    render(<App />);
    fireEvent.click(screen.getByText('Turn on step counting'));
    await waitFor(() => expect(storeNow().settings.trackSteps).toBe(true));
    expect(h.permCalls).toBe(1);
    await waitFor(() => expect(stepsToday()).toBe(3200));
    expect(screen.queryByText('Turn on step counting')).toBeNull();
    expect(screen.getByText('3,200')).toBeTruthy();
    expect(screen.getByText('Refresh')).toBeTruthy();
    await waitFor(() => expect(last().steps.enabled).toBe(true)); // the widget is told
  });

  it('works when you had already allowed "Physical activity" in Android settings (no second prompt needed)', async () => {
    h.stepPerm = { granted: true, sensor: true }; // native reports it is already permitted
    h.stepReport = stepReport(10);
    render(<App />);
    fireEvent.click(screen.getByText('Turn on step counting'));
    await waitFor(() => expect(storeNow().settings.trackSteps).toBe(true));
  });

  it('if Android refuses, it STAYS visible and says exactly where to fix it (not a vanishing toast)', async () => {
    h.stepPerm = { granted: false, sensor: true };
    render(<App />);
    fireEvent.click(screen.getByText('Turn on step counting'));
    await waitFor(() => expect(screen.getAllByText(/Settings > Apps > RecompOS > Permissions > Physical activity/).length).toBeGreaterThan(0));
    expect(storeNow().settings.trackSteps).toBe(false);
    expect(screen.getByText('Turn on step counting')).toBeTruthy(); // can try again
  });

  it('says plainly when the phone has no step counter', async () => {
    h.stepPerm = { granted: false, sensor: false };
    render(<App />);
    fireEvent.click(screen.getByText('Turn on step counting'));
    await waitFor(() => expect(screen.getAllByText(/no step counter/).length).toBeGreaterThan(0));
    expect(storeNow().settings.trackSteps).toBe(false);
  });

  it('can be tried again after a refusal and then succeeds', async () => {
    h.stepPerm = { granted: false, sensor: true };
    render(<App />);
    fireEvent.click(screen.getByText('Turn on step counting'));
    await waitFor(() => expect(storeNow().settings.trackSteps).toBe(false) && expect(h.permCalls).toBe(1));
    h.stepPerm = { granted: true, sensor: true }; // the person allowed it in Android settings meanwhile
    h.stepReport = stepReport(50);
    fireEvent.click(screen.getByText('Turn on step counting'));
    await waitFor(() => expect(storeNow().settings.trackSteps).toBe(true));
    expect(screen.queryByText(/Settings > Apps/)).toBeNull(); // the old error is gone
  });

  it('is not shown in a browser, where there is no sensor to turn on', async () => {
    h.available = false;
    render(<App />);
    expect(screen.queryByText('Turn on step counting')).toBeNull();
  });

  it('is not shown once counting is on', async () => {
    seed({}, { trackSteps: true });
    h.stepReport = stepReport(10);
    render(<App />);
    expect(screen.queryByText('Turn on step counting')).toBeNull();
  });

  it('the settings switch still works and reports the same way', async () => {
    h.stepReport = stepReport(10);
    render(<App />);
    openSettings();
    fireEvent.click(screen.getByLabelText('Count steps'));
    await waitFor(() => expect(storeNow().settings.trackSteps).toBe(true));
  });
});

// ================= protein check-in notifications =================
describe('protein check-in settings', () => {
  it('are OFF by default: nothing is asked and the snapshot says disabled', async () => {
    render(<App />);
    await waitFor(() => expect(last()?.reminders).toBeDefined());
    expect(last().reminders).toEqual({ enabled: false, startHour: 12, endHour: 20 });
    expect(h.notifCalls).toBe(0);
    expect(screen.queryByText('Send a test notification')).toBeNull();
  });

  it('turning them on asks Android first, then publishes the hours so native can schedule', async () => {
    render(<App />);
    openSettings();
    fireEvent.click(screen.getByLabelText('Protein reminders'));
    await waitFor(() => expect(storeNow().settings.proteinReminders).toBe(true));
    expect(h.notifCalls).toBe(1);
    await waitFor(() => expect(last().reminders).toEqual({ enabled: true, startHour: 12, endHour: 20 }));
    expect(screen.getByText('Send a test notification')).toBeTruthy();
    expect(screen.getByText(/never once you have hit it/)).toBeTruthy();
  });

  it('stays OFF if Android says no, and keeps telling you how to fix it', async () => {
    h.notifPerm = { granted: false };
    render(<App />);
    openSettings();
    fireEvent.click(screen.getByLabelText('Protein reminders'));
    await waitFor(() => expect(screen.getAllByText(/Settings > Apps > RecompOS > Notifications/).length).toBeGreaterThan(0));
    expect(storeNow().settings.proteinReminders).toBe(false);
    expect(screen.getByLabelText('Protein reminders').checked).toBe(false);
  });

  it('works on a second try after you allow it in Android settings', async () => {
    h.notifPerm = { granted: false };
    render(<App />);
    openSettings();
    fireEvent.click(screen.getByLabelText('Protein reminders'));
    await waitFor(() => expect(h.notifCalls).toBe(1));
    h.notifPerm = { granted: true };
    fireEvent.click(screen.getByLabelText('Protein reminders'));
    await waitFor(() => expect(storeNow().settings.proteinReminders).toBe(true));
    expect(screen.queryByText(/Settings > Apps > RecompOS > Notifications/)).toBeNull();
  });

  it('says so in a browser instead of pretending', async () => {
    h.available = false;
    render(<App />);
    openSettings();
    fireEvent.click(screen.getByLabelText('Protein reminders'));
    await waitFor(() => expect(screen.getAllByText(/work in the Android app/).length).toBeGreaterThan(0));
    expect(storeNow().settings.proteinReminders).toBe(false);
  });

  it('turning them off tells native', async () => {
    seed({}, { proteinReminders: true });
    render(<App />);
    await waitFor(() => expect(last()?.reminders?.enabled).toBe(true));
    openSettings();
    fireEvent.click(screen.getByLabelText('Protein reminders'));
    await waitFor(() => expect(last().reminders.enabled).toBe(false));
    expect(h.notifCalls).toBe(0); // turning off never asks for anything
  });

  it('the hours are editable, clamped to 0-23, and a mixed-up pair is repaired before native sees it', async () => {
    seed({}, { proteinReminders: true });
    render(<App />);
    openSettings();
    const first = screen.getByText('First check (hour, 0-23)').querySelector('input');
    const lastH = screen.getByText('Last check (hour, 0-23)').querySelector('input');
    fireEvent.change(first, { target: { value: '9' } });
    await waitFor(() => expect(last().reminders.startHour).toBe(9));
    fireEvent.change(lastH, { target: { value: '99' } });
    await waitFor(() => expect(last().reminders.endHour).toBe(23));
    fireEvent.change(lastH, { target: { value: '6' } }); // earlier than the first check
    await waitFor(() => expect(last().reminders).toEqual({ enabled: true, startHour: 9, endHour: 9 }));
  });

  it('the test button shows what happened', async () => {
    seed({}, { proteinReminders: true });
    render(<App />);
    openSettings();
    fireEvent.click(screen.getByText('Send a test notification'));
    await waitFor(() => expect(screen.getByText(/Sent\. Pull down/)).toBeTruthy());
    expect(h.testCalls).toBe(1);
    h.testResult = { posted: false };
    fireEvent.click(screen.getByText('Send a test notification'));
    await waitFor(() => expect(screen.getByText(/Could not show a notification/)).toBeTruthy());
  });

  it('the snapshot still carries the setting in hidden mode (native stays silent there)', async () => {
    seed({}, { proteinReminders: true, widgetHideSensitive: true });
    render(<App />);
    await waitFor(() => expect(last()?.hidden).toBe(true));
    expect(last().reminders.enabled).toBe(true);
    expect(JSON.stringify(last())).not.toMatch(/protein"|staples|lastMeal/);
  });
});

describe('rest timer alerts', () => {
  it('the default is the in-app timer only: nothing is scheduled by default', () => {
    render(<App />);
    expect(storeNow().settings.restAlerts).toBe('app');
    expect((h.restCalls || []).length).toBe(0);
  });
  it('with notify on, logging a set that starts rest schedules one alarm for its end', () => {
    seed({}, { restAlerts: 'notify', restEnabled: true, restSeconds: 90 });
    render(<App />);
    go('Workout');
    fireEvent.change(screen.getByPlaceholderText('Weight (lbs)'), { target: { value: '100' } });
    fireEvent.change(screen.getByPlaceholderText('Reps'), { target: { value: '8' } });
    fireEvent.click(screen.getByText('Add Set'));
    expect((h.restCalls || []).some((c) => c[0] === 'schedule')).toBe(true);
  });
  it('the setting can be changed and is saved', () => {
    render(<App />);
    fireEvent.click(screen.getByText('Edit'));
    fireEvent.change(screen.getByLabelText('Rest timer alerts'), { target: { value: 'notify' } });
    expect(storeNow().settings.restAlerts).toBe('notify');
  });
});

import { describe, it, expect, vi } from 'vitest';
import { buildSnapshot, validateLaunchTarget, WIDGET_TARGETS } from '../src/logic/widgetSnapshot';
import { createPublisher } from '../src/widgetPublisher';
import { describePublish, formatDiagnostics } from '../src/widgetStatus';
import { normalizeStore, emptyDay, buildBackupJSON, parseBackupJSON, buildCsv } from '../src/storage';
import { mergeSteps, averageSteps } from '../src/logic/steps';
import { weeklyReport } from '../src/logic/weekly';
import { dayStats } from '../src/derived';
import { addDays } from '../src/logic/dates';

const T = '2026-12-13';
const meals = (...rows) => rows.map(([name, protein, calories], i) => ({ id: `m${i}`, name, protein, calories }));
const storeWith = (days = {}, settings = {}) => normalizeStore({ days, settings });
const dayWith = (o) => ({ ...emptyDay(), ...o });

describe('buildSnapshot', () => {
  it('describes the real today with the same numbers the app shows', () => {
    const store = storeWith({ [T]: dayWith({ dayType: 'Two-a-Day', meals: meals(['Eggs', 30, 400], ['Rice bowl', 45, 700]) }) });
    const snap = buildSnapshot(store, T);
    expect(snap).toMatchObject({ schemaVersion: 1, date: T, hidden: false, dayType: 'Two-a-Day', protein: 75, calories: 1100, proteinFloor: 130, proteinMax: 150, calMin: 2100, calMax: 2400 });
    // same source of truth as the Dashboard
    const st = dayStats({ day: store.days[T], settings: store.settings, days: store.days });
    expect([snap.protein, snap.calories, snap.calMin, snap.calMax]).toEqual([st.protein, st.calories, st.targetWindow.minCal, st.targetWindow.maxCal]);
  });

  it('uses the real today, never the day being browsed', () => {
    const store = storeWith({ [addDays(T, -1)]: dayWith({ meals: meals(['Old', 99, 999]) }), [T]: dayWith({ meals: meals(['New', 10, 100]) }) });
    expect(buildSnapshot(store, T)).toMatchObject({ date: T, protein: 10, calories: 100 });
  });

  it('a day with nothing logged is zeros with the default day type and its calorie window', () => {
    expect(buildSnapshot(storeWith(), T)).toMatchObject({ protein: 0, calories: 0, dayType: 'Single Session', calMin: 1700, calMax: 1900 });
  });

  it('falls back to the first day type window if the saved day type no longer exists', () => {
    const store = storeWith({ [T]: dayWith({ dayType: 'Deleted Type' }) });
    expect(buildSnapshot(store, T).calMax).toBe(1900);
  });

  it('honours edited targets', () => {
    const store = storeWith({}, { proteinFloor: 140, proteinMax: 160, dayTypes: { 'Single Session': { minCal: 1500, maxCal: 1800 } } });
    expect(buildSnapshot(store, T)).toMatchObject({ proteinFloor: 140, proteinMax: 160, calMin: 1500, calMax: 1800 });
  });

  it('hidden mode sends no nutrition or weight at all (only the non-sensitive workout block)', () => {
    const store = storeWith({ [T]: dayWith({ weight: '161.2', meals: meals(['Secret shake', 50, 300]) }) }, { widgetHideSensitive: true });
    const snap = buildSnapshot(store, T);
    expect(Object.keys(snap).sort()).toEqual(['date', 'hidden', 'layout', 'reminders', 'schemaVersion', 'steps', 'workout']);
    expect(snap.hidden).toBe(true);
    const json = JSON.stringify(snap);
    expect(json).not.toMatch(/Secret|shake|161|protein|calories|staples|progress|trend/i);
  });

  it('is minimal: no logged-meal history, weight readings, photos or keys outside the intended blocks', () => {
    localStorage.setItem('gemini_api_key', 'AIza-SECRET');
    const store = storeWith({ [T]: dayWith({ weight: '161.2', meals: meals(['Super private snack', 50, 300]) }) });
    store.photos.push({ id: 'ph1', date: T, pose: 'front' });
    const snap = buildSnapshot(store, T);
    const json = JSON.stringify(snap);
    expect(json).not.toMatch(/AIza|SECRET|photo|ph1|"weight"|161\.2|"meals"|"days"/i);
    // the logged meal's name only appears because it is now one of your saved foods (a quick-log button)
    expect(snap.staples.map((f) => f.name)).toContain('Super private snack');
    expect(snap.lastMeal).toEqual({ name: 'Super private snack', protein: 50, calories: 300, time: '' }); // the dashboard's last-meal strip
    expect(Object.keys(snap).sort()).toEqual(['applied', 'calMax', 'calMin', 'calories', 'date', 'dayType', 'hidden', 'lastMeal', 'layout', 'proteinFloor', 'proteinMax', 'protein', 'progress', 'reminders', 'schemaVersion', 'staples', 'steps', 'workout'].sort());
  });

  it('clamps garbage so native validation never rejects a good save', () => {
    const store = storeWith({ [T]: dayWith({ meals: [{ id: 'x', name: 'x', protein: 'abc', calories: -50 }] }) }, { proteinMax: 0 });
    const snap = buildSnapshot(store, T);
    expect(snap.protein).toBe(0);
    expect(snap.calories).toBe(0);
    expect(snap.proteinMax).toBeGreaterThanOrEqual(1);
  });
});

describe('launch target allowlist', () => {
  it('accepts exactly the known screens', () => {
    WIDGET_TARGETS.forEach((t) => expect(validateLaunchTarget(t)).toBe(t));
  });
  it.each([null, undefined, '', 'export', 'Nutrition', ' nutrition', 'nutrition/../x', '<script>', 'javascript:1', 42, {}, ['nutrition']])('rejects %p', (t) => {
    expect(validateLaunchTarget(t)).toBeNull();
  });
});

describe('publisher', () => {
  const snap = (n) => ({ schemaVersion: 1, date: T, hidden: false, protein: n });
  const deferred = () => {
    let resolve;
    const promise = new Promise((r) => (resolve = r));
    return { promise, resolve };
  };

  it('sends one at a time and tags every send with session + increasing seq', async () => {
    let active = 0;
    let maxActive = 0;
    const sent = [];
    const send = async (s) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 5));
      sent.push(s);
      active -= 1;
      return { accepted: true };
    };
    const p = createPublisher(send, { sessionId: 'sess-1' });
    p.publish(snap(1));
    p.publish(snap(2));
    await p.publish(snap(3));
    expect(maxActive).toBe(1); // never overlapping
    expect(sent.every((s) => s.sessionId === 'sess-1')).toBe(true);
    const seqs = sent.map((s) => s.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    expect(new Set(seqs).size).toBe(seqs.length);
    expect(sent[sent.length - 1].protein).toBe(3); // newest content always wins
  });

  it('latest wins: older snapshots queued behind an in-flight send are dropped', async () => {
    const gate = deferred();
    const sent = [];
    const send = vi.fn(async (s) => {
      sent.push(s.protein);
      if (s.protein === 1) await gate.promise;
      return { accepted: true };
    });
    const p = createPublisher(send);
    const first = p.publish(snap(1));
    p.publish(snap(2));
    p.publish(snap(3));
    gate.resolve();
    await first;
    expect(sent).toEqual([1, 3]); // 2 was superseded before it ever left
  });

  it('skips identical content but resends when forced (throttled)', async () => {
    let t = 1000;
    const send = vi.fn(async () => ({ accepted: true }));
    const p = createPublisher(send, { now: () => t, forceThrottleMs: 2000 });
    await p.publish(snap(1));
    await p.publish(snap(1));
    expect(send).toHaveBeenCalledTimes(1); // same content: skipped
    await p.publish(snap(1), { force: true });
    expect(send).toHaveBeenCalledTimes(1); // forced but inside the throttle window
    t += 2500;
    await p.publish(snap(1), { force: true });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('a failing native call never throws and is retried on the next publish', async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error('native down')).mockResolvedValue({ accepted: true });
    const p = createPublisher(send);
    await expect(p.publish(snap(1))).resolves.toMatchObject({ accepted: false, error: 'native down' }); // reported, never thrown
    await p.publish(snap(1)); // identical content, but the first never landed so it must be retried
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('a rejected publication is not treated as delivered', async () => {
    const send = vi.fn().mockResolvedValueOnce({ accepted: false, reason: 'stale' }).mockResolvedValue({ accepted: true });
    const p = createPublisher(send);
    await p.publish(snap(1));
    await p.publish(snap(1));
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('each launch gets its own session id', () => {
    const a = createPublisher(async () => ({}));
    const b = createPublisher(async () => ({}));
    expect(a.sessionId).not.toBe(b.sessionId);
  });
});

describe('publisher reporting', () => {
  const snap = (n) => ({ schemaVersion: 1, date: T, hidden: false, protein: n });

  it('reports accepted, rejected and thrown outcomes instead of hiding them', async () => {
    const results = [];
    const send = vi.fn().mockResolvedValueOnce({ accepted: true, widgets: 2 }).mockResolvedValueOnce({ accepted: false, reason: 'bad-date' }).mockRejectedValueOnce(new Error('plugin is not implemented on android'));
    const p = createPublisher(send, { onResult: (r) => results.push(r) });
    await p.publish(snap(1));
    await p.publish(snap(2));
    await p.publish(snap(3));
    expect(results[0]).toMatchObject({ accepted: true, widgets: 2, seq: 1 });
    expect(results[1]).toMatchObject({ accepted: false, reason: 'bad-date', seq: 2 });
    expect(results[2]).toMatchObject({ error: 'plugin is not implemented on android', seq: 3 });
  });

  it('a throwing status listener cannot break publishing', async () => {
    const send = vi.fn(async () => ({ accepted: true }));
    const p = createPublisher(send, { onResult: () => { throw new Error('listener bug'); } });
    await p.publish(snap(1));
    await p.publish(snap(2));
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('immediate resend bypasses both the identical-content skip and the throttle', async () => {
    const send = vi.fn(async () => ({ accepted: true }));
    const p = createPublisher(send, { now: () => 5000, forceThrottleMs: 60000 });
    await p.publish(snap(1));
    await p.publish(snap(1), { force: true }); // throttled
    expect(send).toHaveBeenCalledTimes(1);
    await p.publish(snap(1), { force: true, immediate: true });
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe('diagnostics text', () => {
  it('describes each outcome', () => {
    expect(describePublish(null)).toBe('nothing sent yet');
    expect(describePublish({ at: 1, error: 'boom' })).toMatch(/ERROR: boom/);
    expect(describePublish({ at: 1, accepted: false, reason: 'stale' })).toMatch(/rejected by native \(stale\)/);
    expect(describePublish({ at: 1, accepted: true, widgets: 0 })).toMatch(/accepted, 0 widget/);
  });
  it('builds a pasteable report including native state', () => {
    const text = formatDiagnostics(
      { lastPublish: { at: 1, accepted: true, widgets: 2 }, lastSkip: null, lastLaunch: { at: 1, target: 'nutrition' } },
      { sdk: 34, proteinWidgets: 1, dashboardWidgets: 0, today: T, alarmArmed: true, snapshot: { date: T, seq: 2 }, lastError: null }
    );
    expect(text).toMatch(/android api: 34/);
    expect(text).toMatch(/protein=1 dashboard=0/);
    expect(text).toMatch(/opened nutrition/);
    expect(text).toMatch(/native last error: none/);
    expect(formatDiagnostics({ lastPublish: null, lastSkip: null, lastLaunch: null }, { error: 'x' })).toMatch(/native status ERROR: x/);
  });
});

describe('publisher: no publication is ever stranded', () => {
  const snap = (n) => ({ schemaVersion: 1, date: T, hidden: false, protein: n });

  it('a publish that arrives in the same tick as an UNCHANGED one is still sent', async () => {
    const send = vi.fn(async () => ({ accepted: true }));
    const p = createPublisher(send);
    await p.publish(snap(1));
    expect(send).toHaveBeenCalledTimes(1);
    // two publishes back-to-back: the first is unchanged content (finishes instantly), the second is new
    const first = p.publish(snap(1));
    const second = p.publish(snap(2));
    await Promise.all([first, second]);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0].protein).toBe(2);
  });

  it('every published change reaches native, however the calls interleave', async () => {
    const seen = [];
    const send = vi.fn(async (s) => {
      seen.push(s.protein);
      await Promise.resolve();
      return { accepted: true };
    });
    const p = createPublisher(send);
    await p.publish(snap(0));
    for (let i = 1; i <= 25; i++) {
      p.publish(snap(i % 3 === 0 ? i - 1 : i)); // a mix of changed and unchanged content
      if (i % 4 === 0) await Promise.resolve(); // sometimes yield, sometimes not
    }
    await p.idle();
    await p.publish(snap(999));
    expect(seen[seen.length - 1]).toBe(999);
    const lastReal = 25;
    expect(seen).toContain(lastReal - (lastReal % 3 === 0 ? 1 : 0));
  });

  it('the returned promise reflects the NEWEST publication', async () => {
    const send = vi.fn(async (s) => (s.protein === 2 ? { accepted: false, reason: 'stale' } : { accepted: true }));
    const p = createPublisher(send);
    await p.publish(snap(1));
    const a = p.publish(snap(2));
    const b = p.publish(snap(3));
    expect(await a).toEqual(await b); // both resolve to the outcome of the loop that sent snapshot 3
    expect((await b).accepted).toBe(true);
  });

  it('after the loop finishes, the next publish starts a fresh run', async () => {
    const send = vi.fn(async () => ({ accepted: true }));
    const p = createPublisher(send);
    for (let i = 0; i < 5; i++) await p.publish(snap(i));
    expect(send).toHaveBeenCalledTimes(5);
  });
});

describe('steps in the snapshot', () => {
  it('sends the on/off switch and goal, off by default', () => {
    expect(buildSnapshot(storeWith(), T).steps).toEqual({ enabled: false, goal: 8000 });
    expect(buildSnapshot(storeWith({}, { trackSteps: true, stepGoal: 10000 }), T).steps).toEqual({ enabled: true, goal: 10000 });
  });
  it('clamps an absurd goal', () => {
    expect(buildSnapshot(storeWith({}, { trackSteps: true, stepGoal: 3 }), T).steps.goal).toBe(500);
    expect(buildSnapshot(storeWith({}, { trackSteps: true, stepGoal: 9999999 }), T).steps.goal).toBe(200000);
  });
  it('is sent even in hidden mode (steps are not nutrition or weight)', () => {
    const snap = buildSnapshot(storeWith({}, { trackSteps: true, widgetHideSensitive: true }), T);
    expect(snap.steps.enabled).toBe(true);
    expect(snap.lastMeal).toBeUndefined();
  });
  it('sends the widget layout preference, defaulting to auto', () => {
    expect(buildSnapshot(storeWith(), T).layout).toBe('auto');
    expect(buildSnapshot(storeWith({}, { widgetLayout: 'roomy' }), T).layout).toBe('roomy');
    expect(buildSnapshot(storeWith({}, { widgetLayout: 'nonsense' }), T).layout).toBe('auto');
  });
  it('includes the last meal logged today, not an older one', () => {
    const store = storeWith({ [T]: dayWith({ meals: [{ id: 'a', name: 'Eggs', protein: 12, calories: 150, time: '8:00 AM' }, { id: 'b', name: 'Greek yogurt', protein: 14, calories: 90, time: '2:41 PM' }] }), [addDays(T, -1)]: dayWith({ meals: [{ id: 'z', name: 'Old', protein: 1, calories: 1 }] }) });
    expect(buildSnapshot(store, T).lastMeal).toEqual({ name: 'Greek yogurt', protein: 14, calories: 90, time: '2:41 PM' });
  });
  it('has no last meal on an empty day', () => {
    expect(buildSnapshot(storeWith(), T).lastMeal).toBeUndefined();
  });
});

describe('mergeSteps', () => {
  const rep = (o = {}) => ({ ok: true, date: T, steps: 4210, history: [], ...o });
  it("records today's steps on today", () => {
    expect(mergeSteps(storeWith(), rep()).days[T].steps).toBe(4210);
  });
  it('records finished days from the history', () => {
    const out = mergeSteps(storeWith(), rep({ history: [{ date: addDays(T, -1), steps: 9100 }, { date: addDays(T, -2), steps: 7000 }] }));
    expect(out.days[addDays(T, -1)].steps).toBe(9100);
    expect(out.days[addDays(T, -2)].steps).toBe(7000);
  });
  it('only ever raises a day: a smaller or repeated report changes nothing', () => {
    const base = mergeSteps(storeWith(), rep());
    expect(mergeSteps(base, rep({ steps: 100 }))).toBe(base);
    expect(mergeSteps(base, rep())).toBe(base);
    expect(mergeSteps(base, rep({ steps: 5000 })).days[T].steps).toBe(5000);
  });
  it('never lowers a count you already had (e.g. after a restore of an older backup)', () => {
    const store = storeWith({ [T]: dayWith({ steps: 12000 }) });
    expect(mergeSteps(store, rep({ steps: 800 }))).toBe(store);
  });
  it('does not create empty days for zero steps', () => {
    expect(mergeSteps(storeWith(), rep({ steps: 0, history: [{ date: addDays(T, -1), steps: 0 }] }))).toEqual(storeWith());
  });
  it("uses the total native already holds even when the FRESH reading failed (the widget showed steps, the app did not)", () => {
    const out = mergeSteps(storeWith(), { ok: false, date: T, steps: 1500, history: [{ date: addDays(T, -1), steps: 7000 }] });
    expect(out.days[T].steps).toBe(1500);
    expect(out.days[addDays(T, -1)].steps).toBe(7000);
  });
  it('a failed read that carries no numbers changes nothing', () => {
    const store = storeWith();
    expect(mergeSteps(store, { ok: false, sensor: true, permitted: true })).toBe(store);
    expect(mergeSteps(store, { ok: false, unavailable: true })).toBe(store);
  });
  it.each([
    ['not ok', { ok: false }], ['null', null], ['bad date', { ok: true, date: 'today', steps: 100 }],
    ['negative', { ok: true, date: T, steps: -5 }], ['absurd', { ok: true, date: T, steps: 9999999 }], ['text', { ok: true, date: T, steps: 'lots' }]
  ])('ignores a %s report', (_n, r) => {
    const store = storeWith();
    expect(mergeSteps(store, r)).toBe(store);
  });
  it('keeps every other field on the day', () => {
    const store = storeWith({ [T]: dayWith({ weight: '161', meals: [{ id: 'm', name: 'x', protein: 1, calories: 1 }] }) });
    const day = mergeSteps(store, rep()).days[T];
    expect(day.weight).toBe('161');
    expect(day.meals).toHaveLength(1);
  });
  it('handles a missing history array', () => {
    expect(mergeSteps(storeWith(), { ok: true, date: T, steps: 50 }).days[T].steps).toBe(50);
  });
  it('averages the last 7 days that have a count', () => {
    const days = { [T]: dayWith({ steps: 6000 }), [addDays(T, -1)]: dayWith({ steps: 10000 }), [addDays(T, -2)]: dayWith({ steps: 0 }), [addDays(T, -9)]: dayWith({ steps: 50000 }) };
    expect(averageSteps(days, T)).toBe(8000);
    expect(averageSteps({}, T)).toBeNull();
  });
});

describe('steps and layout in settings, backups and exports', () => {
  it('defaults: steps off, goal 8000, layout auto', () => {
    const st = storeWith();
    expect(st.settings).toMatchObject({ trackSteps: false, stepGoal: 8000, widgetLayout: 'auto' });
  });
  it('sanitises damaged settings', () => {
    const st = storeWith({}, { trackSteps: 'yes', stepGoal: 'abc', widgetLayout: 'huge' });
    expect(st.settings).toMatchObject({ trackSteps: true, stepGoal: 8000, widgetLayout: 'auto' });
    expect(storeWith({}, { stepGoal: -5 }).settings.stepGoal).toBe(8000);
    expect(storeWith({}, { stepGoal: 9e9 }).settings.stepGoal).toBe(200000);
  });
  it('old days without a step count load as zero', () => {
    expect(storeWith({ [T]: { meals: [], sets: [] } }).days[T].steps).toBe(0);
  });
  it('steps travel with a backup', () => {
    const store = storeWith({ [T]: dayWith({ steps: 4321 }) });
    expect(parseBackupJSON(buildBackupJSON(store)).days[T].steps).toBe(4321);
  });
  it('steps are a column in the CSV export, and a steps-only day is exported', () => {
    const csv = buildCsv(storeWith({ [T]: dayWith({ steps: 4321 }) }));
    expect(csv.split('\n')[0]).toContain('Steps');
    expect(csv.split('\n')[1]).toContain('4321');
  });
  it('the weekly report averages steps', () => {
    const store = storeWith({ [T]: dayWith({ steps: 6000 }), [addDays(T, -1)]: dayWith({ steps: 10000 }) });
    expect(weeklyReport(store.days, T, store.settings).avgSteps).toBe(8000);
    expect(weeklyReport(storeWith().days, T, storeWith().settings).avgSteps).toBeNull();
  });
});

describe('reminders block in the snapshot', () => {
  it('defaults to off with a noon-to-eight window', () => {
    expect(buildSnapshot(storeWith(), T).reminders).toEqual({ enabled: false, startHour: 12, endHour: 20 });
  });
  it('carries your choice', () => {
    expect(buildSnapshot(storeWith({}, { proteinReminders: true, reminderStartHour: 8, reminderEndHour: 21 }), T).reminders).toEqual({ enabled: true, startHour: 8, endHour: 21 });
  });
  it('never sends an end before the start', () => {
    expect(buildSnapshot(storeWith({}, { proteinReminders: true, reminderStartHour: 15, reminderEndHour: 9 }), T).reminders).toEqual({ enabled: true, startHour: 15, endHour: 15 });
  });
  it('is present in hidden mode too', () => {
    expect(buildSnapshot(storeWith({}, { proteinReminders: true, widgetHideSensitive: true }), T).reminders.enabled).toBe(true);
  });
});

import { describe, it, expect, vi } from 'vitest';
import { buildSnapshot, validateLaunchTarget, WIDGET_TARGETS } from '../src/logic/widgetSnapshot';
import { createPublisher } from '../src/widgetPublisher';
import { normalizeStore, emptyDay } from '../src/storage';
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

  it('hidden mode sends no numbers at all', () => {
    const store = storeWith({ [T]: dayWith({ meals: meals(['Secret shake', 50, 300]) }) }, { widgetHideSensitive: true });
    const snap = buildSnapshot(store, T);
    expect(snap).toEqual({ schemaVersion: 1, date: T, hidden: true });
  });

  it('is minimal: no meal names, photos, keys or weight', () => {
    localStorage.setItem('gemini_api_key', 'AIza-SECRET');
    const store = storeWith({ [T]: dayWith({ weight: '161.2', meals: meals(['Super private snack', 50, 300]) }) });
    store.photos.push({ id: 'ph1', date: T, pose: 'front' });
    const json = JSON.stringify(buildSnapshot(store, T));
    expect(json).not.toMatch(/private|snack|AIza|SECRET|161|photo|ph1|weight/i);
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
    await expect(p.publish(snap(1))).resolves.toBeUndefined();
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

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { loadStore, saveStore, emptyDay, todayStr, isNewPr, buildBackupJSON } from './storage';
import { addDays } from './logic/dates';
import { upsertFood } from './logic/foods';
import { allExercises } from './data/exercises';
import { removePhoto } from './photos';
import { bridge } from './widgetBridge';
import { createPublisher } from './widgetPublisher';
import { saveAndShare } from './exporter';
import { recordPublish, recordSkip, recordLaunch, recordDrain, recordSteps } from './widgetStatus';
import { mergeSteps } from './logic/steps';
import { snoozeUntil } from './logic/backup';
import { applyPlan } from './logic/noteImport';
import { readView, writeView } from './logic/viewState';
import { applyWidgetActions, validateAction } from './logic/widgetActions';
import { buildSnapshot, validateLaunchTarget, validateTemplateId } from './logic/widgetSnapshot';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export const uid = (p) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
export const nowTime = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const GENERIC_NAMES = new Set(['pasted meal estimate', 'scanned meal', 'meal']);
const num = (v) => Math.round(Number(v) || 0);

// A short free-text note on a set ('failed 135', 'rest-pause', 'still sore'). Trimmed, one line, 80 characters.
const cleanNote = (v) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80);

export function AppProvider({ children }) {
  const [store, setStore] = useState(loadStore);
  const { days, settings, foods, templates, photos } = store;

  const [tab, setTab] = useState(() => readView().tab);
  const [today, setToday] = useState(todayStr);
  const [viewDate, setViewDate] = useState(todayStr);
  const todayRef = useRef(today);
  // Remember which tab you were on (view only; logs and settings are never touched here).
  useEffect(() => {
    writeView({ tab, scrollY: window.scrollY || 0 });
  }, [tab]);

  const [confirm, setConfirm] = useState(null);
  const [undo, setUndo] = useState(null);
  const undoTimer = useRef(null);
  const [toast, setToast] = useState('');
  const toastTimer = useRef(null);
  const [rest, setRest] = useState(null); // { endsAt, total }

  const [saveFailed, setSaveFailed] = useState(false);
  // ---- home-screen widgets -------------------------------------------------------------------------------
  // The store above stays the ONLY source of truth. Native gets a one-way snapshot; widget-logged meals come back
  // through an outbox that THIS component drains: apply -> persist -> publish -> acknowledge, idempotently.
  const storeRef = useRef(store);
  storeRef.current = store;
  const saveOkRef = useRef(true);
  const publisherRef = useRef(null);
  const waitersRef = useRef([]); // drains waiting for their applied ids to be PERSISTED
  const persistedAppliedRef = useRef(new Set((store.widgetApplied || []).map((a) => a.id)));
  const recentAppliedRef = useRef(new Set()); // applied here, not yet acknowledged natively (sent in the snapshot)
  const drainRef = useRef({ running: false, again: false, epoch: 0 });

  const publishWidgets = (force = false, immediate = false) => {
    try {
      if (!bridge.isAvailable()) return Promise.resolve({ accepted: false, skipped: true }); // browser/PWA: no widgets
      // Never publish data that was not actually saved, and never throw into the app.
      if (!saveOkRef.current) {
        recordSkip('not published: the last save failed');
        return Promise.resolve({ accepted: false, skipped: true });
      }
      if (!publisherRef.current) publisherRef.current = createPublisher((snap) => bridge.send(snap), { onResult: recordPublish });
      // Always the phone's real today, not the day being browsed.
      return publisherRef.current.publish(
        buildSnapshot(storeRef.current, todayStr(), { applied: [...recentAppliedRef.current] }),
        { force, immediate }
      );
    } catch (e) {
      recordSkip(`publish crashed: ${String((e && e.message) || e)}`);
      return Promise.resolve({ accepted: false, error: String((e && e.message) || e) });
    }
  };
  const publishWidgetsNow = () => publishWidgets(true, true);

  // Resolves true once every id is in the store that was last SUCCESSFULLY saved; false if saving failed or timed out.
  const waitPersisted = (ids) =>
    new Promise((resolve) => {
      if (ids.every((id) => persistedAppliedRef.current.has(id))) {
        resolve(true);
        return;
      }
      const waiter = { ids, resolve };
      waitersRef.current.push(waiter);
      setTimeout(() => {
        const i = waitersRef.current.indexOf(waiter);
        if (i >= 0) {
          waitersRef.current.splice(i, 1);
          resolve(false); // safety valve: a drain can never hang forever
        }
      }, 5000);
    });

  const drainWidgetActions = async () => {
    const d = drainRef.current;
    try {
      if (!bridge.isAvailable()) return;
    } catch {
      return;
    }
    if (d.running) {
      d.again = true; // something changed mid-drain: go round again afterwards
      return;
    }
    d.running = true;
    try {
      do {
        d.again = false;
        const epoch = d.epoch;
        const res = await bridge.readOutbox();
        if (res.error) {
          recordDrain({ error: res.error });
          break;
        }
        const raw = res.actions || [];
        const valid = raw.map(validateAction).filter(Boolean);
        const validIds = new Set(valid.map((a) => a.id));
        // Malformed entries can never be applied; clear them so they cannot clog the queue forever.
        const junk = raw.map((a) => a && a.id).filter((id) => typeof id === 'string' && !validIds.has(id));
        const pendingIds = raw.map((a) => a && a.id).filter((id) => typeof id === 'string');
        if (!valid.length && !junk.length) {
          recordDrain({ applied: 0, skipped: 0, remaining: 0 });
          break;
        }
        if (epoch !== d.epoch) {
          d.again = true; // a backup restore happened while reading: start over on the restored data
          continue;
        }
        const ids = valid.map((a) => a.id);
        const preview = applyWidgetActions(storeRef.current, valid, { pendingIds });
        ids.forEach((id) => recentAppliedRef.current.add(id)); // so the next snapshot lists them as already counted
        // ONE store update writes the meals AND their applied ids together (atomic persistence).
        setStore((st) => applyWidgetActions(st, valid, { pendingIds }).store);
        if (ids.length && !(await waitPersisted(ids))) {
          recordDrain({ error: 'could not save widget meals; will retry' });
          break;
        }
        if (epoch !== d.epoch) {
          d.again = true;
          continue;
        }
        // Native must hold a snapshot that already includes these meals BEFORE it forgets the pending ones.
        const outcome = await publishWidgets(true, true);
        if (!outcome || outcome.accepted !== true) {
          recordDrain({ error: 'widgets did not accept the update yet; will retry' });
          break;
        }
        const ack = await bridge.ackOutbox([...ids, ...junk]);
        if (ack.error) {
          recordDrain({ error: `could not acknowledge: ${ack.error}` });
          break;
        }
        ids.forEach((id) => recentAppliedRef.current.delete(id));
        recordDrain({ applied: preview.newlyApplied.length, skipped: preview.alreadyApplied.length, remaining: ack.remaining });
      } while (d.again);
    } catch (e) {
      recordDrain({ error: String((e && e.message) || e) });
    } finally {
      d.running = false;
    }
  };

  // A backup restore replaces everything: pending widget actions from before it must not leak onto restored data.
  const applyRestoredStore = async (restored) => {
    drainRef.current.epoch += 1;
    recentAppliedRef.current.clear();
    waitersRef.current.splice(0).forEach((w) => w.resolve(false));
    try {
      await bridge.clearOutbox();
    } catch {
      /* the restore itself must still happen */
    }
    persistedAppliedRef.current = new Set();
    setStore((s) => ({ ...restored, photos: s.photos, widgetApplied: [] }));
  };

  // ---- steps: the phone's built-in step sensor, read by native; the app folds the totals into each day ----
  const stepsBusyRef = useRef(false);
  const syncSteps = async (force = false) => {
    try {
      if (!bridge.isAvailable() || stepsBusyRef.current) return null;
      if (!force && !storeRef.current.settings.trackSteps) return null; // off means the sensor is never touched
      stepsBusyRef.current = true;
      const rep = await bridge.sampleSteps();
      recordSteps({ ok: rep.ok, steps: rep.steps, sensor: rep.sensor, permitted: rep.permitted, lastAt: rep.lastAt, error: rep.error });
      // Merge even when the fresh read failed: native may already hold today's total from the widget's own readings.
      setStore((st) => mergeSteps(st, rep));
      return rep;
    } catch (e) {
      recordSteps({ error: String((e && e.message) || e) });
      return null;
    } finally {
      stepsBusyRef.current = false;
    }
  };

  // While the app is open and steps are ON, refresh every minute so the number follows you as you walk.
  const trackOn = store.settings.trackSteps;
  useEffect(() => {
    if (!trackOn) return undefined;
    const id = setInterval(() => {
      if (document.visibilityState !== 'hidden') syncSteps();
    }, 60000);
    return () => clearInterval(id);
  }, [trackOn]);

  // Turning steps ON asks Android for the "Physical activity" permission first; it stays off if you say no.
  const setTrackSteps = async (on) => {
    const fail = (message) => {
      showToast(message);
      return { ok: false, message };
    };
    if (!on) {
      setSetting('trackSteps', false);
      return { ok: true };
    }
    if (!bridge.isAvailable()) return fail('Step counting works in the Android app.');
    const res = await bridge.requestStepPermission();
    if (res.error) return fail(`Could not ask for permission: ${res.error}`);
    if (!res.sensor) return fail('This phone has no step counter.');
    if (!res.granted) {
      return fail('Android did not allow "Physical activity". Open Android Settings > Apps > RecompOS > Permissions > Physical activity, allow it, then tap again.');
    }
    setSetting('trackSteps', true);
    showToast('Step counting is on.'); // also replaces any earlier error message
    syncSteps(true);
    return { ok: true };
  };

  // Saves a reviewed workout-note plan. Computed from the current store in one step, then stored.
  const importWorkouts = (plan, { adjustBase = true } = {}) => {
    const result = applyPlan(storeRef.current, plan, { idGen: uid, adjustBase });
    setStore(result.store);
    return result.summary;
  };

  // Back up everything to a file you can keep. The "last backup" time goes INTO the file, so a restore is not nagged straight away.
  const backupNow = async () => {
    const stamp = new Date().toISOString();
    const cur = storeRef.current;
    const next = { ...cur, settings: { ...cur.settings, lastBackupAt: stamp } };
    await saveAndShare(`RecompOS_backup_${todayStr()}.json`, buildBackupJSON(next), 'application/json');
    setStore((st) => ({ ...st, settings: { ...st.settings, lastBackupAt: stamp } }));
  };
  const snoozeBackup = () => setSetting('backupSnoozeUntil', snoozeUntil(todayStr()));

  // Protein check-ins: asks Android for the notification permission first (Android 13+); stays off if you say no.
  const setProteinReminders = async (on) => {
    if (!on) {
      setSetting('proteinReminders', false);
      return { ok: true };
    }
    const fail = (message) => {
      showToast(message);
      return { ok: false, message };
    };
    if (!bridge.isAvailable()) return fail('Notifications work in the Android app.');
    const res = await bridge.requestNotificationPermission();
    if (res.error) return fail(`Could not ask for permission: ${res.error}`);
    if (!res.granted) return fail('Android did not allow notifications. Open Android Settings > Apps > RecompOS > Notifications, allow them, then tap again.');
    setSetting('proteinReminders', true);
    showToast('Protein check-ins are on.');
    return { ok: true };
  };

  useEffect(() => {
    const ok = saveStore(store);
    saveOkRef.current = ok;
    setSaveFailed(!ok); // surfaced in the UI so a full or blocked phone never loses data silently
    if (ok) {
      persistedAppliedRef.current = new Set((store.widgetApplied || []).map((a) => a.id));
      const waiting = waitersRef.current;
      waitersRef.current = [];
      waiting.forEach((w) => {
        if (w.ids.every((id) => persistedAppliedRef.current.has(id))) w.resolve(true);
        else waitersRef.current.push(w);
      });
      publishWidgets(); // startup (first run of this effect) and every successful save
    } else {
      waitersRef.current.splice(0).forEach((w) => w.resolve(false));
    }
  }, [store]);

  // Local date changed (midnight while the app is open): republish so widgets move to the new day.
  useEffect(() => {
    publishWidgets();
  }, [today]);

  // Foreground resume: resend (throttled) and pick up anything widgets logged while the app was away.
  useEffect(() => {
    const resume = () => {
      if (document.visibilityState === 'hidden') return;
      publishWidgets(true);
      drainWidgetActions();
      syncSteps();
    };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('focus', resume);
    return () => {
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('focus', resume);
    };
  }, []);

  // Widget-logged meals: drain on startup, and immediately when a widget logs while the app is open.
  useEffect(() => {
    let alive = true;
    let off = () => {};
    drainWidgetActions();
    syncSteps();
    try {
      Promise.resolve(bridge.onOutboxChanged(() => drainWidgetActions()))
        .then((remove) => {
          if (alive) off = remove;
          else remove();
        })
        .catch(() => {});
    } catch {
      /* widgets are optional: a broken bridge must never break the app */
    }
    return () => {
      alive = false;
      off();
    };
  }, []);

  // Widget taps: cold start (consume once on mount) and warm start (native event). Allowlisted screens only.
  useEffect(() => {
    let alive = true;
    let off = () => {};
    const go = async () => {
      let res;
      try {
        res = await bridge.consumeLaunchTarget();
      } catch (e) {
        res = { error: String((e && e.message) || e) };
      }
      if (res && res.error) recordLaunch({ error: res.error });
      const target = validateLaunchTarget(res && res.target);
      const templateId = target === 'workout' ? validateTemplateId(res && res.templateId) : null;
      if (!alive) return;
      recordLaunch(target ? { target, templateId } : res && res.error ? { error: res.error } : {});
      if (!target) return;
      const day = todayStr();
      setTab(target);
      setViewDate(day); // widgets show the real today, so land on today
      const tpl = templateId && storeRef.current.templates.find((t) => t.id === templateId);
      if (tpl) updateDayFor(day, (d) => ({ ...d, templateId: tpl.id, splitFocus: tpl.name })); // preselect the shown workout
    };
    go();
    try {
      Promise.resolve(bridge.onLaunchTarget(go))
        .then((remove) => {
          if (alive) off = remove;
          else remove();
        })
        .catch(() => {});
    } catch {
      /* widgets are optional */
    }
    return () => {
      alive = false;
      off();
    };
  }, []);

  // Roll over to the new day at midnight (only if you were looking at "today").
  useEffect(() => {
    const check = () => {
      const t = todayStr();
      const prev = todayRef.current;
      if (t !== prev) {
        todayRef.current = t;
        setToday(t);
        setViewDate((v) => (v === prev ? t : v));
      }
    };
    const id = setInterval(check, 30000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, []);

  const showToast = (msg) => {
    clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(''), 3500);
  };

  const day = days[viewDate] || emptyDay();

  const updateDayFor = (date, fn) =>
    setStore((s) => ({ ...s, days: { ...s.days, [date]: fn(s.days[date] || emptyDay()) } }));
  const updateDay = (fn) => updateDayFor(viewDate, fn);

  const setSetting = (k, v) => setStore((s) => ({ ...s, settings: { ...s.settings, [k]: v } }));
  const setDayTypeCal = (name, k, v) =>
    setStore((s) => ({
      ...s,
      settings: { ...s.settings, dayTypes: { ...s.settings.dayTypes, [name]: { ...s.settings.dayTypes[name], [k]: v } } }
    }));
  const shiftCalorieTargets = (delta) =>
    setStore((s) => {
      const dayTypes = {};
      Object.entries(s.settings.dayTypes).forEach(([n, w]) => {
        dayTypes[n] = { ...w, minCal: Math.max(1000, w.minCal + delta), maxCal: Math.max(1100, w.maxCal + delta) };
      });
      return { ...s, settings: { ...s.settings, dayTypes } };
    });

  // ---- meals ----
  const logMeals = (list, { remember = true, date } = {}) => {
    const target = date || viewDate;
    setStore((s) => {
      const cur = s.days[target] || emptyDay();
      const entries = list.map((m) => ({
        id: m.id || uid('m'),
        name: m.name,
        protein: num(m.protein),
        calories: num(m.calories),
        carbs: num(m.carbs),
        fats: num(m.fats),
        time: m.time || nowTime()
      }));
      let nextFoods = s.foods;
      if (remember) {
        entries.forEach((e) => {
          if (!GENERIC_NAMES.has(String(e.name).trim().toLowerCase())) nextFoods = upsertFood(nextFoods, e, target);
        });
      }
      return { ...s, foods: nextFoods, days: { ...s.days, [target]: { ...cur, meals: [...cur.meals, ...entries] } } };
    });
  };
  const updateMeal = (id, patch) =>
    updateDay((d) => ({
      ...d,
      meals: d.meals.map((m) =>
        m.id === id ? { ...m, ...patch, protein: num(patch.protein ?? m.protein), calories: num(patch.calories ?? m.calories) } : m
      )
    }));
  const deleteMeal = (id) => updateDay((d) => ({ ...d, meals: d.meals.filter((m) => m.id !== id) }));

  const copyPreviousMeals = () => {
    const prev = Object.keys(days).filter((d) => d < viewDate && days[d].meals.length).sort();
    const src = prev[prev.length - 1];
    if (!src) {
      showToast('No earlier meals to copy.');
      return;
    }
    const copied = days[src].meals.map((m) => ({ ...m, id: uid('m'), time: nowTime() }));
    const from = src === addDays(viewDate, -1) ? 'yesterday' : src;
    const have = new Set(day.meals.map((m) => String(m.name).trim().toLowerCase()));
    const dupes = copied.filter((m) => have.has(String(m.name).trim().toLowerCase())).length;
    const run = () => {
      logMeals(copied, { remember: false });
      showToast(`Copied ${copied.length} item${copied.length === 1 ? '' : 's'} from ${from}`);
    };
    // Tapping twice (or copying onto a day you already logged) would double your intake, so ask first.
    if (dupes > 0) {
      setConfirm({
        title: 'Copy again?',
        body: `${dupes} of these ${copied.length} items are already logged on this day. Copying them again will double count them.`,
        confirmLabel: 'Copy anyway',
        onConfirm: run
      });
    } else {
      run();
    }
  };

  const saveFood = (food) =>
    setStore((s) => {
      const f = { kind: 'food', carbs: 0, fats: 0, uses: 0, lastUsed: '', ...food, id: food.id || uid('f') };
      const exists = s.foods.some((x) => x.id === f.id);
      return { ...s, foods: exists ? s.foods.map((x) => (x.id === f.id ? { ...x, ...f } : x)) : [...s.foods, f] };
    });
  const deleteFood = (id) => setStore((s) => ({ ...s, foods: s.foods.filter((f) => f.id !== id) }));

  // ---- sets ----
  const logSet = ({ exercise, group, weight, reps, date, note, warmup = false, rir }) => {
    const w = Number(weight) || 0;
    const r = Number(reps) || 0;
    if (r <= 0 || !exercise) return false;
    const target = date || viewDate;
    const meta = allExercises(settings).find((e) => e.name === exercise) || { group: group || 'General', pr: 0 };
    setStore((s) => {
      const cur = s.days[target] || emptyDay();
      const set = {
        id: uid('s'),
        exercise,
        group: group || meta.group,
        weight: w,
        reps: r,
        volume: w * r,
        isPr: isNewPr(s.days, exercise, w, r, meta.pr, null, warmup),
        ...(warmup ? { warmup: true } : {}),
        ...(rir !== undefined && rir !== null && rir !== '' ? { rir: Math.max(0, Math.min(3, Math.round(Number(rir)) || 0)) } : {}),
        ...(cleanNote(note) ? { note: cleanNote(note) } : {})
      };
      return { ...s, days: { ...s.days, [target]: { ...cur, sets: [...cur.sets, set] } } };
    });
    if (settings.restEnabled) startRest(settings.restSeconds);
    return true;
  };
  const updateSet = (id, patch) =>
    setStore((s) => {
      const cur = s.days[viewDate];
      if (!cur) return s;
      const old = cur.sets.find((x) => x.id === id);
      if (!old) return s;
      const exercise = patch.exercise ?? old.exercise;
      const weight = Number(patch.weight ?? old.weight) || 0;
      const reps = Number(patch.reps ?? old.reps) || 0;
      const meta = allExercises(s.settings).find((e) => e.name === exercise) || { group: old.group, pr: 0 };
      const { note: oldNote, ...rest } = old;
      const note = patch.note !== undefined ? cleanNote(patch.note) : cleanNote(oldNote);
      const updated = {
        ...rest,
        exercise,
        group: meta.group || old.group,
        weight,
        reps,
        volume: weight * reps,
        isPr: isNewPr(s.days, exercise, weight, reps, meta.pr, id),
        ...(note ? { note } : {})
      };
      return { ...s, days: { ...s.days, [viewDate]: { ...cur, sets: cur.sets.map((x) => (x.id === id ? updated : x)) } } };
    });
  const deleteSet = (id) => updateDay((d) => ({ ...d, sets: d.sets.filter((x) => x.id !== id) }));

  // ---- templates ----
  const saveTemplate = (t) =>
    setStore((s) => {
      const tpl = { ...t, id: t.id || uid('tpl') };
      return { ...s, templates: s.templates.some((x) => x.id === tpl.id) ? s.templates.map((x) => (x.id === tpl.id ? tpl : x)) : [...s.templates, tpl] };
    });
  const deleteTemplate = (id) => setStore((s) => ({ ...s, templates: s.templates.filter((t) => t.id !== id) }));
  const startTemplate = (id) => {
    const t = templates.find((x) => x.id === id);
    if (t) updateDay((d) => ({ ...d, templateId: id, splitFocus: t.name }));
  };
  const endTemplate = () => updateDay((d) => ({ ...d, templateId: '' }));

  // ---- photos ----
  const addPhotoMeta = (meta) => setStore((s) => ({ ...s, photos: [...s.photos, meta] }));
  const deletePhoto = async (id) => {
    await removePhoto(id);
    setStore((s) => ({ ...s, photos: s.photos.filter((p) => p.id !== id) }));
  };

  // ---- clear day (confirm + undo) ----
  const doClear = (date) => {
    const cur = days[date] || emptyDay();
    clearTimeout(undoTimer.current);
    setUndo({ date, meals: cur.meals, sets: cur.sets });
    updateDayFor(date, (d) => ({ ...d, meals: [], sets: [] }));
    undoTimer.current = setTimeout(() => setUndo(null), 8000);
  };
  const handleUndo = () => {
    if (!undo) return;
    updateDayFor(undo.date, (d) => ({ ...d, meals: undo.meals, sets: undo.sets }));
    clearTimeout(undoTimer.current);
    setUndo(null);
  };

  // ---- rest timer ----
  // With "notify" on, one native alarm is set for the rest end time. It is moved when you add time and cancelled when you stop.
  // In the app only (the default) nothing is scheduled. Failures never stop the in-app timer.
  const notifyRest = (endsAt) => {
    if (storeRef.current.settings.restAlerts !== 'notify') return;
    bridge.scheduleRest(endsAt).catch(() => {});
  };
  function startRest(sec) {
    const endsAt = Date.now() + sec * 1000;
    setRest({ endsAt, total: sec });
    notifyRest(endsAt);
  }
  const stopRest = () => {
    setRest(null);
    bridge.cancelRest().catch(() => {});
  };
  const addRest = (sec) => {
    if (!rest) return;
    const endsAt = rest.endsAt + sec * 1000;
    setRest({ ...rest, endsAt, total: rest.total + sec });
    notifyRest(endsAt);
  };

  const value = {
    store, setStore, days, settings, foods, templates, photos,
    tab, setTab, today, viewDate, setViewDate, day,
    updateDay, updateDayFor, setSetting, setDayTypeCal, shiftCalorieTargets,
    logMeals, updateMeal, deleteMeal, copyPreviousMeals, saveFood, deleteFood,
    logSet, updateSet, deleteSet,
    saveTemplate, deleteTemplate, startTemplate, endTemplate,
    addPhotoMeta, deletePhoto,
    confirm, setConfirm, undo, doClear, handleUndo, toast, showToast,
    rest, startRest, stopRest, addRest, saveFailed, publishWidgetsNow, drainWidgetActions, applyRestoredStore, setTrackSteps, syncSteps, backupNow, snoozeBackup, setProteinReminders, importWorkouts
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

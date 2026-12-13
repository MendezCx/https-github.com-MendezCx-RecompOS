import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { loadStore, saveStore, emptyDay, todayStr, isNewPr } from './storage';
import { addDays } from './logic/dates';
import { upsertFood } from './logic/foods';
import { allExercises } from './data/exercises';
import { removePhoto } from './photos';
import { bridge } from './widgetBridge';
import { createPublisher } from './widgetPublisher';
import { recordPublish, recordSkip, recordLaunch } from './widgetStatus';
import { buildSnapshot, validateLaunchTarget } from './logic/widgetSnapshot';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export const uid = (p) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
export const nowTime = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const GENERIC_NAMES = new Set(['pasted meal estimate', 'scanned meal', 'meal']);
const num = (v) => Math.round(Number(v) || 0);

export function AppProvider({ children }) {
  const [store, setStore] = useState(loadStore);
  const { days, settings, foods, templates, photos } = store;

  const [tab, setTab] = useState('dashboard');
  const [today, setToday] = useState(todayStr);
  const [viewDate, setViewDate] = useState(todayStr);
  const todayRef = useRef(today);

  const [confirm, setConfirm] = useState(null);
  const [undo, setUndo] = useState(null);
  const undoTimer = useRef(null);
  const [toast, setToast] = useState('');
  const toastTimer = useRef(null);
  const [rest, setRest] = useState(null); // { endsAt, total }

  const [saveFailed, setSaveFailed] = useState(false);
  // ---- home-screen widgets (one-way snapshot; the store above stays the only source of truth) ----
  const storeRef = useRef(store);
  storeRef.current = store;
  const saveOkRef = useRef(true);
  const publisherRef = useRef(null);
  const publishWidgets = (force = false, immediate = false) => {
    try {
      if (!bridge.isAvailable()) return; // browser/PWA: widgets do not exist
      // Never publish data that was not actually saved, and never throw into the app.
      if (!saveOkRef.current) {
        recordSkip('not published: the last save failed');
        return;
      }
      if (!publisherRef.current) publisherRef.current = createPublisher((snap) => bridge.send(snap), { onResult: recordPublish });
      // Always the phone's real today, not the day being browsed.
      publisherRef.current.publish(buildSnapshot(storeRef.current, todayStr()), { force, immediate });
    } catch (e) {
      recordSkip(`publish crashed: ${String((e && e.message) || e)}`);
    }
  };
  const publishWidgetsNow = () => publishWidgets(true, true);

  useEffect(() => {
    const ok = saveStore(store);
    saveOkRef.current = ok;
    setSaveFailed(!ok); // surfaced in the UI so a full or blocked phone never loses data silently
    if (ok) publishWidgets(); // startup (first run of this effect) and every successful save
  }, [store]);

  // Local date changed (midnight while the app is open): republish so widgets move to the new day.
  useEffect(() => {
    publishWidgets();
  }, [today]);

  // Foreground resume: resend (throttled) in case native missed something while we were away.
  useEffect(() => {
    const resume = () => {
      if (document.visibilityState !== 'hidden') publishWidgets(true);
    };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('focus', resume);
    return () => {
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('focus', resume);
    };
  }, []);

  // Widget taps: cold start (consume once on mount) and warm start (native event). Allowlisted screens only.
  useEffect(() => {
    let alive = true;
    let off = () => {};
    const go = async () => {
      const res = await bridge.consumeLaunchTarget();
      if (res && res.error) recordLaunch({ error: res.error });
      const target = validateLaunchTarget(res && res.target);
      if (!alive) return;
      recordLaunch(target ? { target } : res && res.error ? { error: res.error } : {});
      if (!target) return;
      setTab(target);
      setViewDate(todayStr()); // widgets show the real today, so land on today
    };
    go();
    bridge.onLaunchTarget(go).then((remove) => {
      if (alive) off = remove;
      else remove();
    });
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
  const logSet = ({ exercise, group, weight, reps, date }) => {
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
        isPr: isNewPr(s.days, exercise, w, r, meta.pr)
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
      const updated = {
        ...old,
        exercise,
        group: meta.group || old.group,
        weight,
        reps,
        volume: weight * reps,
        isPr: isNewPr(s.days, exercise, weight, reps, meta.pr, id)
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
  function startRest(sec) {
    setRest({ endsAt: Date.now() + sec * 1000, total: sec });
  }
  const stopRest = () => setRest(null);
  const addRest = (sec) => setRest((r) => (r ? { ...r, endsAt: r.endsAt + sec * 1000, total: r.total + sec } : r));

  const value = {
    store, setStore, days, settings, foods, templates, photos,
    tab, setTab, today, viewDate, setViewDate, day,
    updateDay, updateDayFor, setSetting, setDayTypeCal, shiftCalorieTargets,
    logMeals, updateMeal, deleteMeal, copyPreviousMeals, saveFood, deleteFood,
    logSet, updateSet, deleteSet,
    saveTemplate, deleteTemplate, startTemplate, endTemplate,
    addPhotoMeta, deletePhoto,
    confirm, setConfirm, undo, doClear, handleUndo, toast, showToast,
    rest, startRest, stopRest, addRest, saveFailed, publishWidgetsNow
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

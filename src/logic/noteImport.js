import { emptyDay } from '../storage';
import { isNewPr } from './pr';
import { EXERCISE_LIBRARY, MUSCLE_GROUPS } from '../data/exercises';
import { exerciseKey, matchExercise } from './noteParser';

// Turns what noteParser read into (1) a PLAN the person reviews and edits, and (2) the saved sets. Nothing here touches storage
// until applyPlan is given a store and returns a NEW one.

export const MAX_ALIASES = 400;
const cleanNote = (v) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80);

export function buildPlan(parsed, { library, aliases, store }) {
  return {
    days: parsed.days.map((d, i) => {
      const existing = (store.days[d.date]?.sets || []).length;
      return {
        key: `d${i}`,
        date: d.date,
        dateGuessed: d.dateGuessed,
        twoADay: d.twoADay,
        include: true,
        existing,
        mode: existing ? 'skip' : 'add',
        cardio: d.cardio,
        exercises: d.exercises.map((e, j) => {
          const m = matchExercise(e.name, library, aliases);
          return {
            key: `d${i}e${j}`,
            heading: e.name,
            status: m.status,
            confirmed: m.status === 'exact' || m.status === 'alias',
            target: m.name,
            group: m.group,
            isNew: m.status === 'new',
            note: e.note,
            failedAsNote: true,
            failed: e.failed,
            timed: e.timed,
            sets: e.sets.map((s, k) => ({ key: `d${i}e${j}s${k}`, weight: s.weight, reps: s.reps, note: s.note, flag: s.bar === 'assumed' ? 'bar' : s.approx ? 'approx' : '' }))
          };
        })
      };
    }),
    unreadable: parsed.unreadable
  };
}

export const activeDays = (plan) => plan.days.filter((d) => d.include && !(d.existing && d.mode === 'skip'));

export function planTotals(plan) {
  const days = activeDays(plan);
  const sets = days.reduce((a, d) => a + d.exercises.reduce((b, e) => b + e.sets.length, 0), 0);
  const volume = days.reduce((a, d) => a + d.exercises.reduce((b, e) => b + e.sets.reduce((c, s) => c + (Number(s.weight) || 0) * (Number(s.reps) || 0), 0), 0), 0);
  const newNames = new Set();
  days.forEach((d) => d.exercises.forEach((e) => e.isNew && e.sets.length && newNames.add(e.target.trim().toLowerCase())));
  return { days: days.length, sets, volume, newExercises: newNames.size };
}

// Things that must be fixed before Save is allowed.
export function planProblems(plan) {
  const out = [];
  activeDays(plan).forEach((d) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) out.push(`A day has no valid date`);
    d.exercises.forEach((e) => {
      if (!e.target.trim()) out.push(`"${e.heading}" needs a name`);
      if (e.isNew && e.sets.length && !MUSCLE_GROUPS.includes(e.group)) out.push(`Pick a muscle group for "${e.target || e.heading}"`);
      e.sets.forEach((s, i) => {
        const w = Number(s.weight);
        const r = Number(s.reps);
        if (!(w >= 0) || !(r >= 1) || !Number.isFinite(w) || !Number.isFinite(r)) out.push(`"${e.target || e.heading}" set ${i + 1} needs a weight and at least 1 rep`);
      });
    });
  });
  return [...new Set(out)];
}

const inferSplit = (groups) => {
  const parts = [];
  if (groups.has('Chest') || groups.has('Shoulders')) parts.push('Push');
  if (groups.has('Back')) parts.push('Pull');
  if (groups.has('Legs')) parts.push('Legs');
  return parts.join(' + ');
};

const failedText = (failed) => {
  const byWeight = {};
  failed.forEach((f) => (byWeight[f.weight] = (byWeight[f.weight] || 0) + 1));
  return Object.entries(byWeight).map(([w, n]) => `failed ${w}${n > 1 ? ` x${n}` : ''}`).join(', ');
};

/**
 * @returns {{store:object, summary:object}} a new store with the imported sets, plus a summary for the "done" screen.
 * `adjustBase` lowers your "starting totals" by exactly what is imported for days those totals already cover, so lifetime numbers
 * do not change (otherwise importing history would count it twice).
 */
export function applyPlan(store, plan, { idGen, adjustBase = true }) {
  const settings = store.settings;
  const library = [...EXERCISE_LIBRARY, ...(settings.customExercises || [])];
  const libByName = new Map(library.map((e) => [e.name.toLowerCase(), e]));
  const customs = [...(settings.customExercises || [])];
  const aliases = { ...(settings.noteAliases || {}) };
  const base = { baseVol: Number(settings.baseVol) || 0, baseSets: Number(settings.baseSets) || 0, baseSessions: Number(settings.baseSessions) || 0, baseTwoADay: Number(settings.baseTwoADay) || 0 };
  const through = settings.baseThroughDate || '';
  let days = { ...store.days };
  const summary = { days: 0, sets: 0, volume: 0, newExercises: [], remembered: 0, failedNotes: 0, skippedDays: plan.days.length - activeDays(plan).length, notSaved: { timed: 0, cardio: 0 } };

  for (const day of [...activeDays(plan)].sort((a, b) => (a.date < b.date ? -1 : 1))) {
    const before = days[day.date] || emptyDay();
    const hadSets = before.sets.length > 0;
    const working = { ...days, [day.date]: { ...before, sets: [...before.sets] } };
    const added = [];
    for (const ex of day.exercises) {
      summary.notSaved.timed += ex.timed.length;
      if (!ex.sets.length) continue;
      let name = ex.target.trim();
      let group = ex.group;
      const known = libByName.get(name.toLowerCase());
      if (known) {
        name = known.name;
        group = known.group;
      } else {
        customs.push({ name, group });
        libByName.set(name.toLowerCase(), { name, group });
        summary.newExercises.push(name);
      }
      const key = exerciseKey(ex.heading);
      if (key && (ex.status !== 'exact' || name !== ex.heading) && aliases[key] !== name && Object.keys(aliases).length < MAX_ALIASES) {
        aliases[key] = name;
        summary.remembered++;
      }
      // Days your starting totals already cover are compared only with each other (the old single-set baseline came from that same history).
      const baseline = through && day.date <= through ? 0 : (known && known.pr) || 0;
      const made = ex.sets.map((s, i) => {
        const weight = Number(s.weight);
        const reps = Number(s.reps);
        const note = cleanNote(i === 0 && ex.note && !s.note ? ex.note : s.note);
        return { id: idGen('s'), exercise: name, group, weight, reps, volume: weight * reps, ...(note ? { note } : {}) };
      });
      if (ex.failedAsNote && ex.failed.length) {
        const last = made[made.length - 1];
        const text = failedText(ex.failed);
        last.note = cleanNote(last.note ? `${last.note}; ${text}` : text);
        summary.failedNotes++;
      }
      for (const s of made) {
        s.isPr = isNewPr(working, name, s.weight, s.reps, baseline);
        working[day.date].sets.push(s);
        added.push(s);
      }
    }
    summary.notSaved.cardio += day.cardio.length;
    days = working;
    const cur = days[day.date];
    const groups = new Set(cur.sets.map((s) => s.group));
    days[day.date] = {
      ...cur,
      dayType: day.twoADay ? 'Two-a-Day' : hadSets ? cur.dayType : 'Single Session',
      splitFocus: cur.splitFocus || inferSplit(groups)
    };
    const vol = added.reduce((a, s) => a + s.volume, 0);
    summary.days++;
    summary.sets += added.length;
    summary.volume += vol;
    if (adjustBase && through && day.date <= through && added.length) {
      base.baseVol = Math.max(0, base.baseVol - vol);
      base.baseSets = Math.max(0, base.baseSets - added.length);
      if (!hadSets) {
        base.baseSessions = Math.max(0, base.baseSessions - 1);
        if (day.twoADay) base.baseTwoADay = Math.max(0, base.baseTwoADay - 1);
      }
    }
  }
  return { store: { ...store, days, settings: { ...settings, ...base, customExercises: customs, noteAliases: aliases } }, summary };
}

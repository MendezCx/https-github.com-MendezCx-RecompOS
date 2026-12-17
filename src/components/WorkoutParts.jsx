import React, { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Trash2, Trophy } from 'lucide-react';
import { Btn, Card, Modal, NumField, inputCls, Empty } from './ui';
import { LineChart } from './charts';
import { useApp } from '../state';
import { allExercises, MUSCLE_GROUPS } from '../data/exercises';
import { lastSession, suggestNext, bestScoreByDate } from '../logic/progression';
import { platesPerSide } from '../logic/plates';
import { buildPicker, togglePin } from '../logic/exercisePicker';
import { bestSet } from '../logic/pr';
import { readinessFor } from '../logic/readiness';
import { shortDate } from '../logic/dates';

export const lastSummary = (last) => last.sets.map((s) => `${s.weight}×${s.reps}`).join(' · ');

// ---------- One exercise from a template (Hevy-style) ----------
export function ExerciseCard({ spec, onEditSet }) {
  const { day, days, viewDate, settings, logSet } = useApp();
  const logged = day.sets.filter((s) => s.exercise === spec.exercise);
  const last = useMemo(() => lastSession(days, spec.exercise, viewDate), [days, spec.exercise, viewDate]);
  const readiness = useMemo(() => readinessFor({ sleep: day.sleep, soreness: day.soreness, group: spec.group }), [day.sleep, day.soreness, spec.group]);
  const sug = useMemo(() => suggestNext(last, spec, settings.increment, readiness), [last, spec, settings.increment, readiness]);
  const planned = spec.sets;
  const idx = logged.length;
  const prevSet = last ? last.sets[Math.min(idx, last.sets.length - 1)] : null;

  const initial = () => {
    const tail = logged[logged.length - 1];
    if (tail) return { w: tail.weight, r: tail.reps };
    if (sug) return { w: sug.weight, r: sug.reps };
    return { w: prevSet?.weight ?? '', r: '' };
  };
  const [draft, setDraft] = useState(initial);
  useEffect(() => {
    setDraft(initial());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logged.length, sug?.weight, sug?.reps]);

  const log = () => {
    if (logSet({ exercise: spec.exercise, group: spec.group, weight: draft.w, reps: draft.r })) {
      /* draft resets via effect */
    }
  };

  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3.5 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-sm font-semibold text-white">{spec.exercise}</div>
          <div className="text-[11px] text-zinc-500">
            {spec.group} • target {spec.sets}×{spec.repMin}–{spec.repMax}
          </div>
          {(() => {
            const b = bestSet(days, spec.exercise);
            return b ? <div className="text-[11px] text-amber-300/90">🏆 Best: {b.weight} × {b.reps} <span className="text-zinc-600">({shortDate(b.date)})</span></div> : null;
          })()}
        </div>
        <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${logged.length >= planned ? 'bg-emerald-500/20 text-emerald-300' : 'bg-zinc-800 text-zinc-400'}`}>
          {logged.length}/{planned} sets
        </span>
      </div>

      {last ? (
        <div className="text-[11px] text-zinc-400">
          Last ({shortDate(last.date)}): <span className="text-zinc-200">{lastSummary(last)}</span>
        </div>
      ) : (
        <div className="text-[11px] text-zinc-500">First time. No history yet, so pick a weight you can control.</div>
      )}
      {sug && (
        <div className={`rounded-lg px-2.5 py-1.5 text-[11px] ${sug.progress ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30' : 'bg-zinc-950 text-zinc-300 border border-zinc-800'}`}>
          {sug.progress ? '↑ ' : '→ '}
          {sug.reason}
        </div>
      )}

      {logged.map((s, i) => (
        <button key={s.id} type="button" onClick={() => onEditSet(s)} className="w-full flex items-center justify-between rounded-lg bg-zinc-950 px-2.5 py-1.5 text-xs text-left">
          <span className="text-zinc-200">
            <span className="mr-2 font-mono text-zinc-500">#{i + 1}</span>
            {s.weight} lb × {s.reps}
            {s.note && <span className="ml-2 italic text-zinc-500">&ldquo;{s.note}&rdquo;</span>}
            {s.isPr && (
              <span className="ml-2 inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                <Trophy className="h-2.5 w-2.5" /> PR
              </span>
            )}
          </span>
          <Pencil className="h-3 w-3 text-zinc-600" />
        </button>
      ))}

      <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
        <label className="text-[10px] text-zinc-500">
          {logged.length >= planned ? 'Extra set' : `Set ${idx + 1}`}
          {prevSet ? ` (prev ${prevSet.weight}×${prevSet.reps})` : ''}
          <input type="number" step="2.5" aria-label={`${spec.exercise} weight`} placeholder="lbs" value={draft.w} onChange={(e) => setDraft({ ...draft, w: e.target.value })} className={`${inputCls} mt-0.5`} />
        </label>
        <label className="text-[10px] text-zinc-500">
          Reps
          <input type="number" aria-label={`${spec.exercise} reps`} placeholder="reps" value={draft.r} onChange={(e) => setDraft({ ...draft, r: e.target.value })} className={`${inputCls} mt-0.5`} />
        </label>
        <Btn variant="primary" aria-label={`Log set for ${spec.exercise}`} onClick={log} className="h-[34px]">
          Log set
        </Btn>
      </div>
    </div>
  );
}

// ---------- Free log (any exercise) ----------
// The exercise picker for the quick log: search, pinned, most used, and muscle groups that collapse.
export function ExercisePicker({ exercises, days, today, pinned, value, onChange, onTogglePin }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState({});
  const picker = useMemo(() => buildPicker({ exercises, days, today, pinned, query }), [exercises, days, today, pinned, query]);
  const row = (e) => (
    <div key={e.name} className="flex items-center gap-2">
      <button type="button" onClick={() => { onChange(e.name); setOpen(false); setQuery(''); }} className={`flex-1 rounded-lg px-2.5 py-2 text-left text-xs ${e.name === value ? 'bg-emerald-500/15 text-emerald-200' : 'text-zinc-200 hover:bg-zinc-800'}`}>
        {e.name} <span className="text-zinc-500">({e.group})</span>
      </button>
      <button type="button" aria-label={`${pinned.includes(e.name) ? 'Unpin' : 'Pin'} ${e.name}`} onClick={() => onTogglePin(e.name)} className={`px-1.5 text-sm ${pinned.includes(e.name) ? 'text-amber-300' : 'text-zinc-600 hover:text-zinc-400'}`}>
        {pinned.includes(e.name) ? '★' : '☆'}
      </button>
    </div>
  );
  return (
    <div className="space-y-1.5">
      <button type="button" aria-label="Exercise" aria-expanded={open} onClick={() => setOpen(!open)} className={`${inputCls} flex items-center justify-between text-left`}>
        <span>{value}</span>
        <span className="text-zinc-500">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950 p-2">
          <input aria-label="Search exercises" placeholder="Search, e.g. row or leg" value={query} onChange={(e) => setQuery(e.target.value)} className={inputCls} />
          {picker.results && (picker.results.length ? <div className="space-y-0.5">{picker.results.map(row)}</div> : <p className="px-1 text-[11px] text-zinc-500">No exercise matches &ldquo;{query}&rdquo;. Add it below as a new exercise.</p>)}
          {!picker.results && (
            <>
              {picker.pinned.length > 0 && <Section title="Pinned">{picker.pinned.map(row)}</Section>}
              {picker.mostUsed.length > 0 && <Section title="Most used (60 days)">{picker.mostUsed.map(row)}</Section>}
              {picker.groups.map((g) => {
                const isOpen = !!openGroups[g.group];
                return (
                  <div key={g.group} className="space-y-0.5">
                    <button type="button" aria-expanded={isOpen} onClick={() => setOpenGroups({ ...openGroups, [g.group]: !isOpen })} className="flex w-full items-center justify-between px-1 py-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                      <span>{g.group}</span>
                      <span className="text-zinc-600">{g.items.length} {isOpen ? '▴' : '▾'}</span>
                    </button>
                    {isOpen && <div className="space-y-0.5 pl-1">{g.items.map(row)}</div>}
                  </div>
                );
              })}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div className="space-y-0.5">
      <div className="px-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">{title}</div>
      {children}
    </div>
  );
}

export function FreeLog({ onEditSet }) {
  const { day, days, viewDate, settings, templates, logSet, setSetting } = useApp();
  const exercises = allExercises(settings);
  const [ex, setEx] = useState(exercises[0].name);
  const [w, setW] = useState('');
  const [r, setR] = useState('');
  const [note, setNote] = useState('');
  const [warmup, setWarmup] = useState(false);
  const [rir, setRir] = useState('');
  const [adding, setAdding] = useState(false);
  const [newEx, setNewEx] = useState({ name: '', group: MUSCLE_GROUPS[0] });

  const spec = useMemo(() => {
    for (const t of templates) {
      const f = t.exercises.find((e) => e.exercise === ex);
      if (f) return f;
    }
    return { sets: 3, repMin: 8, repMax: 12 };
  }, [templates, ex]);
  const last = useMemo(() => lastSession(days, ex, viewDate), [days, ex, viewDate]);
  const readiness = useMemo(() => readinessFor({ sleep: day.sleep, soreness: day.soreness, group: spec.group }), [day.sleep, day.soreness, spec.group]);
  const sug = useMemo(() => suggestNext(last, spec, settings.increment, readiness), [last, spec, settings.increment, readiness]);

  useEffect(() => {
    setW(sug ? String(sug.weight) : last ? String(last.sets[0].weight) : '');
    setR(sug ? String(sug.reps) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ex, sug?.weight, sug?.reps]);

  const meta = exercises.find((e) => e.name === ex);
  return (
    <Card title="Quick log (any exercise)" right={<span className="text-xs font-semibold text-emerald-400">{day.sets.length} sets today</span>}>
      <ExercisePicker exercises={exercises} days={days} today={viewDate} pinned={settings.pinnedExercises || []} value={ex} onChange={setEx} onTogglePin={(name) => setSetting('pinnedExercises', togglePin(settings.pinnedExercises || [], name, new Set(exercises.map((e) => e.name))))} />
      {last && (
        <div className="text-[11px] text-zinc-400">
          Last ({shortDate(last.date)}): <span className="text-zinc-200">{lastSummary(last)}</span>
          {sug && <span className="block text-emerald-300/90">{sug.progress ? '↑ ' : '→ '}{sug.reason}</span>}
        </div>
      )}
      <form
        className="grid grid-cols-[1fr_1fr_auto] gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (logSet({ exercise: ex, group: meta?.group, weight: w, reps: r, note, warmup, rir })) {
            setR('');
            setNote('');
            setWarmup(false);
            setRir('');
          }
        }}
      >
        <input type="number" step="2.5" placeholder="Weight (lbs)" aria-label="Weight (lbs)" value={w} onChange={(e) => setW(e.target.value)} className={inputCls} />
        <input type="number" placeholder="Reps" aria-label="Reps" value={r} onChange={(e) => setR(e.target.value)} className={inputCls} />
        <Btn type="submit" variant="primary">
          <Plus className="h-4 w-4" /> Add Set
        </Btn>
        <label className="flex items-center gap-2 text-[11px] text-zinc-300">
          <input type="checkbox" aria-label="Warm-up set" checked={warmup} onChange={(e) => setWarmup(e.target.checked)} className="accent-emerald-500" />
          Warm-up (not counted for PRs or suggestions)
        </label>
        <select aria-label="Reps in reserve" value={rir} onChange={(e) => setRir(e.target.value)} className={inputCls}>
          <option value="">RIR (optional)</option>
          <option value="0">0 (failure)</option>
          <option value="1">1</option>
          <option value="2">2</option>
          <option value="3">3+</option>
        </select>
        <input aria-label="New set note" maxLength={80} placeholder="Note (optional): failed 135, rest-pause..." value={note} onChange={(e) => setNote(e.target.value)} className={`${inputCls} col-span-3`} />
      </form>
      <button type="button" className="text-[11px] text-zinc-400 underline underline-offset-2" onClick={() => setAdding(!adding)}>
        {adding ? 'Cancel' : '+ Add a custom exercise'}
      </button>
      {adding && (
        <div className="grid grid-cols-[1fr_auto_auto] gap-2">
          <input aria-label="New exercise name" placeholder="Exercise name" value={newEx.name} onChange={(e) => setNewEx({ ...newEx, name: e.target.value })} className={inputCls} />
          <select aria-label="New exercise muscle group" value={newEx.group} onChange={(e) => setNewEx({ ...newEx, group: e.target.value })} className={inputCls}>
            {MUSCLE_GROUPS.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
          <Btn
            variant="outline"
            onClick={() => {
              const name = newEx.name.trim();
              if (!name || exercises.some((e) => e.name.toLowerCase() === name.toLowerCase())) return;
              setSetting('customExercises', [...(settings.customExercises || []), { name, group: newEx.group }]);
              setEx(name);
              setNewEx({ name: '', group: MUSCLE_GROUPS[0] });
              setAdding(false);
            }}
          >
            Add
          </Btn>
        </div>
      )}
    </Card>
  );
}

// ---------- Plate calculator ----------
export function PlateCalc() {
  const { settings, setSetting } = useApp();
  const [target, setTarget] = useState('');
  const [bar, setBar] = useState(settings.barWeight || 45);
  const [plateText, setPlateText] = useState(settings.plates.join(', '));
  const res = platesPerSide(target, Number(bar), settings.plates);
  const savePlates = (text) => {
    setPlateText(text);
    const list = text.split(',').map((x) => Number(x.trim())).filter((n) => Number.isFinite(n) && n > 0);
    if (list.length) setSetting('plates', [...new Set(list)]);
  };
  return (
    <Card title="Plate calculator">
      <div className="grid grid-cols-2 gap-2">
        <NumField label="Target weight (lbs)" step="2.5" value={target} onChange={setTarget} placeholder="e.g. 185" />
        <label className="text-[11px] text-zinc-400 block">
          Bar
          <select aria-label="Bar weight" value={bar} onChange={(e) => setBar(Number(e.target.value))} className={`${inputCls} mt-1`}>
            <option value={45}>45 lb bar</option>
            <option value={35}>35 lb bar</option>
            <option value={25}>25 lb bar</option>
            <option value={15}>15 lb bar</option>
          </select>
        </label>
      </div>
      <label className="text-[11px] text-zinc-400 block">
        Plates you have (lb, comma separated)
        <input aria-label="Plate sizes" value={plateText} onChange={(e) => savePlates(e.target.value)} className={`${inputCls} mt-1`} />
      </label>
      {Number(target) > 0 &&
        (res.belowBar ? (
          <p className="text-xs text-amber-300">That is lighter than the bar.</p>
        ) : (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5" aria-label="Plates per side">
              {res.perSide.length === 0 ? (
                <span className="text-xs text-zinc-300">Just the bar.</span>
              ) : (
                res.perSide.map((p) => (
                  <span key={p.plate} className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-xs font-semibold text-emerald-200">
                    {p.count} × {p.plate}
                  </span>
                ))
              )}
              <span className="text-[11px] text-zinc-500">per side</span>
            </div>
            {!res.ok && <p className="text-[11px] text-amber-300">Closest you can load is {res.loaded} lb ({res.remainder} lb short with your plates).</p>}
          </div>
        ))}
    </Card>
  );
}

// ---------- Strength chart ----------
export function StrengthChart() {
  const { days, settings } = useApp();
  const trained = useMemo(() => {
    const set = new Set();
    Object.values(days).forEach((d) => d.sets.forEach((s) => set.add(s.exercise)));
    return allExercises(settings).filter((e) => set.has(e.name)).map((e) => e.name);
  }, [days, settings]);
  const [ex, setEx] = useState('');
  const sel = ex && trained.includes(ex) ? ex : trained[0];
  const pts = useMemo(() => (sel ? bestScoreByDate(days, sel) : []), [days, sel]);
  return (
    <Card title="Strength progress (est. 1RM)">
      {trained.length === 0 ? (
        <Empty>Log some sets and each lift gets its own progress chart.</Empty>
      ) : (
        <>
          <select aria-label="Chart exercise" value={sel} onChange={(e) => setEx(e.target.value)} className={inputCls}>
            {trained.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
          <LineChart series={[{ name: sel, color: '#34d399', dots: true, points: pts }]} unit="lb" emptyText="Train this lift on a second day to see a line." />
          {pts.length > 0 && (
            <p className="text-[11px] text-zinc-400">
              Best day: <span className="text-zinc-200">{Math.max(...pts.map((p) => p.y))} lb</span>
              {pts.length > 1 && <> • change since first: <span className="text-zinc-200">{(pts[pts.length - 1].y - pts[0].y).toFixed(1)} lb</span></>}
            </p>
          )}
        </>
      )}
    </Card>
  );
}

// ---------- Template editor ----------
export function TemplateManager({ onClose }) {
  const { templates, settings, saveTemplate, deleteTemplate, setConfirm } = useApp();
  const [editing, setEditing] = useState(null);
  const exercises = allExercises(settings);

  if (!editing) {
    return (
      <Modal title="Workout templates" onClose={onClose}>
        <div className="space-y-2">
          {templates.map((t) => (
            <button key={t.id} type="button" onClick={() => setEditing(JSON.parse(JSON.stringify(t)))} className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-left hover:border-zinc-700">
              <div className="text-sm font-medium text-white">{t.name}</div>
              <div className="text-[11px] text-zinc-500">{t.exercises.length} exercises</div>
            </button>
          ))}
        </div>
        <Btn variant="outline" className="w-full" onClick={() => setEditing({ name: 'New workout', exercises: [] })}>
          <Plus className="h-3.5 w-3.5" /> New template
        </Btn>
      </Modal>
    );
  }

  const setEx = (i, k, v) => setEditing({ ...editing, exercises: editing.exercises.map((e, j) => (j === i ? { ...e, [k]: v } : e)) });
  return (
    <Modal title={editing.id ? 'Edit template' : 'New template'} onClose={onClose}>
      <input aria-label="Template name" className={inputCls} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
      {editing.exercises.map((e, i) => (
        <div key={i} className="space-y-1.5 border-b border-zinc-800 pb-2">
          <div className="flex gap-2">
            <select
              aria-label="Template exercise"
              className={inputCls}
              value={e.exercise}
              onChange={(ev) => {
                const meta = exercises.find((x) => x.name === ev.target.value);
                setEditing({ ...editing, exercises: editing.exercises.map((x, j) => (j === i ? { ...x, exercise: ev.target.value, group: meta?.group || x.group } : x)) });
              }}
            >
              {exercises.map((x) => (
                <option key={x.name}>{x.name}</option>
              ))}
            </select>
            <button type="button" aria-label="Remove exercise" onClick={() => setEditing({ ...editing, exercises: editing.exercises.filter((_, j) => j !== i) })} className="text-zinc-500 hover:text-rose-400">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <NumField label="Sets" value={e.sets} onChange={(v) => setEx(i, 'sets', v)} />
            <NumField label="Min reps" value={e.repMin} onChange={(v) => setEx(i, 'repMin', v)} />
            <NumField label="Max reps" value={e.repMax} onChange={(v) => setEx(i, 'repMax', v)} />
          </div>
        </div>
      ))}
      <Btn
        variant="outline"
        className="w-full"
        onClick={() => setEditing({ ...editing, exercises: [...editing.exercises, { exercise: exercises[0].name, group: exercises[0].group, sets: 3, repMin: 8, repMax: 12 }] })}
      >
        <Plus className="h-3.5 w-3.5" /> Add exercise
      </Btn>
      <div className="flex gap-2">
        <Btn
          variant="primary"
          className="flex-1"
          disabled={!editing.name.trim()}
          onClick={() => {
            saveTemplate({ ...editing, name: editing.name.trim() });
            setEditing(null);
          }}
        >
          Save template
        </Btn>
        {editing.id && (
          <Btn
            variant="danger"
            onClick={() =>
              setConfirm({
                title: `Delete ${editing.name}?`,
                body: 'Your logged sets stay. Only the template is removed.',
                confirmLabel: 'Delete',
                onConfirm: () => {
                  deleteTemplate(editing.id);
                  setEditing(null);
                }
              })
            }
          >
            Delete
          </Btn>
        )}
        <Btn onClick={() => setEditing(null)}>Back</Btn>
      </div>
    </Modal>
  );
}

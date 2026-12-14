import React, { useMemo, useState } from 'react';
import { FileUp, Trash2 } from 'lucide-react';
import { Btn, Modal, inputCls } from './ui';
import { GeminiKey } from './NutritionPanels';
import { useApp } from '../state';
import { allExercises, MUSCLE_GROUPS } from '../data/exercises';
import { getKey, transcribeNote } from '../gemini';
import { guessGroup, joinTranscripts, parseNote } from '../logic/noteParser';
import { activeDays, buildPlan, planProblems, planTotals } from '../logic/noteImport';

const MAX_BYTES = 8 * 1024 * 1024;
const NEW = '__new__';
const titleCase = (s) => s.replace(/\s+/g, ' ').trim().replace(/\b([a-z])([a-z]*)/gi, (_m, a, b) => a.toUpperCase() + b.toLowerCase());

const fileToBase64 = (file) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    r.readAsDataURL(file);
  });

export function NoteImportCard() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <h3 className="text-xs font-bold uppercase tracking-wide text-zinc-400">Import from a note</h3>
        <p className="text-[11px] leading-relaxed text-zinc-500">
          Wrote your workout in a notes app? Paste it, or upload a screenshot, PDF or text file. You check everything before it is saved.
        </p>
        <Btn variant="outline" className="w-full py-2.5" onClick={() => setOpen(true)}>
          <FileUp className="h-4 w-4" /> Import workouts from a note
        </Btn>
      </div>
      {open && <NoteImportModal onClose={() => setOpen(false)} />}
    </>
  );
}

export function NoteImportModal({ onClose }) {
  const { store, settings, today, importWorkouts } = useApp();
  const [step, setStep] = useState('input'); // input -> review -> done
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState(null);
  const [adjustBase, setAdjustBase] = useState(true);
  const [summary, setSummary] = useState(null);
  const library = useMemo(() => allExercises(settings), [settings]);

  // ---------------- step 1: get the words
  const readFiles = async (fileList) => {
    const files = [...fileList];
    if (!files.length) return;
    const texts = [];
    setBusy(true);
    setError('');
    try {
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        setStatus(`Reading file ${i + 1} of ${files.length}...`);
        if (f.type.startsWith('text/') || /\.txt$/i.test(f.name)) {
          texts.push(await f.text());
          continue;
        }
        const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
        if (!isPdf && !f.type.startsWith('image/')) throw new Error(`${f.name} is not a screenshot, PDF or text file.`);
        if (f.size > MAX_BYTES) throw new Error(`${f.name} is too large (8 MB is the most).`);
        if (!getKey()) throw new Error('Add your Gemini API key first. It is needed to read screenshots and PDFs.');
        texts.push(await transcribeNote(await fileToBase64(f), isPdf ? 'application/pdf' : f.type || 'image/jpeg'));
      }
    } catch (e) {
      setError(e.message || 'Could not read that file.');
    } finally {
      if (texts.length) setText((prev) => joinTranscripts([prev, ...texts]));
      setStatus('');
      setBusy(false);
    }
  };

  // ---------------- step 2: read it
  const readText = () => {
    setError('');
    const parsed = parseNote(text, { today });
    if (!parsed.days.length) {
      setError('I could not find any sets. A set looks like "135lb x 8". Check the text above and try again.');
      return;
    }
    setPlan(buildPlan(parsed, { library, aliases: settings.noteAliases || {}, store }));
    setStep('review');
  };

  // ---------------- plan editing
  const patchDay = (dk, patch) => setPlan((p) => ({ ...p, days: p.days.map((d) => (d.key === dk ? { ...d, ...patch } : d)) }));
  const patchEx = (dk, ek, patch) =>
    setPlan((p) => ({ ...p, days: p.days.map((d) => (d.key !== dk ? d : { ...d, exercises: d.exercises.map((e) => (e.key === ek ? { ...e, ...patch } : e)) })) }));
  const patchSet = (dk, ek, sk, patch) =>
    setPlan((p) => ({
      ...p,
      days: p.days.map((d) =>
        d.key !== dk ? d : { ...d, exercises: d.exercises.map((e) => (e.key !== ek ? e : { ...e, sets: e.sets.map((s) => (s.key === sk ? { ...s, ...patch } : s)) })) }
      )
    }));
  const removeSet = (dk, ek, sk) =>
    setPlan((p) => ({
      ...p,
      days: p.days.map((d) => (d.key !== dk ? d : { ...d, exercises: d.exercises.map((e) => (e.key !== ek ? e : { ...e, sets: e.sets.filter((s) => s.key !== sk) })) }))
    }));
  const chooseTarget = (dk, e, value) => {
    if (value === NEW) {
      const name = titleCase(e.heading);
      patchEx(dk, e.key, { isNew: true, target: name, group: guessGroup(e.heading), confirmed: true });
      return;
    }
    const known = library.find((x) => x.name === value);
    patchEx(dk, e.key, { isNew: false, target: value, group: known ? known.group : e.group, confirmed: true });
  };

  const totals = plan ? planTotals(plan) : null;
  const problems = plan ? planProblems(plan) : [];
  const needsBase = plan ? activeDays(plan).some((d) => settings.baseThroughDate && d.date <= settings.baseThroughDate) : false;

  const save = () => {
    const result = importWorkouts(plan, { adjustBase: needsBase && adjustBase });
    setSummary(result);
    setStep('done');
  };

  // ================================================================ screens
  if (step === 'done') {
    return (
      <Modal title="Workouts saved" onClose={onClose}>
        <div className="space-y-2 text-xs text-zinc-300">
          <p>
            Saved <b className="text-emerald-300">{summary.sets} sets</b> across {summary.days} {summary.days === 1 ? 'day' : 'days'} ({Math.round(summary.volume).toLocaleString()} lb).
          </p>
          {summary.newExercises.length > 0 && <p>Added {summary.newExercises.length} new {summary.newExercises.length === 1 ? 'exercise' : 'exercises'}: {summary.newExercises.join(', ')}.</p>}
          {summary.remembered > 0 && <p>Remembered {summary.remembered} spelling{summary.remembered === 1 ? '' : 's'}, so next time they match on their own.</p>}
          {summary.skippedDays > 0 && <p>Left {summary.skippedDays} {summary.skippedDays === 1 ? 'day' : 'days'} alone.</p>}
          {(summary.notSaved.timed > 0 || summary.notSaved.cardio > 0) && (
            <p className="text-zinc-500">Not saved (there is no timed or cardio log yet): {summary.notSaved.timed} timed holds, {summary.notSaved.cardio} cardio lines.</p>
          )}
        </div>
        <Btn variant="primary" className="w-full" onClick={onClose}>
          Done
        </Btn>
      </Modal>
    );
  }

  if (step === 'review') {
    return (
      <Modal title="Check your workout" onClose={onClose}>
        <p className="text-[11px] leading-relaxed text-zinc-400">
          {plan.days.length} {plan.days.length === 1 ? 'day' : 'days'} found. Fix anything that is off. Nothing is saved until you tap Save.
        </p>
        {plan.days.map((d, di) => (
          <div key={d.key} className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
            <div className="flex items-center gap-2">
              <input type="checkbox" aria-label={`Import day ${di + 1}`} checked={d.include} onChange={(e) => patchDay(d.key, { include: e.target.checked })} className="accent-emerald-500" />
              <input type="date" aria-label={`Date for day ${di + 1}`} value={d.date} onChange={(e) => patchDay(d.key, { date: e.target.value })} className="flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-xs text-white" />
              {d.twoADay && <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">two-a-day</span>}
            </div>
            {d.dateGuessed && <p className="text-[11px] text-amber-300">No date was found in the note, so this uses today. Change it if it was another day.</p>}
            {d.existing > 0 && (
              <label className="block text-[11px] text-amber-300">
                This day already has {d.existing} sets in the app.
                <select aria-label={`What to do with ${d.date}`} value={d.mode} onChange={(e) => patchDay(d.key, { mode: e.target.value })} className={`${inputCls} mt-1`}>
                  <option value="skip">Leave this day alone</option>
                  <option value="add">Add these sets as well</option>
                </select>
              </label>
            )}
            {d.include &&
              d.exercises.map((e) => (
                <div key={e.key} className="space-y-1.5 rounded-lg border border-zinc-800/70 bg-zinc-900/60 p-2">
                  <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-500">
                    <span className="truncate">Note says: &ldquo;{e.heading}&rdquo;</span>
                    {e.status === 'close' && !e.confirmed && <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-300">check this match</span>}
                    {e.status === 'new' && <span className="shrink-0 rounded bg-sky-500/15 px-1.5 py-0.5 font-semibold text-sky-300">not in your list</span>}
                  </div>
                  <select aria-label={`Exercise for ${e.heading}`} value={e.isNew ? NEW : e.target} onChange={(ev) => chooseTarget(d.key, e, ev.target.value)} className={inputCls}>
                    {library.map((x) => (
                      <option key={x.name} value={x.name}>
                        {x.name} ({x.group})
                      </option>
                    ))}
                    <option value={NEW}>+ New exercise...</option>
                  </select>
                  {e.isNew && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <input aria-label={`New exercise name for ${e.heading}`} value={e.target} onChange={(ev) => patchEx(d.key, e.key, { target: ev.target.value })} className={inputCls} />
                      <select aria-label={`Muscle group for ${e.heading}`} value={e.group || ''} onChange={(ev) => patchEx(d.key, e.key, { group: ev.target.value })} className={inputCls}>
                        <option value="">Pick a group...</option>
                        {MUSCLE_GROUPS.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {e.sets.map((s, k) => (
                    <div key={s.key} className="grid grid-cols-[3.5rem_3rem_1fr_auto] items-center gap-1.5">
                      <input type="number" step="0.5" aria-label={`${e.heading} set ${k + 1} weight`} value={s.weight} onChange={(ev) => patchSet(d.key, e.key, s.key, { weight: ev.target.value })} className={inputCls} />
                      <input type="number" aria-label={`${e.heading} set ${k + 1} reps`} value={s.reps} onChange={(ev) => patchSet(d.key, e.key, s.key, { reps: ev.target.value })} className={inputCls} />
                      <input aria-label={`${e.heading} set ${k + 1} note`} placeholder={s.flag === 'bar' ? 'bar weight assumed' : s.flag === 'approx' ? 'approximate' : 'note'} value={s.note} onChange={(ev) => patchSet(d.key, e.key, s.key, { note: ev.target.value })} className={inputCls} />
                      <button type="button" aria-label={`Remove ${e.heading} set ${k + 1}`} onClick={() => removeSet(d.key, e.key, s.key)} className="p-1 text-zinc-500 hover:text-rose-300">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {e.sets.some((s) => s.flag === 'bar') && <p className="text-[10px] text-amber-300/90">A set says &ldquo;Bar&rdquo; with no weight, so I used the usual bar weight. Edit it if yours is different.</p>}
                  {e.failed.length > 0 && (
                    <label className="flex items-center gap-2 text-[11px] text-zinc-400">
                      <input type="checkbox" aria-label={`Add failed attempts as a note for ${e.heading}`} checked={e.failedAsNote} onChange={(ev) => patchEx(d.key, e.key, { failedAsNote: ev.target.checked })} className="accent-emerald-500" />
                      {e.failed.length} failed attempt{e.failed.length === 1 ? '' : 's'} ({e.failed.map((f) => f.weight).join(', ')}): add as a note on the last set
                    </label>
                  )}
                  {e.timed.length > 0 && <p className="text-[10px] text-zinc-500">Timed holds not saved: {e.timed.map((t) => t.line).join(' | ')}</p>}
                </div>
              ))}
            {d.include && d.cardio.length > 0 && <p className="text-[10px] text-zinc-500">Cardio not saved (no cardio log yet): {d.cardio.join(' | ')}</p>}
          </div>
        ))}
        {plan.unreadable.length > 0 && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-100">
            <div className="font-semibold">I could not use {plan.unreadable.length} line{plan.unreadable.length === 1 ? '' : 's'}:</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {plan.unreadable.slice(0, 8).map((u, i) => (
                <li key={i}>
                  &ldquo;{u.line}&rdquo; ({u.reason})
                </li>
              ))}
            </ul>
          </div>
        )}
        {needsBase && (
          <label className="flex items-start gap-2 text-[11px] leading-relaxed text-zinc-300">
            <input type="checkbox" aria-label="Lower my starting totals" checked={adjustBase} onChange={(e) => setAdjustBase(e.target.checked)} className="mt-0.5 accent-emerald-500" />
            Some of these days are already counted in my starting totals. Lower my starting totals by what I import, so my lifetime numbers stay the same.
          </label>
        )}
        {problems.length > 0 && (
          <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-rose-300">
            {problems.slice(0, 5).map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <Btn variant="outline" className="py-2.5" onClick={() => setStep('input')}>
            Back
          </Btn>
          <Btn variant="primary" className="flex-1 py-2.5" disabled={problems.length > 0 || totals.sets === 0} onClick={save}>
            Save {totals.sets} sets{totals.volume ? ` (${Math.round(totals.volume).toLocaleString()} lb)` : ''}
          </Btn>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Import from a note" onClose={onClose}>
      <p className="text-[11px] leading-relaxed text-zinc-400">
        Paste your note, or choose screenshots, a PDF or a text file. Screenshots and PDFs are sent to Google Gemini only to copy the words; typed or pasted text never leaves your phone.
      </p>
      <textarea
        rows={9}
        aria-label="Workout note text"
        placeholder={'Bench Press\n45lb x 10\n135lb x 8\n...'}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className={`${inputCls} font-mono text-xs`}
      />
      <label className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs font-semibold text-zinc-300 hover:border-zinc-700">
        <FileUp className="h-4 w-4" /> Choose screenshots, PDF or text file
        <input
          type="file"
          multiple
          accept="image/*,application/pdf,.pdf,.txt,text/plain"
          aria-label="Choose screenshots, PDF or text files"
          className="hidden"
          disabled={busy}
          onChange={(e) => {
            const files = e.target.files;
            e.target.value = '';
            readFiles(files);
          }}
        />
      </label>
      <GeminiKey />
      {status && <p className="text-[12px] text-emerald-400">{status}</p>}
      {error && <p className="text-[12px] leading-relaxed text-rose-300">{error}</p>}
      {text.trim() && !busy && <p className="text-[11px] text-zinc-500">Check the words above and fix any slips (a screenshot can be misread) before you continue.</p>}
      <Btn variant="primary" className="w-full py-2.5" disabled={busy || !text.trim()} onClick={readText}>
        Read the workout
      </Btn>
    </Modal>
  );
}

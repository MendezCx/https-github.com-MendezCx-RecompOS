import React, { useMemo, useState } from 'react';
import { Pencil, Trophy } from 'lucide-react';
import { Btn, Card, Empty, inputCls } from '../components/ui';
import { useApp } from '../state';
import { dayStats } from '../derived';
import { ExerciseCard, FreeLog, PlateCalc, StrengthChart, TemplateManager } from '../components/WorkoutParts';
import { EditSetModal } from '../components/EditModals';
import { NoteImportCard } from '../components/NoteImport';

export default function Workout() {
  const app = useApp();
  const { day, templates, startTemplate, endTemplate, updateDay } = app;
  const st = dayStats(app);
  const [edit, setEdit] = useState(null);
  const [manage, setManage] = useState(false);
  const active = templates.find((t) => t.id === day.templateId);

  const muscle = useMemo(() => {
    const map = {};
    day.sets.forEach((s) => {
      if (!map[s.group]) map[s.group] = { sets: 0, vol: 0 };
      map[s.group].sets += 1;
      map[s.group].vol += s.volume;
    });
    return Object.entries(map);
  }, [day.sets]);

  return (
    <>
      <Card
        title="Workout"
        right={
          <button type="button" onClick={() => setManage(true)} className="text-[11px] text-zinc-400">
            Edit templates
          </button>
        }
      >
        <div className="flex flex-wrap gap-1.5">
          {templates.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => startTemplate(t.id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${day.templateId === t.id ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200' : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'}`}
            >
              {t.name}
            </button>
          ))}
        </div>
        <label className="block text-[11px] text-zinc-400">
          Session split
          <input type="text" value={day.splitFocus} onChange={(e) => updateDay((d) => ({ ...d, splitFocus: e.target.value }))} className={`${inputCls} mt-1`} />
        </label>
        {active ? (
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>
              <span className="font-semibold text-emerald-300">{active.name}</span> • {st.sessionSets} sets • {st.sessionVol.toLocaleString()} lbs
            </span>
            <button type="button" onClick={endTemplate} className="text-zinc-500 underline underline-offset-2">
              End
            </button>
          </div>
        ) : (
          <p className="text-[11px] text-zinc-500">Pick a template for guided sets, last-time numbers, and weight suggestions, or use Quick log below.</p>
        )}
      </Card>

      {active && active.exercises.map((spec) => <ExerciseCard key={spec.exercise} spec={spec} onEditSet={setEdit} />)}

      <FreeLog onEditSet={setEdit} />
      <NoteImportCard />
      <PlateCalc />

      {muscle.length > 0 && (
        <Card title="Session muscle breakdown">
          <div className="grid grid-cols-2 gap-2">
            {muscle.map(([g, s]) => (
              <div key={g} className="rounded-xl border border-zinc-800/80 bg-zinc-950 p-2.5 text-xs">
                <div className="text-zinc-400">{g}</div>
                <div className="mt-0.5 font-bold text-white">
                  {s.sets} sets • {s.vol.toLocaleString()} lb
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card title={`Today's sets (${day.sets.length})`}>
        {day.sets.length === 0 ? (
          <Empty>No sets logged yet.</Empty>
        ) : (
          <div className="divide-y divide-zinc-800/80">
            {day.sets.map((s, i) => (
              <div key={s.id} className="flex items-center justify-between gap-2 py-2.5">
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-medium text-zinc-100">
                    <span className="font-mono text-xs text-zinc-500">#{i + 1}</span>
                    {s.exercise}
                    {s.isPr && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                        <Trophy className="h-2.5 w-2.5" /> PR
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-zinc-400">
                    {s.weight} lbs × {s.reps} reps = <span className="font-semibold text-emerald-400">{s.volume.toLocaleString()} lbs</span>
                  </div>
                  {s.note && <div className="text-[11px] italic text-zinc-500">&ldquo;{s.note}&rdquo;</div>}
                </div>
                <button type="button" aria-label={`Edit set ${i + 1}`} onClick={() => setEdit(s)} className="p-1.5 text-zinc-500 hover:text-zinc-200">
                  <Pencil className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <StrengthChart />

      {edit && <EditSetModal set={edit} onClose={() => setEdit(null)} />}
      {manage && <TemplateManager onClose={() => setManage(false)} />}
    </>
  );
}

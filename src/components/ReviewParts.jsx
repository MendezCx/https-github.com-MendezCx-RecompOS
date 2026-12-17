import React, { useMemo } from 'react';
import { Card } from './ui';
import { useApp } from '../state';
import { allExercises } from '../data/exercises';
import { recompReview } from '../logic/recompReview';
import { correlations } from '../logic/correlations';

const TONE = {
  good: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100',
  warn: 'border-amber-500/40 bg-amber-500/10 text-amber-100',
  neutral: 'border-zinc-700 bg-zinc-950 text-zinc-200'
};
const COLOR = { good: 'text-emerald-300', up: 'text-emerald-300', down: 'text-emerald-300', warn: 'text-amber-300', low: 'text-amber-300', plain: 'text-zinc-300' };

// Which colour a signal gets. Weight is left neutral on purpose: whether a change is good depends on your goal.
const signalColor = (key, state) => {
  if (key === 'waist') return state === 'down' ? COLOR.good : state === 'up' ? COLOR.warn : COLOR.plain;
  if (key === 'strength') return state === 'up' ? COLOR.good : state === 'down' ? COLOR.warn : COLOR.plain;
  if (key === 'protein' || key === 'calories' || key === 'training') return state === 'good' ? COLOR.good : state === 'low' ? COLOR.warn : COLOR.plain;
  return COLOR.plain;
};

const ROWS = [
  ['weight', 'Weight trend'],
  ['waist', 'Waist'],
  ['strength', 'Strength'],
  ['protein', 'Protein'],
  ['calories', 'Calories'],
  ['training', 'Training']
];

export function RecompReviewCard() {
  const { days, today, settings } = useApp();
  const r = useMemo(() => recompReview(days, today, settings, allExercises(settings)), [days, today, settings]);
  return (
    <Card title="Recomposition review (last 4 weeks)" right={<span className="text-[10px] text-zinc-500">read-only</span>}>
      <div className={`space-y-1 rounded-xl border p-3 ${TONE[r.verdict.tone] || TONE.neutral}`}>
        <div className="text-sm font-semibold">{r.verdict.title}</div>
        <p className="text-xs leading-relaxed opacity-90">{r.verdict.detail}</p>
      </div>
      <p className="text-[11px] text-zinc-500">{r.completeness.note}</p>
      <div className="divide-y divide-zinc-800/70 rounded-xl border border-zinc-800">
        {ROWS.map(([key, label]) => (
          <div key={key} className="flex gap-3 px-3 py-2 text-xs">
            <span className="w-24 shrink-0 text-zinc-500">{label}</span>
            <span className={signalColor(key, r.signals[key].state)}>{r.signals[key].text}</span>
          </div>
        ))}
      </div>
      {r.next.length > 0 && (
        <div className="space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">Worth acting on</div>
          <ul className="list-disc space-y-1 pl-4 text-xs text-zinc-300">
            {r.next.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-[10px] text-zinc-600">It describes what your numbers show. It never changes your targets, and a few weeks of steady logging make it far more reliable.</p>
    </Card>
  );
}

export function CorrelationsCard() {
  const { days, today } = useApp();
  const c = useMemo(() => correlations(days, today), [days, today]);
  return (
    <Card title="Patterns in your data" right={<span className="text-[10px] text-zinc-500">{c.window.days} days</span>}>
      {!c.enough && <p className="text-xs text-zinc-400">{c.note}</p>}
      {c.enough && c.insights.length === 0 && <p className="text-xs text-zinc-400">Not enough contrast yet to show a pattern. Keep logging.</p>}
      <ul className="space-y-2">
        {c.insights.map((x) => (
          <li key={x.key} className="text-xs leading-relaxed text-zinc-300">{x.text}</li>
        ))}
      </ul>
      <p className="text-[10px] text-zinc-600">These show what happened together. They do not prove cause.</p>
    </Card>
  );
}

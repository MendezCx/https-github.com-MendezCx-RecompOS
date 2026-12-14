import React, { useMemo, useState } from 'react';
import { Card, Empty, inputCls } from './ui';
import { LineChart } from './charts';
import { useApp } from '../state';
import { addDays, shortDate } from '../logic/dates';
import { MUSCLE_GROUPS, allExercises } from '../data/exercises';
import { REP_BUCKETS, liftNames, liftSessions, liftTrend, prEvents, repRangeBests, stallInfo } from '../logic/lifts';
import { GUIDE_MAX, GUIDE_MIN, bandFor, compareMuscleWeeks, fmtSets } from '../logic/muscle';

const fmtSet = (w, r) => (w > 0 ? `${w} × ${r}` : `${r} reps`);

// ---------- Lift progress: records, rep-range bests, trend, stalls ----------
export function LiftProgressCard() {
  const { days, today } = useApp();
  const names = useMemo(() => liftNames(days), [days]);
  const [picked, setPicked] = useState('');
  const lift = names.includes(picked) ? picked : names[0] || '';
  const recent = useMemo(() => prEvents(days, addDays(today, -30)).reverse().slice(0, 6), [days, today]);
  const sessions = useMemo(() => (lift ? liftSessions(days, lift) : []), [days, lift]);
  const bests = useMemo(() => (lift ? repRangeBests(days, lift) : {}), [days, lift]);
  const trend = useMemo(() => (lift ? liftTrend(days, lift, today) : null), [days, lift, today]);
  const stall = useMemo(() => (lift ? stallInfo(days, lift) : null), [days, lift]);
  const points = sessions.filter((s) => s.e1rm !== null).map((s) => ({ date: s.date, y: s.e1rm }));
  const bodyweight = sessions.length > 0 && sessions.every((s) => s.top.weight === 0);
  const bestEst = points.length ? points.reduce((b, p) => (p.y > b.y ? p : b), points[0]) : null;
  const last = sessions[sessions.length - 1];

  return (
    <Card title="Lift progress" right={<span className="text-[10px] text-zinc-500">estimated max = Epley, 1–12 reps</span>}>
      {names.length === 0 ? (
        <Empty>Log some sets in Workout and each lift gets a history, records and a trend here.</Empty>
      ) : (
        <>
          {recent.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">Records, last 30 days</div>
              <ul className="space-y-0.5 text-xs">
                {recent.map((e) => (
                  <li key={`${e.date}-${e.exercise}`} className="flex justify-between gap-2 text-zinc-300">
                    <span>🏆 {e.exercise}</span>
                    <span className="text-zinc-400">
                      {fmtSet(e.weight, e.reps)} <span className="text-zinc-600">· {shortDate(e.date)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <select aria-label="Lift" value={lift} onChange={(e) => setPicked(e.target.value)} className={inputCls}>
            {names.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-2">
              <div className="text-[10px] text-zinc-500">{bodyweight ? 'Best reps' : 'Best est. max'}</div>
              <div className="text-base font-bold text-white">{bestEst ? bestEst.y : '–'}</div>
              <div className="text-[10px] text-zinc-600">{bestEst ? shortDate(bestEst.date) : bodyweight ? '' : 'needs 1–12 reps'}</div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-2">
              <div className="text-[10px] text-zinc-500">Last top set</div>
              <div className="text-base font-bold text-white">{last ? fmtSet(last.top.weight, last.top.reps) : '–'}</div>
              <div className="text-[10px] text-zinc-600">{last ? shortDate(last.date) : ''}</div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-2">
              <div className="text-[10px] text-zinc-500">6-week change</div>
              <div className={`text-base font-bold ${trend && trend.changePct !== null ? (trend.changePct >= 0 ? 'text-emerald-300' : 'text-amber-300') : 'text-zinc-500'}`}>
                {trend && trend.changePct !== null ? `${trend.changePct > 0 ? '+' : ''}${trend.changePct}%` : '–'}
              </div>
              <div className="text-[10px] text-zinc-600">{trend && trend.changePct === null ? 'needs 3 sessions' : `${trend ? trend.sessions : 0} sessions`}</div>
            </div>
          </div>
          {stall && stall.stalled && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
              Stalled: {stall.sessionsSinceBest} sessions since your best ({shortDate(stall.bestDate)}). A small load or rep change, or a lighter week, often gets it moving.
            </div>
          )}
          {points.length >= 2 ? (
            <LineChart height={120} series={[{ name: lift, color: '#34d399', dots: true, points }]} unit={bodyweight ? 'reps' : 'lb'} />
          ) : (
            <Empty>Two or more sessions are needed for a chart.</Empty>
          )}
          <div className="divide-y divide-zinc-800/70 rounded-xl border border-zinc-800">
            <div className="px-3 py-1.5 text-[10px] uppercase tracking-wide text-zinc-500">Best real set by rep range</div>
            {REP_BUCKETS.map((b) => (
              <div key={b.key} className="flex justify-between px-3 py-1.5 text-xs">
                <span className="text-zinc-400">{b.label}</span>
                <span className="text-zinc-200">
                  {bests[b.key] ? fmtSet(bests[b.key].weight, bests[b.key].reps) : '–'}
                  {bests[b.key] && <span className="text-zinc-600"> · {shortDate(bests[b.key].date)}</span>}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

// ---------- Weekly sets per muscle group: direct and indirect ----------
export function MuscleCard() {
  const { days, today, settings } = useApp();
  const w = useMemo(() => compareMuscleWeeks(days, today, allExercises(settings)), [days, today, settings]);
  const groups = MUSCLE_GROUPS.filter((g) => w.thisWeek[g] || w.prevWeek[g]);
  const max = Math.max(GUIDE_MAX, ...groups.flatMap((g) => [w.thisWeek[g]?.total || 0, w.prevWeek[g]?.total || 0]));
  const BAND = { low: 'below the usual range', ok: 'in the usual range', high: 'above the usual range' };
  return (
    <Card title="Weekly sets per muscle group">
      {groups.length === 0 ? (
        <Empty>Log training and you will see sets per muscle group, this week against last, with direct and indirect work shown apart.</Empty>
      ) : (
        <div className="space-y-3">
          {groups.map((g) => {
            const t = w.thisWeek[g] || { direct: 0, indirect: 0, total: 0 };
            const p = w.prevWeek[g] || { direct: 0, indirect: 0, total: 0 };
            return (
              <div key={g} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-300">{g}</span>
                  <span className="text-zinc-400">
                    <span className="font-semibold text-zinc-100">{fmtSets(t.total)}</span> this week
                    <span className="text-zinc-600"> ({t.direct} direct + {fmtSets(t.indirect)} indirect)</span>
                  </span>
                </div>
                <div className="relative h-1.5 overflow-hidden rounded-full bg-zinc-800">
                  <div className="absolute inset-y-0 left-0 bg-emerald-400" style={{ width: `${(t.direct / max) * 100}%` }} />
                  <div className="absolute inset-y-0 bg-emerald-400/40" style={{ left: `${(t.direct / max) * 100}%`, width: `${(t.indirect / max) * 100}%` }} />
                </div>
                <div className="h-1 overflow-hidden rounded-full bg-zinc-800">
                  <div className="h-full bg-zinc-600" style={{ width: `${(p.total / max) * 100}%` }} />
                </div>
                <div className="text-[10px] text-zinc-500">
                  last week {fmtSets(p.total)} ({p.direct} direct + {fmtSets(p.indirect)} indirect)
                  {p.total > 0 && <span> · {BAND[bandFor(p.total)]}</span>}
                </div>
              </div>
            );
          })}
          <p className="text-[10px] leading-relaxed text-zinc-600">
            Direct = the exercise's own muscle group. Indirect = other groups it also works (a bench press also loads shoulders and triceps), counted at half a set. That is an estimate, not a measurement.
            A common guideline is roughly {GUIDE_MIN}–{GUIDE_MAX} hard sets per muscle per week. Weeks run Monday to Sunday; the dark bar is this week, the grey bar last week.
          </p>
        </div>
      )}
    </Card>
  );
}

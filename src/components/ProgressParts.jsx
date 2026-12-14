import React, { useEffect, useMemo, useState } from 'react';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Camera as CameraIcon, Trash2 } from 'lucide-react';
import { Btn, Card, Empty, inputCls } from './ui';
import { Bar, LineChart } from './charts';
import { useApp, uid } from '../state';
import { MUSCLE_GROUPS } from '../data/exercises';
import { addDays, diffDays, range, shortDate, weekStart } from '../logic/dates';
import { parseWeight, trendSeries, weeklyRate, weightSeries } from '../logic/trend';
import { estimateTdee, recommendTargets, GOAL_MODES } from '../logic/tdee';
import { recoveryStatus } from '../logic/recovery';
import { recompScore } from '../logic/score';
import { weeklyReport } from '../logic/weekly';
import { compareWeeks } from '../logic/volume';
import { savePhoto, loadPhoto } from '../photos';
import { explainWeek, getKey } from '../gemini';

const SORE = ['none', 'mild', 'sore', 'very sore'];

// ---------- Daily check-in ----------
export function CheckIn() {
  const { day, updateDay, viewDate, today } = useApp();
  const cycle = (g) => updateDay((d) => ({ ...d, soreness: { ...d.soreness, [g]: ((Number(d.soreness?.[g]) || 0) + 1) % 4 } }));
  return (
    <Card title={`Check-in • ${viewDate === today ? 'today' : viewDate}`}>
      <div className="grid grid-cols-3 gap-2">
        <label className="text-[11px] text-zinc-400">
          Weight (lbs)
          <input aria-label="Weight (lbs)" type="text" inputMode="decimal" value={day.weight} onChange={(e) => updateDay((d) => ({ ...d, weight: e.target.value }))} className={`${inputCls} mt-1`} />
        </label>
        <label className="text-[11px] text-zinc-400">
          Waist (in)
          <input aria-label="Waist (in)" type="text" inputMode="decimal" value={day.waist} onChange={(e) => updateDay((d) => ({ ...d, waist: e.target.value }))} className={`${inputCls} mt-1`} />
        </label>
        <label className="text-[11px] text-zinc-400">
          Sleep (hrs)
          <input aria-label="Sleep (hrs)" type="text" inputMode="decimal" value={day.sleep} onChange={(e) => updateDay((d) => ({ ...d, sleep: e.target.value }))} className={`${inputCls} mt-1`} />
        </label>
      </div>
      <div>
        <div className="mb-1.5 text-[11px] text-zinc-400">Soreness (tap to change)</div>
        <div className="grid grid-cols-3 gap-1.5">
          {MUSCLE_GROUPS.map((g) => {
            const v = Number(day.soreness?.[g]) || 0;
            return (
              <button
                key={g}
                type="button"
                aria-label={`Soreness ${g}`}
                onClick={() => cycle(g)}
                className={`rounded-lg border px-2 py-1.5 text-left text-[11px] ${v === 0 ? 'border-zinc-800 bg-zinc-950 text-zinc-400' : v === 1 ? 'border-sky-500/40 bg-sky-500/10 text-sky-200' : v === 2 ? 'border-amber-500/40 bg-amber-500/10 text-amber-200' : 'border-rose-500/40 bg-rose-500/10 text-rose-200'}`}
              >
                <div className="font-medium">{g}</div>
                <div className="text-[10px] opacity-80">{SORE[v]}</div>
              </button>
            );
          })}
        </div>
      </div>
    </Card>
  );
}

// ---------- Weight + waist trend ----------
export function WeightTrend() {
  const { days, settings, today } = useApp();
  const { trend, rate, waist } = useMemo(() => {
    const since = addDays(today, -90);
    const tr = trendSeries(weightSeries(days));
    const w = Object.keys(days)
      .sort()
      .map((d) => ({ date: d, y: parseFloat(days[d].waist) }))
      .filter((p) => p.date >= since && Number.isFinite(p.y) && p.y >= 15 && p.y <= 90);
    return { trend: tr, rate: weeklyRate(tr), waist: w };
  }, [days, today]);
  const recent = trend.filter((p) => p.date >= addDays(today, -90));
  const last = trend[trend.length - 1];
  const toGoal = last ? last.trend - settings.goalWeight : null;
  return (
    <Card title="Weight trend">
      {recent.length < 2 ? (
        <Empty>Log your morning weight on a few days. A smoothed trend line shows up after two weigh-ins.</Empty>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-zinc-950 p-2">
              <div className="text-[10px] text-zinc-500">Trend weight</div>
              <div className="text-lg font-bold text-emerald-300">{last.trend.toFixed(1)}</div>
            </div>
            <div className="rounded-xl bg-zinc-950 p-2">
              <div className="text-[10px] text-zinc-500">Per week</div>
              <div className="text-lg font-bold text-white">{rate === null ? '–' : `${rate > 0 ? '+' : ''}${rate.toFixed(2)}`}</div>
            </div>
            <div className="rounded-xl bg-zinc-950 p-2">
              <div className="text-[10px] text-zinc-500">To {settings.goalWeight}</div>
              <div className="text-lg font-bold text-white">{toGoal > 0 ? `-${toGoal.toFixed(1)}` : `+${Math.abs(toGoal).toFixed(1)}`}</div>
            </div>
          </div>
          <LineChart
            series={[
              { name: 'Scale', color: '#52525b', dots: true, points: recent.map((p) => ({ date: p.date, y: p.w })) },
              { name: 'Trend', color: '#34d399', points: recent.map((p) => ({ date: p.date, y: p.trend })) }
            ]}
            unit="lb"
          />
          <p className="text-[11px] text-zinc-500">Grey dots are scale readings, green is the smoothed trend. On a recomp the trend can sit flat while your body changes, so use waist and photos too.</p>
        </>
      )}
      {waist.length >= 2 && (
        <div>
          <div className="mb-1 text-[11px] font-semibold text-zinc-400">Waist (in)</div>
          <LineChart height={110} series={[{ name: 'Waist', color: '#38bdf8', dots: true, points: waist }]} unit="in" />
        </div>
      )}
    </Card>
  );
}

// ---------- Weekly report ----------
export function WeeklyReport() {
  const { days, settings, today } = useApp();
  const r = useMemo(() => weeklyReport(days, today, settings), [days, today, settings]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const explain = async () => {
    try {
      setBusy(true);
      setErr('');
      const stats = { avgProteinG: r.avgProtein, proteinFloorG: settings.proteinFloor, avgCalories: r.avgCalories, sessions: r.sessions, plannedSessions: r.planned, volumeChangePct: r.volumeChangePct === null ? null : Math.round(r.volumeChangePct * 10) / 10, trendWeightChangeLb: r.trendDelta === null ? null : Math.round(r.trendDelta * 100) / 100, avgSleepHrs: r.avgSleep, daysLogged: r.loggedDays };
      setText(await explainWeek(stats));
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  const Tile = ({ label, value, sub }) => (
    <div className="rounded-xl bg-zinc-950 p-2.5">
      <div className="text-[10px] text-zinc-500">{label}</div>
      <div className="text-base font-bold text-white">{value}</div>
      {sub && <div className="text-[10px] text-zinc-500">{sub}</div>}
    </div>
  );
  return (
    <Card title="Weekly report (last 7 days)">
      <div className="grid grid-cols-2 gap-2">
        <Tile label="Weight trend" value={r.trendDelta === null ? '–' : `${r.trendDelta > 0 ? '+' : ''}${r.trendDelta.toFixed(1)} lb`} sub="vs 7 days ago" />
        <Tile label="Avg protein" value={r.avgProtein === null ? '–' : `${r.avgProtein}g`} sub={`floor ${settings.proteinFloor}g`} />
        <Tile label="Training volume" value={r.volumeChangePct === null ? `${r.volCur.toLocaleString()} lb` : `${r.volumeChangePct > 0 ? '+' : ''}${r.volumeChangePct.toFixed(1)}%`} sub={r.volumeChangePct === null ? 'no prior week yet' : 'vs previous week'} />
        <Tile label="Workouts" value={`${r.sessions}${r.planned ? ` / ${r.planned}` : ''}`} sub="sessions" />
        {r.avgSteps !== null && r.avgSteps !== undefined && <Tile label="Avg steps" value={r.avgSteps.toLocaleString()} sub={`goal ${Number(settings.stepGoal).toLocaleString()}`} />}
      </div>
      <div className="space-y-1">
        <div className="text-[11px] font-semibold text-emerald-400">What's working</div>
        {r.working.map((w, i) => <p key={i} className="text-xs text-zinc-300">• {w}</p>)}
        <div className="pt-1 text-[11px] font-semibold text-amber-400">Focus next week</div>
        {r.focus.map((w, i) => <p key={i} className="text-xs text-zinc-300">• {w}</p>)}
      </div>
      {text && <p className="rounded-xl border border-emerald-500/30 bg-zinc-950 p-3 text-xs leading-relaxed text-zinc-200">{text}</p>}
      {err && <p className="text-xs text-rose-400">Error: {err}</p>}
      <Btn variant="outline" className="w-full" disabled={busy || !getKey()} onClick={explain}>
        {busy ? 'Thinking...' : getKey() ? '✨ Explain my week (Gemini)' : 'Add a Gemini key in Nutrition to unlock a written summary'}
      </Btn>
      <p className="text-[10px] text-zinc-600">All numbers are computed on your phone. Gemini only sees these summary stats, never your photos or logs.</p>
    </Card>
  );
}

// ---------- Recomp score (optional) ----------
export function ScoreCard() {
  const { days, settings, today } = useApp();
  const sc = useMemo(() => recompScore(days, today, settings), [days, today, settings]);
  if (!settings.showScore) return null;
  return (
    <Card title="Recomp score (7 days)" right={sc.overall !== null && <span className="text-lg font-bold text-emerald-300">{Math.round(sc.overall * 100)}</span>}>
      {sc.metrics.length === 0 ? (
        <Empty>Nothing to score yet. Missing data is never counted against you.</Empty>
      ) : (
        <div className="space-y-2.5">
          {sc.metrics.map((m) => (
            <div key={m.key} className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-zinc-300">{m.label}</span>
                <span className="font-semibold text-zinc-100">{Math.round(m.value * 100)}%</span>
              </div>
              <Bar value={m.value} max={1} />
              <div className="text-[10px] text-zinc-500">{m.detail}</div>
            </div>
          ))}
        </div>
      )}
      <p className="text-[10px] text-zinc-600">A summary of how closely you followed your own plan, not a health score. Planned rest days are fine. You can hide this in Settings.</p>
    </Card>
  );
}

// ---------- Adaptive calories ----------
export function AdaptiveCard() {
  const { days, settings, today, setSetting, shiftCalorieTargets, setConfirm, showToast } = useApp();
  const est = useMemo(() => estimateTdee(days, today), [days, today]);
  const rec = est.ready ? recommendTargets(est, settings) : null;
  const Prog = ({ label, v, need }) => (
    <div className="space-y-1">
      <div className="flex justify-between text-[11px] text-zinc-400">
        <span>{label}</span>
        <span>{v} / {need}</span>
      </div>
      <Bar value={v} max={need} color="bg-sky-400" />
    </div>
  );
  return (
    <Card title="Adaptive calories">
      <label className="block text-[11px] text-zinc-400">
        Goal
        <select aria-label="Goal mode" value={settings.goalMode} onChange={(e) => setSetting('goalMode', e.target.value)} className={`${inputCls} mt-1`}>
          {Object.entries(GOAL_MODES).map(([k, g]) => (
            <option key={k} value={k}>{g.label}</option>
          ))}
        </select>
      </label>
      {!est.ready ? (
        <div className="space-y-2">
          <p className="text-xs text-zinc-400">Needs a few weeks of data before it can estimate your real maintenance. Days under 800 kcal count as unlogged, not fasting.</p>
          <Prog label="Weigh-ins (28 days)" v={Math.min(est.weighIns, est.minWeighIns)} need={est.minWeighIns} />
          <Prog label="Days between first and last weigh-in" v={Math.min(est.span, est.minSpan)} need={est.minSpan} />
          <Prog label="Fully logged days" v={Math.min(est.completeDays, est.needComplete)} need={est.needComplete} />
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="rounded-xl bg-zinc-950 p-2.5">
              <div className="text-[10px] text-zinc-500">Estimated maintenance</div>
              <div className="text-lg font-bold text-emerald-300">{est.tdee.toLocaleString()}</div>
              <div className="text-[10px] text-zinc-500">kcal/day</div>
            </div>
            <div className="rounded-xl bg-zinc-950 p-2.5">
              <div className="text-[10px] text-zinc-500">Average intake</div>
              <div className="text-lg font-bold text-white">{est.avgIntake.toLocaleString()}</div>
              <div className="text-[10px] text-zinc-500">kcal/day</div>
            </div>
          </div>
          <p className="text-xs text-zinc-300">
            {rec.action === 'hold'
              ? `Your ranges (avg ${rec.curMid.toLocaleString()} kcal) already match a ${rec.target.toLocaleString()} kcal target. Keep them.`
              : `For this goal, about ${rec.target.toLocaleString()} kcal/day fits. Your ranges average ${rec.curMid.toLocaleString()}, so ${rec.action === 'raise' ? 'raise' : 'lower'} them by ${Math.abs(rec.delta)}.`}
          </p>
          {rec.action !== 'hold' && (
            <Btn
              variant="primary"
              className="w-full"
              onClick={() =>
                setConfirm({
                  title: 'Change calorie ranges?',
                  body: `This ${rec.action === 'raise' ? 'adds' : 'removes'} ${Math.abs(rec.delta)} kcal to every day-type range. You can edit them again in Settings.`,
                  confirmLabel: 'Apply',
                  onConfirm: () => {
                    shiftCalorieTargets(rec.delta);
                    showToast('Calorie ranges updated');
                  }
                })
              }
            >
              Apply {rec.delta > 0 ? '+' : ''}{rec.delta} kcal to all ranges
            </Btn>
          )}
          <p className="text-[10px] text-zinc-600">Estimate from your intake and trend weight. It is a guide, not a prescription, and it never changes your targets without asking.</p>
        </div>
      )}
    </Card>
  );
}

// ---------- Recovery ----------
const STATUS_STYLE = {
  fresh: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200',
  recovering: 'border-amber-500/40 bg-amber-500/10 text-amber-200',
  fatigued: 'border-rose-500/40 bg-rose-500/10 text-rose-200',
  untrained: 'border-zinc-800 bg-zinc-950 text-zinc-500'
};
export function RecoveryCard() {
  const { days, today } = useApp();
  const rec = useMemo(() => recoveryStatus(days, today, MUSCLE_GROUPS), [days, today]);
  return (
    <Card title="Muscle recovery">
      <div className="grid grid-cols-3 gap-1.5">
        {MUSCLE_GROUPS.map((g) => {
          const r = rec[g];
          return (
            <div key={g} className={`rounded-xl border px-2 py-2 text-[11px] ${STATUS_STYLE[r.status]}`}>
              <div className="font-semibold">{g}</div>
              <div className="capitalize">{r.status === 'untrained' ? 'not recent' : r.status}</div>
              {r.daysSince !== null && <div className="text-[10px] opacity-70">{r.daysSince === 0 ? 'today' : `${r.daysSince}d ago`}</div>}
            </div>
          );
        })}
      </div>
      <p className="text-[10px] text-zinc-600">A rough guide from days since training, how many sets you did, and the soreness you log. It is not a physiological measurement.</p>
    </Card>
  );
}

// ---------- Weekly muscle volume ----------
export function VolumeCard() {
  const { days, today } = useApp();
  const w = useMemo(() => compareWeeks(days, today), [days, today]);
  const groups = MUSCLE_GROUPS.filter((g) => w.thisWeek[g] || w.prevWeek[g]);
  const max = Math.max(1, ...groups.flatMap((g) => [w.thisWeek[g]?.sets || 0, w.prevWeek[g]?.sets || 0]));
  return (
    <Card title="Weekly sets per muscle group">
      {groups.length === 0 ? (
        <Empty>Log training and you will see sets per muscle group, this week against last.</Empty>
      ) : (
        <div className="space-y-2.5">
          {groups.map((g) => (
            <div key={g} className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-zinc-300">{g}</span>
                <span className="text-zinc-400">
                  <span className="font-semibold text-zinc-100">{w.thisWeek[g]?.sets || 0}</span> this week • {w.prevWeek[g]?.sets || 0} last
                </span>
              </div>
              <Bar value={w.thisWeek[g]?.sets || 0} max={max} />
              <Bar value={w.prevWeek[g]?.sets || 0} max={max} color="bg-zinc-600" />
            </div>
          ))}
          <p className="text-[10px] text-zinc-600">Weeks run Monday to Sunday. Green is this week, grey is last week.</p>
        </div>
      )}
    </Card>
  );
}

// ---------- Protein calendar ----------
export function ProteinCalendar() {
  const { days, settings, today } = useApp();
  const start = addDays(weekStart(today), -49);
  const weeks = Array.from({ length: 8 }, (_, w) => range(addDays(start, w * 7), addDays(start, w * 7 + 6)));
  const cell = (d) => {
    if (d > today) return { cls: 'bg-transparent', label: '' };
    const day = days[d];
    if (!day || day.meals.length === 0) return { cls: 'bg-zinc-800', label: 'no log' };
    const p = day.meals.reduce((a, m) => a + (Number(m.protein) || 0), 0);
    return p >= settings.proteinFloor ? { cls: 'bg-emerald-500', label: `${p}g` } : { cls: 'bg-amber-500/60', label: `${p}g` };
  };
  return (
    <Card title="Protein calendar">
      <div className="flex gap-1.5">
        {weeks.map((wk, i) => (
          <div key={i} className="flex flex-1 flex-col gap-1.5">
            {wk.map((d) => {
              const c = cell(d);
              return <div key={d} title={`${d} ${c.label}`} aria-label={`${d} ${c.label}`} className={`aspect-square rounded ${c.cls}`} />;
            })}
          </div>
        ))}
      </div>
      <div className="flex items-center gap-3 text-[10px] text-zinc-500">
        <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded bg-emerald-500" />hit {settings.proteinFloor}g</span>
        <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded bg-amber-500/60" />logged, under</span>
        <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded bg-zinc-800" />no log</span>
      </div>
      <p className="text-[10px] text-zinc-600">Each column is a week (Mon to Sun). A gap here is just a day you did not log.</p>
    </Card>
  );
}

// ---------- Progress photos (stay on this phone) ----------
function PhotoImg({ photo, className = '' }) {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    loadPhoto(photo.id, photo.format).then((s) => live && setSrc(s)).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [photo.id, photo.format]);
  if (failed) return <div className={`flex items-center justify-center bg-zinc-950 text-[10px] text-zinc-600 ${className}`}>missing</div>;
  if (!src) return <div className={`animate-pulse bg-zinc-800 ${className}`} />;
  return <img src={src} alt={`${photo.date} ${photo.pose}`} className={`object-cover ${className}`} />;
}

export function PhotosCard() {
  const { photos, viewDate, addPhotoMeta, deletePhoto, setConfirm, showToast } = useApp();
  const [pose, setPose] = useState('front');
  const [busy, setBusy] = useState(false);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const sorted = useMemo(() => [...photos].sort((x, y) => (x.date < y.date ? 1 : -1)), [photos]);
  const first = photos.length ? [...photos].sort((x, y) => (x.date > y.date ? 1 : -1))[0] : null;
  const pa = photos.find((p) => p.id === (a || first?.id));
  const pb = photos.find((p) => p.id === (b || sorted[0]?.id));

  const add = async () => {
    try {
      setBusy(true);
      const shot = await Camera.getPhoto({ quality: 80, allowEditing: false, resultType: CameraResultType.Base64, source: CameraSource.Prompt });
      if (!shot.base64String) return;
      const id = uid('ph');
      await savePhoto(id, shot.base64String);
      addPhotoMeta({ id, date: viewDate, pose, format: shot.format || 'jpeg' });
      showToast('Photo saved on this phone');
    } catch (e) {
      if (!String(e?.message || '').toLowerCase().includes('cancel')) showToast(`Photo failed: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };
  const label = (p) => `${p.date} • ${p.pose}`;
  return (
    <Card title="Progress photos">
      <div className="flex gap-2">
        <select aria-label="Photo pose" value={pose} onChange={(e) => setPose(e.target.value)} className={inputCls}>
          <option value="front">Front</option>
          <option value="side">Side</option>
          <option value="back">Back</option>
        </select>
        <Btn variant="primary" className="shrink-0" disabled={busy} onClick={add}>
          <CameraIcon className="h-3.5 w-3.5" /> Add photo
        </Btn>
      </div>
      {photos.length === 0 ? (
        <Empty>Photos are stored privately on this phone only. They are not in backups and never leave the device.</Empty>
      ) : (
        <>
          {photos.length > 1 && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <select aria-label="Compare before" value={pa?.id || ''} onChange={(e) => setA(e.target.value)} className={inputCls}>
                  {sorted.map((p) => <option key={p.id} value={p.id}>{label(p)}</option>)}
                </select>
                <select aria-label="Compare after" value={pb?.id || ''} onChange={(e) => setB(e.target.value)} className={inputCls}>
                  {sorted.map((p) => <option key={p.id} value={p.id}>{label(p)}</option>)}
                </select>
              </div>
              {pa && pb && (
                <div className="grid grid-cols-2 gap-2">
                  <PhotoImg photo={pa} className="aspect-[3/4] w-full rounded-xl" />
                  <PhotoImg photo={pb} className="aspect-[3/4] w-full rounded-xl" />
                </div>
              )}
            </div>
          )}
          <div className="grid grid-cols-4 gap-1.5">
            {sorted.slice(0, 8).map((p) => (
              <div key={p.id} className="relative">
                <PhotoImg photo={p} className="aspect-square w-full rounded-lg" />
                <div className="absolute inset-x-0 bottom-0 rounded-b-lg bg-black/60 px-1 text-[9px] text-zinc-200">{shortDate(p.date)}</div>
                <button
                  type="button"
                  aria-label={`Delete photo ${p.date}`}
                  onClick={() => setConfirm({ title: 'Delete this photo?', body: 'It is removed from this phone permanently.', confirmLabel: 'Delete', onConfirm: () => deletePhoto(p.id) })}
                  className="absolute right-0.5 top-0.5 rounded bg-black/60 p-0.5 text-zinc-300 hover:text-rose-400"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

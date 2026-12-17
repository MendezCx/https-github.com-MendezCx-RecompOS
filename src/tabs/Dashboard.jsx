import React, { useMemo, useState, useSyncExternalStore } from 'react';
import { Flame, Target, TrendingUp, Settings as SettingsIcon } from 'lucide-react';
import { Card, NumField, Empty, Btn, inputCls } from '../components/ui';
import { getWidgetStatus, subscribeWidgetStatus } from '../widgetStatus';
import { bridge } from '../widgetBridge';
import { backupStatus } from '../logic/backup';
import { lifetimeStats } from '../logic/lifetime';
import { macroTotals, macroGap } from '../logic/macros';
import { deloadAdvice } from '../logic/deload';
import { weeklySummary } from '../logic/weeklySummary';
import { explainWeeklySummary, getKey } from '../gemini';
import { recommendations } from '../logic/recommendations';
import WidgetDiagnostics from '../components/WidgetDiagnostics';
import { useApp } from '../state';
import { dayStats } from '../derived';
import { trendSeries, weeklyRate, weightSeries } from '../logic/trend';
import { shortDate } from '../logic/dates';
import { sum } from '../logic/dates';

export default function Dashboard() {
  const app = useApp();
  const { day, days, settings, updateDay, setSetting, setDayTypeCal, setTab, setViewDate, setTrackSteps, syncSteps, store, today, backupNow, snoozeBackup, setProteinReminders } = app;
  const backup = backupStatus(store, today);
  const life = lifetimeStats(store, today);
  const [backupMsg, setBackupMsg] = useState('');
  const [reminderMsg, setReminderMsg] = useState('');
  const [testMsg, setTestMsg] = useState('');
  const stepStatus = useSyncExternalStore(subscribeWidgetStatus, getWidgetStatus).lastSteps;
  const [stepMsg, setStepMsg] = useState('');
  const st = dayStats(app);
  const [showSettings, setShowSettings] = useState(false);
  const names = Object.keys(settings.dayTypes);

  const history = useMemo(() => {
    const rows = Object.entries(days)
      .filter(([, d]) => d.sets.length || d.meals.length)
      .sort(([a], [b]) => (a < b ? 1 : -1))
      .slice(0, 7)
      .map(([date, d]) => ({ date, vol: sum(d.sets, (s) => s.volume), prot: sum(d.meals, (m) => m.protein) }));
    return { rows, maxVol: Math.max(1, ...rows.map((r) => r.vol)) };
  }, [days]);

  const trend = useMemo(() => trendSeries(weightSeries(days)), [days]);
  const last = trend[trend.length - 1];
  const rate = weeklyRate(trend);

  return (
    <>
      {backup.due && (
        <div className="space-y-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5">
          <p className="text-xs leading-relaxed text-amber-100">
            {backup.daysSince === null
              ? 'Your data lives only on this phone and has never been backed up.'
              : `Your last backup was ${backup.daysSince} days ago. Your data lives only on this phone.`}
          </p>
          <div className="flex gap-2">
            <Btn
              variant="primary"
              className="flex-1 py-2"
              onClick={async () => {
                try {
                  await backupNow();
                  setBackupMsg('');
                } catch (e) {
                  setBackupMsg(`Backup failed: ${e.message}`);
                }
              }}
            >
              Back up now
            </Btn>
            <Btn variant="outline" className="py-2" onClick={snoozeBackup}>
              Remind me in 3 days
            </Btn>
          </div>
          {backupMsg && <p className="text-xs text-rose-300">{backupMsg}</p>}
        </div>
      )}
      <Card title="Active Day Protocol" right={<span className="text-xs font-semibold text-emerald-400">{st.targetWindow.minCal.toLocaleString()}–{st.targetWindow.maxCal.toLocaleString()} kcal</span>}>
        <div className="grid grid-cols-2 gap-1.5">
          {names.map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => updateDay((d) => ({ ...d, dayType: mode }))}
              className={`text-left px-2.5 py-2 rounded-xl border text-xs transition ${day.dayType === mode ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-200 font-semibold' : 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:border-zinc-700'}`}
            >
              {mode}
            </button>
          ))}
        </div>
      </Card>

      {(() => {
        const d = deloadAdvice(store.days, today);
        if (d.level === 'none') return null;
        const tone = d.level === 'recommended' ? 'border-amber-500/40 bg-amber-500/10 text-amber-100' : d.level === 'consider' ? 'border-zinc-700 bg-zinc-900 text-zinc-200' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200';
        return (
          <div className={`rounded-2xl border p-3.5 space-y-1 ${tone}`} aria-label="Deload check">
            <div className="text-sm font-semibold">Deload check: {d.level === 'ok' ? 'no deload needed' : d.level}</div>
            <p className="text-xs leading-relaxed opacity-90">{d.text}</p>
            {d.reasons.length > 0 && <ul className="list-disc pl-4 text-[11px] opacity-80">{d.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
            <p className="text-[10px] opacity-60">Advice only. Your targets and logged sets are not changed.</p>
          </div>
        );
      })()}
      {(() => {
        const recs = recommendations({ days: store.days, today, settings, todayDay: day });
        if (!recs.length) return null;
        return (
          <Card title="Suggestions" right={<span className="text-[10px] text-zinc-500">advice only</span>}>
            <ul className="space-y-2">
              {recs.map((r) => (
                <li key={r.key} className="text-xs">
                  <div className="font-semibold text-zinc-100">{r.title}</div>
                  <div className="text-[11px] text-zinc-400">{r.reason}</div>
                </li>
              ))}
            </ul>
          </Card>
        );
      })()}
      <Card title={`Week in review (${weeklySummary(store.days, today).from} to ${today})`}>
        <ul className="space-y-1 text-xs text-zinc-300">{weeklySummary(store.days, today).lines.map((l) => <li key={l}>{l}</li>)}</ul>
        <WeekExplain lines={weeklySummary(store.days, today).lines} />
      </Card>
      <MacroRow title="Carbs" total={macroTotals(day.meals).carbs} goal={settings.carbGoal} />
      <MacroRow title="Fats" total={macroTotals(day.meals).fats} goal={settings.fatGoal} />

      <div className="grid grid-cols-2 gap-3">
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span className="flex items-center gap-1"><Target className="w-3.5 h-3.5 text-emerald-400" /> Protein</span>
            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${st.proteinHit ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/15 text-amber-300'}`}>
              {st.proteinHit ? `HIT ${st.proteinFloor}g+` : `${Math.max(0, st.proteinFloor - st.protein)}g left`}
            </span>
          </div>
          <div className="text-2xl font-bold text-white">{st.protein}<span className="text-xs font-normal text-zinc-400"> / {st.proteinMax}g</span></div>
          <div className="h-2 bg-zinc-800 rounded-full overflow-hidden"><div className="h-full bg-emerald-400 rounded-full transition-all" style={{ width: `${st.proteinPct}%` }} /></div>
        </div>
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span className="flex items-center gap-1"><Flame className="w-3.5 h-3.5 text-sky-400" /> Calories</span>
            <span className="text-[10px] font-semibold text-zinc-400">{Math.max(0, st.targetWindow.maxCal - st.calories)} left</span>
          </div>
          <div className="text-2xl font-bold text-white">{st.calories.toLocaleString()}<span className="text-xs font-normal text-zinc-400"> / {st.targetWindow.maxCal.toLocaleString()}</span></div>
          <div className="h-2 bg-zinc-800 rounded-full overflow-hidden"><div className={`h-full rounded-full transition-all ${st.calories > st.targetWindow.maxCal ? 'bg-amber-400' : 'bg-sky-400'}`} style={{ width: `${st.calPct}%` }} /></div>
        </div>
      </div>

      <button type="button" onClick={() => setTab('progress')} className="w-full text-left">
        <Card title="Weight trend" right={<span className="text-[11px] text-zinc-500">details →</span>}>
          {last ? (
            <div className="flex items-end justify-between">
              <div>
                <div className="text-2xl font-bold text-emerald-300">{last.trend.toFixed(1)} <span className="text-xs font-normal text-zinc-400">lb trend</span></div>
                <div className="text-[11px] text-zinc-500">scale {last.w.toFixed(1)} on {shortDate(last.date)}</div>
              </div>
              <div className="text-right text-xs text-zinc-300">{rate === null ? 'need ~a week of data' : `${rate > 0 ? '+' : ''}${rate.toFixed(2)} lb/week`}</div>
            </div>
          ) : (
            <Empty>Add your morning weight in Progress to start a trend line.</Empty>
          )}
        </Card>
      </button>

      {!settings.trackSteps && bridge.isAvailable() && (
        <Card title="Steps" right={<span className="text-xs text-zinc-500">off</span>}>
          <p className="text-xs leading-relaxed text-zinc-400">
            Count your steps with this phone's built-in step sensor and see them here and on the Dashboard widget. Android will ask for the
            "Physical activity" permission. This stays off until you turn it on.
          </p>
          <Btn
            variant="primary"
            className="w-full py-2.5"
            onClick={async () => {
              setStepMsg('');
              const r = await setTrackSteps(true);
              if (!r.ok) setStepMsg(r.message);
            }}
          >
            Turn on step counting
          </Btn>
          {stepMsg && <p className="text-xs leading-relaxed text-amber-300">{stepMsg}</p>}
        </Card>
      )}

      {settings.trackSteps && (
        <Card title="Steps" right={<span className="text-xs text-zinc-400">goal {Number(settings.stepGoal).toLocaleString()}</span>}>
          <div className="flex items-end justify-between">
            <div className="text-2xl font-bold text-white">
              {(Number(day.steps) || 0).toLocaleString()}
              <span className="text-xs font-normal text-zinc-400"> steps</span>
            </div>
            <div className="text-[11px] text-zinc-400">
              {Number(day.steps) >= settings.stepGoal ? 'goal reached' : `${Math.max(0, settings.stepGoal - (Number(day.steps) || 0)).toLocaleString()} to go`}
            </div>
          </div>
          <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
            <div className="h-full rounded-full bg-sky-400 transition-all" style={{ width: `${Math.min(100, Math.round(((Number(day.steps) || 0) / Math.max(1, settings.stepGoal)) * 100))}%` }} />
          </div>
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] text-zinc-500">
              {stepMsg ||
                (!stepStatus
                  ? 'Waiting for the first reading from the phone.'
                  : stepStatus.sensor === false
                    ? 'This phone has no step counter.'
                    : stepStatus.permitted === false
                      ? 'Allow "Physical activity" for RecompOS in Android settings.'
                      : stepStatus.error
                        ? `Could not read steps: ${stepStatus.error}`
                        : stepStatus.ok
                          ? `Updated ${new Date(stepStatus.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Counts steps while you carry the phone.`
                          : 'The phone has not answered yet, so this may be behind. Walk a few steps and tap Refresh.')}
            </p>
            <Btn
              variant="outline"
              className="shrink-0 py-1"
              onClick={async () => {
                setStepMsg('Reading...');
                const rep = await syncSteps(true);
                setStepMsg(!rep ? 'Could not reach the step sensor.' : rep.ok ? 'Updated just now.' : 'No fresh reading yet. Walk a few steps and try again.');
              }}
            >
              Refresh
            </Btn>
          </div>
        </Card>
      )}

      <Card title="Lifetime & session volume" right={<span className="text-xs text-zinc-400">{st.cumulativeSets} total sets</span>}>
        <div className="grid grid-cols-2 gap-3 pt-1">
          <div className="bg-zinc-950/70 border border-zinc-800/80 rounded-xl p-3">
            <div className="text-[11px] text-zinc-400 flex items-center gap-1"><TrendingUp className="w-3 h-3 text-emerald-400" />Cumulative Tonnage</div>
            <div className="text-lg font-bold text-emerald-300 mt-0.5">{st.cumulativeVol.toLocaleString()} lbs</div>
          </div>
          <div className="bg-zinc-950/70 border border-zinc-800/80 rounded-xl p-3">
            <div className="text-[11px] text-zinc-400">Today&apos;s Session</div>
            <div className="text-lg font-bold text-white mt-0.5">{st.sessionVol.toLocaleString()} lbs</div>
            <div className="text-[10px] text-zinc-400">{st.sessionSets} sets logged</div>
          </div>
        </div>
      </Card>

      <Card title="Lifetime stats" right={<span className="text-xs text-zinc-400">{life.sessions} sessions{life.weeks ? ` in ${life.weeks} weeks` : ''}</span>}>
        <div className="grid grid-cols-3 gap-2 text-center">
          {[
            ['Avg session volume', life.avgSessionVol === null ? '–' : `${Math.round(life.avgSessionVol).toLocaleString()} lb`],
            ['Avg sets / session', life.avgSetsPerSession === null ? '–' : life.avgSetsPerSession.toFixed(1)],
            ['Avg volume / set', life.avgVolPerSet === null ? '–' : `${Math.round(life.avgVolPerSet).toLocaleString()} lb`],
            ['Two-a-day sessions', life.twoADayPct === null ? '–' : `${life.twoADay} of ${life.sessions}`],
            ['Two-a-day share', life.twoADayPct === null ? '–' : `${(life.twoADayPct * 100).toFixed(1)}%`],
            ['Net weight change', life.netChange === null ? '–' : `${life.netChange > 0 ? '+' : ''}${life.netChange.toFixed(1)} lb`]
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-2">
              <div className="text-[10px] text-zinc-500">{label}</div>
              <div className="text-sm font-bold text-white">{value}</div>
            </div>
          ))}
        </div>
        <p className="text-[10px] text-zinc-600">
          {life.netChange === null
            ? 'Log a weigh-in to see your change since you started.'
            : `Started at ${life.startWeight.toFixed(1)} lb; trend weight now ${life.currentWeight.toFixed(1)} lb.`}{' '}
          Counts your starting point plus everything logged here.
        </p>
      </Card>

      <Card title="Recent sessions">
        {history.rows.length === 0 ? (
          <Empty>Nothing logged yet. Your last 7 logged days will show up here.</Empty>
        ) : (
          <div className="space-y-2">
            {history.rows.map((d) => (
              <button key={d.date} type="button" onClick={() => { setViewDate(d.date); setTab('nutrition'); }} className="w-full flex items-center gap-2.5 text-xs text-left">
                <span className="w-11 font-mono text-zinc-400">{shortDate(d.date)}</span>
                <div className="flex-1 h-2.5 bg-zinc-800 rounded-full overflow-hidden"><div className="h-full bg-gradient-to-r from-emerald-500 to-sky-400 rounded-full" style={{ width: `${Math.round((d.vol / history.maxVol) * 100)}%` }} /></div>
                <span className="w-24 text-right font-medium text-zinc-200">{d.vol.toLocaleString()} lb<span className="block text-[10px] font-normal text-zinc-500">{d.prot}g P</span></span>
              </button>
            ))}
          </div>
        )}
      </Card>

      <Card
        title="Targets & settings"
        right={
          <button type="button" onClick={() => setShowSettings((v) => !v)} className="text-[11px] text-zinc-400 flex items-center gap-1">
            <SettingsIcon className="w-3 h-3" /> {showSettings ? 'Hide' : 'Edit'}
          </button>
        }
      >
        {showSettings && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <NumField label="Goal (lb)" value={settings.goalWeight} step="0.5" onChange={(v) => setSetting('goalWeight', v)} />
              <NumField label="Protein floor" value={settings.proteinFloor} onChange={(v) => setSetting('proteinFloor', v)} />
              <div className="grid grid-cols-2 gap-2">
                <NumField label="Carb goal (g, 0 = none)" value={settings.carbGoal} onChange={(v) => setSetting('carbGoal', Math.max(0, Math.round(Number(v) || 0)))} />
                <NumField label="Fat goal (g, 0 = none)" value={settings.fatGoal} onChange={(v) => setSetting('fatGoal', Math.max(0, Math.round(Number(v) || 0)))} />
              </div>
              <NumField label="Protein max" value={settings.proteinMax} onChange={(v) => setSetting('proteinMax', v)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <NumField label="Starting lifetime lbs" value={settings.baseVol} step="0.5" onChange={(v) => setSetting('baseVol', v)} />
              <NumField label="Starting lifetime sets" value={settings.baseSets} onChange={(v) => setSetting('baseSets', v)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <NumField label="Sessions before the app" value={settings.baseSessions} onChange={(v) => setSetting('baseSessions', Math.max(0, Math.round(v)))} />
              <NumField label="Two-a-days before the app" value={settings.baseTwoADay} onChange={(v) => setSetting('baseTwoADay', Math.max(0, Math.round(v)))} />
              <NumField label="Starting weight (lb)" value={settings.startWeight} step="0.5" onChange={(v) => setSetting('startWeight', v)} />
              <label className="block text-[11px] text-zinc-400">
                Start date
                <input type="date" aria-label="Start date" value={settings.startDate} onChange={(e) => setSetting('startDate', e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none" />
              </label>
            </div>
            <p className="text-[10px] text-zinc-500">&quot;Starting&quot; and &quot;before the app&quot; are your totals from before you used the app (your sheet&apos;s dashboard). Logged days add on top.</p>
            <div className="space-y-2">
              {names.map((name) => (
                <div key={name} className="grid grid-cols-[1fr_5rem_5rem] items-end gap-2">
                  <span className="text-[11px] text-zinc-300 pb-2">{name}</span>
                  <NumField label="Min kcal" value={settings.dayTypes[name].minCal} onChange={(v) => setDayTypeCal(name, 'minCal', v)} />
                  <NumField label="Max kcal" value={settings.dayTypes[name].maxCal} onChange={(v) => setDayTypeCal(name, 'maxCal', v)} />
                </div>
              ))}
            </div>
            <div className="border-t border-zinc-800 pt-3 space-y-2">
              <div className="grid grid-cols-3 gap-2">
                <NumField label="Rest timer (s)" value={settings.restSeconds} onChange={(v) => setSetting('restSeconds', v)} />
                <NumField label="Sessions / week" value={settings.plannedSessions} onChange={(v) => setSetting('plannedSessions', v)} />
                <NumField label="Add when ready (lb)" step="2.5" value={settings.increment} onChange={(v) => setSetting('increment', v)} />
              </div>
              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input type="checkbox" aria-label="Count steps" checked={settings.trackSteps} onChange={(e) => setTrackSteps(e.target.checked)} className="accent-emerald-500" />
                Count steps with the phone's step sensor
              </label>
              {settings.trackSteps && <NumField label="Daily step goal" value={settings.stepGoal} onChange={(v) => setSetting('stepGoal', v)} />}
              <label className="block text-[11px] text-zinc-400">
                Rest timer alerts
                <select aria-label="Rest timer alerts" value={settings.restAlerts} onChange={(e) => setSetting('restAlerts', e.target.value)} className={`${inputCls} mt-1`}>
                  <option value="app">In the app only</option>
                  <option value="notify">Also a notification when rest ends</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  aria-label="Protein reminders"
                  checked={settings.proteinReminders}
                  onChange={async (e) => {
                    setReminderMsg('');
                    const r = await setProteinReminders(e.target.checked);
                    if (!r.ok) setReminderMsg(r.message);
                  }}
                  className="accent-emerald-500"
                />
                Protein check-in notifications
              </label>
              {settings.proteinReminders && (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-2 gap-2">
                    <NumField label="First check (hour, 0-23)" value={settings.reminderStartHour} onChange={(v) => setSetting('reminderStartHour', Math.max(0, Math.min(23, Math.round(Number(v) || 0))))} />
                    <NumField label="Last check (hour, 0-23)" value={settings.reminderEndHour} onChange={(v) => setSetting('reminderEndHour', Math.max(0, Math.min(23, Math.round(Number(v) || 0))))} />
                  </div>
                  <p className="text-[10px] leading-relaxed text-zinc-500">
                    A check every few hours. It only speaks up when you are behind pace for your protein floor, never once you have hit it, and
                    suggests foods you have saved. It stays silent while "Hide nutrition and weight on widgets" is on.
                  </p>
                </div>
              )}
              {settings.proteinReminders && (
                <div className="space-y-1">
                  <Btn
                    variant="outline"
                    className="w-full py-2"
                    onClick={async () => {
                      const r = await bridge.sendTestReminder();
                      setTestMsg(r.posted ? 'Sent. Pull down your notifications to see it.' : 'Could not show a notification. Check Android Settings > Apps > RecompOS > Notifications.');
                    }}
                  >
                    Send a test notification
                  </Btn>
                  {testMsg && <p className="text-[11px] text-zinc-400">{testMsg}</p>}
                </div>
              )}
              {reminderMsg && <p className="text-xs leading-relaxed text-amber-300">{reminderMsg}</p>}
              <label className="block text-[11px] text-zinc-400">
                Home-screen widget layout
                <select aria-label="Widget layout" value={settings.widgetLayout} onChange={(e) => setSetting('widgetLayout', e.target.value)} className="mt-1 w-full px-2.5 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-emerald-500">
                  <option value="auto">Auto (match the widget's size)</option>
                  <option value="roomy">Roomy (larger text, more rows)</option>
                  <option value="compact">Compact</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input type="checkbox" checked={settings.restEnabled} onChange={(e) => setSetting('restEnabled', e.target.checked)} className="accent-emerald-500" />
                Start rest timer after each set
              </label>
              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input type="checkbox" checked={settings.widgetHideSensitive} onChange={(e) => setSetting('widgetHideSensitive', e.target.checked)} className="accent-emerald-500" />
                Hide nutrition and weight on home-screen widgets
              </label>
              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input type="checkbox" checked={settings.showScore} onChange={(e) => setSetting('showScore', e.target.checked)} className="accent-emerald-500" />
                Show recomp score in Progress
              </label>
            </div>
          </div>
        )}
      </Card>
      <WidgetDiagnostics />
    </>
  );
}

// A macro shown on the Dashboard. With no goal it shows the total only; with a goal it shows what remains.
function MacroRow({ title, total, goal }) {
  const gap = macroGap(total, goal);
  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-3.5 flex items-center justify-between">
      <span className="text-xs text-zinc-400">{title}</span>
      <span className="text-sm font-bold text-white">
        {total}g{gap && <span className="ml-2 text-[11px] font-normal text-zinc-400">{gap.over > 0 ? `${gap.over}g over ${gap.goal}g` : `${gap.remaining}g left of ${gap.goal}g`}</span>}
      </span>
    </div>
  );
}

// Optional Gemini wording for the week. Off unless you press the button; only the summary lines are sent.
function WeekExplain({ lines }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!getKey()) return <p className="text-[10px] text-zinc-600">Add a Gemini key to get a plain-language version of this week.</p>;
  return (
    <div className="space-y-1.5">
      <button type="button" disabled={busy} onClick={async () => { setBusy(true); setErr(''); try { setText(await explainWeeklySummary(lines)); } catch (e) { setErr(e.message || 'Could not reach Gemini.'); } finally { setBusy(false); } }} className="text-[11px] text-emerald-300 hover:text-emerald-200">
        {busy ? 'Writing...' : 'Explain this week with Gemini'}
      </button>
      {text && <p className="text-xs leading-relaxed text-zinc-300">{text}</p>}
      {err && <p className="text-[11px] text-rose-300">{err}</p>}
      <p className="text-[10px] text-zinc-600">Sends only the summary lines above, not your logs.</p>
    </div>
  );
}

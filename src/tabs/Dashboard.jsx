import React, { useMemo, useState } from 'react';
import { Flame, Target, TrendingUp, Settings as SettingsIcon } from 'lucide-react';
import { Card, NumField, Empty } from '../components/ui';
import WidgetDiagnostics from '../components/WidgetDiagnostics';
import { useApp } from '../state';
import { dayStats } from '../derived';
import { trendSeries, weeklyRate, weightSeries } from '../logic/trend';
import { shortDate } from '../logic/dates';
import { sum } from '../logic/dates';

export default function Dashboard() {
  const app = useApp();
  const { day, days, settings, updateDay, setSetting, setDayTypeCal, setTab, setViewDate } = app;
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
              <NumField label="Protein max" value={settings.proteinMax} onChange={(v) => setSetting('proteinMax', v)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <NumField label="Starting lifetime lbs" value={settings.baseVol} step="0.5" onChange={(v) => setSetting('baseVol', v)} />
              <NumField label="Starting lifetime sets" value={settings.baseSets} onChange={(v) => setSetting('baseSets', v)} />
            </div>
            <p className="text-[10px] text-zinc-500">&quot;Starting lifetime&quot; is your total from before you used the app. Logged days add on top.</p>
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
                <input type="checkbox" checked={settings.restEnabled} onChange={(e) => setSetting('restEnabled', e.target.checked)} className="accent-emerald-500" />
                Start rest timer after each set
              </label>
              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input type="checkbox" checked={settings.widgetHideSensitive} onChange={(e) => setSetting('widgetHideSensitive', e.target.checked)} className="accent-emerald-500" />
                Hide nutrition numbers on home-screen widgets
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

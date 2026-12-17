import React, { useEffect, useRef, useState } from 'react';
import { Activity, Utensils, Dumbbell, LineChart as ChartIcon, FileSpreadsheet, RotateCcw, Undo2, ChevronLeft, ChevronRight } from 'lucide-react';
import { AppProvider, useApp } from './state';
import { readView, writeView } from './logic/viewState';
import { addDays } from './logic/dates';
import Dashboard from './tabs/Dashboard';
import Nutrition from './tabs/Nutrition';
import Workout from './tabs/Workout';
import Progress from './tabs/Progress';
import Export from './tabs/Export';

const TABS = [
  { id: 'dashboard', label: 'Dashboard', icon: Activity, view: Dashboard },
  { id: 'nutrition', label: 'Nutrition', icon: Utensils, view: Nutrition },
  { id: 'workout', label: 'Workout', icon: Dumbbell, view: Workout },
  { id: 'progress', label: 'Progress', icon: ChartIcon, view: Progress },
  { id: 'export', label: 'Export', icon: FileSpreadsheet, view: Export }
];

function RestTimerBar() {
  const { rest, stopRest, addRest } = useApp();
  const [now, setNow] = useState(Date.now());
  const fired = useRef(null);
  useEffect(() => {
    if (!rest) return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [rest]);
  const left = rest ? Math.max(0, Math.ceil((rest.endsAt - now) / 1000)) : 0;
  useEffect(() => {
    if (rest && left === 0 && fired.current !== rest.endsAt) {
      fired.current = rest.endsAt;
      try {
        navigator.vibrate?.([250, 120, 250, 120, 400]);
      } catch {
        /* vibration unsupported */
      }
      const t = setTimeout(stopRest, 4000);
      return () => clearTimeout(t);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rest, left]);
  if (!rest) return null;
  const pct = Math.min(100, Math.round(((rest.total - left) / rest.total) * 100));
  const mm = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  return (
    <div className="fixed bottom-[4.6rem] left-0 right-0 max-w-md mx-auto px-4 z-40">
      <div role="timer" aria-label="Rest timer" className="rounded-xl border border-emerald-500/40 bg-zinc-900/95 backdrop-blur px-3 py-2 shadow-lg">
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold text-white">{left === 0 ? 'Rest over. Go!' : `Rest ${mm}`}</span>
          <span className="flex gap-2">
            <button type="button" onClick={() => addRest(15)} className="rounded-lg bg-zinc-800 px-2.5 py-1 text-[11px] font-semibold text-zinc-200">+15s</button>
            <button type="button" onClick={stopRest} className="rounded-lg bg-zinc-800 px-2.5 py-1 text-[11px] font-semibold text-zinc-200">Skip</button>
          </span>
        </div>
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-zinc-800">
          <div className="h-full bg-emerald-400 transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  );
}

function Shell() {
  const { tab, setTab, settings, viewDate, setViewDate, today, day, undo, handleUndo, confirm, setConfirm, toast, doClear, saveFailed } = useApp();
  const View = (TABS.find((t) => t.id === tab) || TABS[0]).view;

  const askClear = () =>
    setConfirm({
      title: `Clear ${viewDate === today ? 'today' : viewDate}?`,
      body: 'This removes every meal and set logged for this day. You can undo for a few seconds afterward.',
      confirmLabel: 'Clear',
      onConfirm: () => doClear(viewDate)
    });

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 pb-24 max-w-md mx-auto border-x border-zinc-900">
      <header className="sticky top-0 z-20 bg-zinc-950/90 backdrop-blur border-b border-zinc-800/80 px-4 py-3 flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <h1 className="font-bold tracking-tight text-base text-white">RecompOS</h1>
            <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              {settings.goalWeight} lb Goal
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-1 text-xs text-zinc-400">
            <button type="button" aria-label="Previous day" onClick={() => setViewDate(addDays(viewDate, -1))} className="p-0.5 hover:text-white"><ChevronLeft className="h-3.5 w-3.5" /></button>
            <span>{viewDate} • {day.dayType}</span>
            <button type="button" aria-label="Next day" disabled={viewDate >= today} onClick={() => setViewDate(addDays(viewDate, 1))} className="p-0.5 hover:text-white disabled:opacity-30"><ChevronRight className="h-3.5 w-3.5" /></button>
            {viewDate !== today && (
              <button type="button" onClick={() => setViewDate(today)} className="ml-1 text-emerald-400 underline underline-offset-2">back to today</button>
            )}
          </div>
        </div>
        <button type="button" onClick={askClear} title="Clear Today" className="p-2 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-zinc-200">
          <RotateCcw className="w-4 h-4" />
        </button>
      </header>

      {saveFailed && (
        <div role="alert" className="mx-4 mt-3 rounded-xl border border-rose-500/50 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-200">
          <b>Not saving.</b> This phone refused the last write (storage may be full). Recent changes could be lost.
          <button type="button" onClick={() => setTab('export')} className="ml-1 font-semibold underline underline-offset-2">Back up now</button>
        </div>
      )}

      <main className="p-4 space-y-4">
        <View />
      </main>

      <RestTimerBar />

      {undo && (
        <div className="fixed bottom-20 left-0 right-0 max-w-md mx-auto px-4 z-40">
          <div className="flex items-center justify-between rounded-xl bg-zinc-800 border border-zinc-700 px-3 py-2.5 text-xs text-zinc-100 shadow-lg">
            <span>Cleared {undo.meals.length} meals and {undo.sets.length} sets.</span>
            <button type="button" onClick={handleUndo} className="flex items-center gap-1 font-semibold text-emerald-400"><Undo2 className="w-3.5 h-3.5" /> Undo</button>
          </div>
        </div>
      )}
      {toast && !undo && (
        <div className="fixed bottom-20 left-0 right-0 max-w-md mx-auto px-4 z-30 pointer-events-none">
          <div role="status" className="rounded-xl bg-zinc-800 border border-zinc-700 px-3 py-2 text-xs text-zinc-100 shadow-lg">{toast}</div>
        </div>
      )}

      {confirm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 px-6">
          <div className="w-full max-w-sm rounded-2xl bg-zinc-900 border border-zinc-700 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">{confirm.title}</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">{confirm.body}</p>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => { const run = confirm.onConfirm; setConfirm(null); run(); }} className="flex-1 rounded-xl bg-rose-500 hover:bg-rose-400 py-2.5 text-xs font-semibold text-white">{confirm.confirmLabel}</button>
              <button type="button" onClick={() => setConfirm(null)} className="flex-1 rounded-xl bg-zinc-800 hover:bg-zinc-700 py-2.5 text-xs font-semibold text-zinc-200">Cancel</button>
            </div>
          </div>
        </div>
      )}

      <nav className="fixed bottom-0 left-0 right-0 max-w-md mx-auto bg-zinc-950/95 backdrop-blur border-t border-zinc-800 px-2 py-2 grid grid-cols-5 gap-1 z-30">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition ${tab === id ? 'text-emerald-400 bg-emerald-500/10' : 'text-zinc-500 hover:text-zinc-300'}`}
          >
            <Icon className="w-4 h-4" />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

// Restores how far down the page you were, once, after the first render. Saves it (throttled) as you scroll.
function ScrollMemory() {
  const { tab } = useApp();
  const restored = useRef(false);
  useEffect(() => {
    if (!restored.current) {
      restored.current = true;
      const y = readView().scrollY;
      if (y > 0) requestAnimationFrame(() => window.scrollTo(0, y));
    }
    let t = null;
    const save = () => {
      t = null;
      writeView({ tab, scrollY: window.scrollY || 0 });
    };
    const onScroll = () => {
      if (t === null) t = setTimeout(save, 400);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (t !== null) clearTimeout(t);
    };
  }, [tab]);
  return null;
}

export default function App() {
  return (
    <AppProvider>
      <ScrollMemory />
      <Shell />
    </AppProvider>
  );
}

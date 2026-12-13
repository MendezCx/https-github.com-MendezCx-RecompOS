import React, { useState, useEffect, useMemo } from 'react';
import {
  Activity,
  Utensils,
  Dumbbell,
  FileSpreadsheet,
  Plus,
  Trash2,
  Copy,
  Check,
  Download,
  RotateCcw,
  Trophy,
  Flame,
  Target,
  TrendingUp,
  Smartphone,
  Sparkles,
  ClipboardPaste
} from 'lucide-react';
import SnapMealButton from './components/SnapMealButton';

const DAY_TYPES = {
  'Single Session': { minCal: 1700, maxCal: 1900, desc: 'Standard single PPL session' },
  'Two-a-Day': { minCal: 2100, maxCal: 2400, desc: 'Double session energy window' },
  'Recovery / Sick Day': { minCal: 1900, maxCal: 2100, desc: 'Immune & CNS maintenance' },
  'Rest Day': { minCal: 1700, maxCal: 1900, desc: 'Active recovery & recomp deficit' }
};

const QUICK_MEALS = [
  { name: 'ON Whey (1 Scoop)', protein: 24, calories: 120, tag: 'Supplement' },
  { name: 'ON Whey (2 Scoops)', protein: 48, calories: 240, tag: 'Supplement' },
  { name: 'Chobani Nonfat Plain Greek Yogurt', protein: 14, calories: 90, tag: 'Dairy' },
  { name: 'Homemade Steak Sopes (2x)', protein: 26, calories: 460, tag: 'Meal' },
  { name: 'Bistec con Papas & White Rice', protein: 31, calories: 535, tag: 'Meal' },
  { name: 'Pressed Wellness Smoothie (296ml)', protein: 1, calories: 140, tag: 'Drink' },
  { name: 'Chicken Burrito Con Todo', protein: 58, calories: 900, tag: 'Meal' },
  { name: 'Monster Ultra Zero Sugar', protein: 0, calories: 10, tag: 'Drink' }
];

const EXERCISE_LIBRARY = [
  { name: 'Bench Press', group: 'Chest', pr: 135 },
  { name: 'Incline Dumbbell Press', group: 'Chest', pr: 60 },
  { name: 'Pec Fly Machine', group: 'Chest', pr: 935 },
  { name: 'Cable Lateral Raises', group: 'Shoulders', pr: 200 },
  { name: 'Overhead Triceps Rope Extension', group: 'Arms / Grip', pr: 720 },
  { name: 'Triceps Pushdown Shortbar', group: 'Arms / Grip', pr: 900 },
  { name: 'Incline Bench Dumbbell Curls', group: 'Arms / Grip', pr: 200 },
  { name: 'Lat Pulldown', group: 'Back', pr: 1200 },
  { name: 'Seated Cable Row', group: 'Back', pr: 1200 },
  { name: 'Leg Extension', group: 'Legs', pr: 975 },
  { name: 'Leg Curl', group: 'Legs', pr: 975 },
  { name: 'Hip Adductor', group: 'Legs', pr: 975 },
  { name: 'Hip Abductor', group: 'Legs', pr: 975 },
  { name: 'Cable Abs Crunches', group: 'Core / Abs', pr: 1120 },
  { name: 'Hanging Leg Raises', group: 'Core / Abs', pr: 0 }
];

const RECENT_HISTORY = [
  { date: '12/07', vol: 12450, sets: 18, cal: 1840, prot: 148 },
  { date: '12/08', vol: 14120, sets: 20, cal: 2180, prot: 156 },
  { date: '12/09', vol: 11890, sets: 17, cal: 1790, prot: 142 },
  { date: '12/10', vol: 13930, sets: 19, cal: 2125, prot: 138 },
  { date: '12/11', vol: 9440, sets: 16, cal: 2400, prot: 191 }
];

const BASE_LIFETIME_VOL = 280397.5;
const BASE_LIFETIME_SETS = 604;

const INITIAL_MEALS = [
  { id: 'm-init-1', name: '2 Homemade Steak Sopes', protein: 26, calories: 460, time: '09:15 AM' },
  { id: 'm-init-2', name: 'Bistec con Papas & White Rice', protein: 31, calories: 535, time: '02:30 PM' },
  { id: 'm-init-3', name: 'Pressed Wellness Smoothie (Vit C 315mg)', protein: 1, calories: 140, time: '04:15 PM' }
];

function parseMacroText(raw) {
  if (!raw || !raw.trim()) return [];
  const lines = raw
    .split(/\n|;/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed = [];
  for (const line of lines) {
    const calMatch = line.match(/(\d+(?:\.\d+)?)\s*(?:kcal|calories|cal)\b/i);
    const protMatch =
      line.match(/(\d+(?:\.\d+)?)\s*g\s*(?:protein|prot|p)\b/i) ||
      line.match(/protein[:\s]+(\d+(?:\.\d+)?)\s*g?/i);

    if (calMatch || protMatch) {
      const calories = calMatch ? Math.round(Number(calMatch[1])) : 0;
      const protein = protMatch ? Math.round(Number(protMatch[1])) : 0;

      let cleanName = line
        .replace(/^[-*•\d.)]+\s*/, '')
        .replace(/\*\*/g, '')
        .replace(/\([^)]*(?:kcal|cal|protein|g)[^)]*\)/gi, '')
        .replace(/~?\d+(?:\.\d+)?\s*(?:kcal|calories|cal)\b/gi, '')
        .replace(/~?\d+(?:\.\d+)?\s*g\s*(?:protein|prot|p)\b/gi, '')
        .replace(/protein[:\s]+~?\d+(?:\.\d+)?\s*g?/gi, '')
        .replace(/[|•:\-–—]+\s*$/g, '')
        .replace(/^\s*[|•:\-–—]+/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim();

      if (!cleanName || cleanName.length < 2) {
        cleanName = 'Pasted Meal Estimate';
      }

      parsed.push({ name: cleanName, protein, calories });
    }
  }
  return parsed;
}

export default function App() {
  const [tab, setTab] = useState('nutrition');
  const [dateStr, setDateStr] = useState('2026-12-12');
  const [dayType, setDayType] = useState('Recovery / Sick Day');
  const [splitFocus, setSplitFocus] = useState('Rest / Recovery');
  const [weightLbs, setWeightLbs] = useState('161.0');

  const [meals, setMeals] = useState(() => {
    try {
      const saved = localStorage.getItem('recompos_meals_v2');
      return saved ? JSON.parse(saved) : INITIAL_MEALS;
    } catch {
      return INITIAL_MEALS;
    }
  });

  const [sets, setSets] = useState(() => {
    try {
      const saved = localStorage.getItem('recompos_sets_v2');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Quick Paste Estimate State
  const [pasteBox, setPasteBox] = useState('');
  const [pasteFeedback, setPasteFeedback] = useState('');

  // Manual Food State
  const [mealName, setMealName] = useState('');
  const [mealProt, setMealProt] = useState('');
  const [mealCal, setMealCal] = useState('');

  // Workout State
  const [selectedEx, setSelectedEx] = useState(EXERCISE_LIBRARY[0].name);
  const [setWeight, setSetWeight] = useState('');
  const [setReps, setSetReps] = useState('');
  const [copiedType, setCopiedType] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem('recompos_meals_v2', JSON.stringify(meals));
    } catch {}
  }, [meals]);

  useEffect(() => {
    try {
      localStorage.setItem('recompos_sets_v2', JSON.stringify(sets));
    } catch {}
  }, [sets]);

  const totals = useMemo(() => {
    const calories = meals.reduce((acc, m) => acc + Number(m.calories || 0), 0);
    const protein = meals.reduce((acc, m) => acc + Number(m.protein || 0), 0);
    const sessionSets = sets.length;
    const sessionVol = sets.reduce((acc, s) => acc + Number(s.volume || 0), 0);
    return {
      calories,
      protein,
      sessionSets,
      sessionVol,
      cumulativeVol: BASE_LIFETIME_VOL + sessionVol,
      cumulativeSets: BASE_LIFETIME_SETS + sessionSets
    };
  }, [meals, sets]);

  const targetWindow = DAY_TYPES[dayType] || DAY_TYPES['Recovery / Sick Day'];
  const proteinFloorHit = totals.protein >= 130;
  const proteinPct = Math.min(100, Math.round((totals.protein / 150) * 100));
  const calPct = Math.min(100, Math.round((totals.calories / targetWindow.maxCal) * 100));

  const parsedPreview = useMemo(() => parseMacroText(pasteBox), [pasteBox]);

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setPasteBox(text);
      }
    } catch {
      setPasteFeedback('Tap inside the box and paste manually.');
      setTimeout(() => setPasteFeedback(''), 2500);
    }
  };

  const handleLogParsedItems = () => {
    if (parsedPreview.length === 0) return;
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const newEntries = parsedPreview.map((item, idx) => ({
      id: `m-paste-${Date.now()}-${idx}`,
      name: item.name,
      protein: item.protein,
      calories: item.calories,
      time: now
    }));
    setMeals((prev) => [...prev, ...newEntries]);
    setPasteBox('');
    setPasteFeedback(`Logged ${newEntries.length} item${newEntries.length > 1 ? 's' : ''}!`);
    setTimeout(() => setPasteFeedback(''), 2500);
  };

  const handleScannedMeal = (scanned) => {
    const normalizedMeal = {
      id: scanned.id || `m-scan-${Date.now()}`,
      name: scanned.name || 'Scanned Meal',
      protein: Number(scanned.protein) || 0,
      calories: Number(scanned.calories) || 0,
      time:
        scanned.time ||
        scanned.timestamp ||
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
    setMeals((prev) => [...prev, normalizedMeal]);
  };

  const handleAddMeal = (e) => {
    e.preventDefault();
    if (!mealName.trim()) return;
    const newMeal = {
      id: `m-${Date.now()}`,
      name: mealName.trim(),
      protein: Number(mealProt) || 0,
      calories: Number(mealCal) || 0,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
    setMeals((prev) => [...prev, newMeal]);
    setMealName('');
    setMealProt('');
    setMealCal('');
  };

  const handleQuickMeal = (preset) => {
    setMeals((prev) => [
      ...prev,
      {
        id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: preset.name,
        protein: preset.protein,
        calories: preset.calories,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }
    ]);
  };

  const handleAddSet = (e) => {
    e.preventDefault();
    const w = Number(setWeight) || 0;
    const r = Number(setReps) || 0;
    if (r <= 0) return;
    const meta = EXERCISE_LIBRARY.find((item) => item.name === selectedEx) || {
      name: selectedEx,
      group: 'General',
      pr: 0
    };
    const vol = w * r;
    const isPr = meta.pr > 0 && vol > meta.pr;
    const newSet = {
      id: `s-${Date.now()}`,
      exercise: meta.name,
      group: meta.group,
      weight: w,
      reps: r,
      volume: vol,
      isPr
    };
    setSets((prev) => [...prev, newSet]);
    setSetReps('');
  };

  const handleRepeatLastSet = () => {
    if (sets.length === 0) return;
    const last = sets[sets.length - 1];
    setSets((prev) => [
      ...prev,
      { ...last, id: `s-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }
    ]);
  };

  const dailyLogRowTSV = useMemo(() => {
    const notes = `${dayType} ${splitFocus} (${totals.sessionSets} sets, ${totals.sessionVol.toFixed(
      1
    )} lbs); ${totals.protein}g protein / ${totals.calories} kcal (${meals
      .map((m) => m.name)
      .join(', ')})`;
    return [
      dateStr,
      dayType,
      splitFocus,
      totals.sessionSets,
      totals.sessionVol.toFixed(1),
      totals.cumulativeVol.toFixed(1),
      totals.calories,
      totals.protein,
      `${targetWindow.minCal.toLocaleString()} - ${targetWindow.maxCal.toLocaleString()}`,
      proteinFloorHit ? 'HIT (130g+)' : 'IN PROGRESS',
      weightLbs,
      notes
    ].join('\t');
  }, [dateStr, dayType, splitFocus, totals, targetWindow, proteinFloorHit, weightLbs, meals]);

  const liftDetailsTSV = useMemo(() => {
    return sets
      .map((s, idx) =>
        [dateStr, s.exercise, s.group, idx + 1, s.weight, s.reps, s.volume].join('\t')
      )
      .join('\n');
  }, [sets, dateStr]);

  const copyText = (text, label) => {
    navigator.clipboard?.writeText(text);
    setCopiedType(label);
    setTimeout(() => setCopiedType(''), 2000);
  };

  const downloadCSV = () => {
    const header =
      'Date,Day_Type,Split_Focus,Total_Sets,Session_Vol_lbs,Cumulative_Vol_lbs,Calories,Protein_g,Target_Cal_Range,Protein_Floor_Check,Weight_lbs\n';
    const row = dailyLogRowTSV.split('\t').slice(0, 11).join(',');
    const blob = new Blob([header + row], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `RecompOS_${dateStr}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const resetToday = () => {
    setMeals([]);
    setSets([]);
  };

  const muscleBreakdown = useMemo(() => {
    const map = {};
    sets.forEach((s) => {
      if (!map[s.group]) map[s.group] = { sets: 0, vol: 0 };
      map[s.group].sets += 1;
      map[s.group].vol += s.volume;
    });
    return Object.entries(map);
  }, [sets]);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 pb-24 max-w-md mx-auto border-x border-zinc-900">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-zinc-950/90 backdrop-blur border-b border-zinc-800/80 px-4 py-3 flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <h1 className="font-bold tracking-tight text-base text-white">RecompOS</h1>
            <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              161 lb Goal
            </span>
          </div>
          <p className="text-xs text-zinc-400 mt-0.5">
            {dateStr} • {dayType}
          </p>
        </div>
        <button
          onClick={resetToday}
          title="Clear Today"
          className="p-2 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-zinc-200"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </header>

      {/* Main Content */}
      <main className="p-4 space-y-4">
        {tab === 'dashboard' && (
          <>
            {/* Day Mode Selector */}
            <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-400">Active Day Protocol</span>
                <span className="text-xs font-semibold text-emerald-400">
                  {targetWindow.minCal.toLocaleString()}–{targetWindow.maxCal.toLocaleString()} kcal
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {Object.keys(DAY_TYPES).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => setDayType(mode)}
                    className={`text-left px-2.5 py-2 rounded-xl border text-xs transition ${
                      dayType === mode
                        ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-200 font-semibold'
                        : 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            {/* Primary Macro Gauges */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span className="flex items-center gap-1">
                    <Target className="w-3.5 h-3.5 text-emerald-400" /> Protein
                  </span>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                      proteinFloorHit
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {proteinFloorHit ? 'HIT 130g+' : `${Math.max(0, 130 - totals.protein)}g left`}
                  </span>
                </div>
                <div className="text-2xl font-bold text-white">
                  {totals.protein}
                  <span className="text-xs font-normal text-zinc-400"> / 150g</span>
                </div>
                <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 rounded-full transition-all"
                    style={{ width: `${proteinPct}%` }}
                  />
                </div>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span className="flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5 text-sky-400" /> Calories
                  </span>
                  <span className="text-[10px] font-semibold text-zinc-400">
                    {Math.max(0, targetWindow.maxCal - totals.calories)} left
                  </span>
                </div>
                <div className="text-2xl font-bold text-white">
                  {totals.calories.toLocaleString()}
                  <span className="text-xs font-normal text-zinc-400">
                    {' '}
                    / {targetWindow.maxCal.toLocaleString()}
                  </span>
                </div>
                <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      totals.calories > targetWindow.maxCal ? 'bg-amber-400' : 'bg-sky-400'
                    }`}
                    style={{ width: `${calPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Lifetime & Today Tonnage KPIs */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-400" /> Lifetime & Session Volume
                </span>
                <span className="text-xs text-zinc-400">{totals.cumulativeSets} total sets</span>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="bg-zinc-950/70 border border-zinc-800/80 rounded-xl p-3">
                  <div className="text-[11px] text-zinc-400">Cumulative Tonnage</div>
                  <div className="text-lg font-bold text-emerald-300 mt-0.5">
                    {totals.cumulativeVol.toLocaleString()} lbs
                  </div>
                </div>
                <div className="bg-zinc-950/70 border border-zinc-800/80 rounded-xl p-3">
                  <div className="text-[11px] text-zinc-400">Today&apos;s Session</div>
                  <div className="text-lg font-bold text-white mt-0.5">
                    {totals.sessionVol.toLocaleString()} lbs
                  </div>
                  <div className="text-[10px] text-zinc-400">{totals.sessionSets} sets logged</div>
                </div>
              </div>
            </div>

            {/* 5-Day Volume History */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Recent Sessions (12/07 – 12/11)
                </h2>
                <span className="text-[11px] text-emerald-400 font-medium">Synced</span>
              </div>
              <div className="space-y-2">
                {RECENT_HISTORY.map((d) => (
                  <div key={d.date} className="flex items-center gap-2.5 text-xs">
                    <span className="w-11 font-mono text-zinc-400">{d.date}</span>
                    <div className="flex-1 h-2.5 bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-500 to-sky-400 rounded-full"
                        style={{ width: `${Math.min(100, Math.round((d.vol / 15000) * 100))}%` }}
                      />
                    </div>
                    <span className="w-20 text-right font-medium text-zinc-200">
                      {d.vol.toLocaleString()} lb
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {tab === 'nutrition' && (
          <>
            {/* AI Camera Meal Scanner */}
            <SnapMealButton onAddMeal={handleScannedMeal} />

            {/* Hybrid Smart Paste Box */}
            <div className="bg-gradient-to-br from-emerald-950/50 via-zinc-900 to-zinc-900 border border-emerald-500/30 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> Quick Paste Estimate
                </h2>
                <button
                  type="button"
                  onClick={handlePasteFromClipboard}
                  className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 flex items-center gap-1 transition"
                >
                  <ClipboardPaste className="w-3 h-3" /> Paste Clipboard
                </button>
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Copy any meal estimate from Gemini chat (e.g.,{' '}
                <span className="text-zinc-300">“Bistec con Papas: 31g protein, 535 kcal”</span>) and paste below to auto-extract &amp; log.
              </p>
              <textarea
                rows={2}
                placeholder="Paste meal text or multi-line summary here..."
                value={pasteBox}
                onChange={(e) => setPasteBox(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950/90 border border-zinc-800 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
              />

              {parsedPreview.length > 0 && (
                <div className="bg-zinc-950/90 border border-emerald-500/30 rounded-xl p-2.5 space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                    Detected ({parsedPreview.length})
                  </div>
                  {parsedPreview.map((p, idx) => (
                    <div key={idx} className="flex items-center justify-between text-xs">
                      <span className="text-zinc-200 truncate pr-2">{p.name}</span>
                      <span className="text-emerald-300 font-semibold shrink-0">
                        {p.protein}g P • {p.calories} kcal
                      </span>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={handleLogParsedItems}
                    className="w-full mt-1.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-xs flex items-center justify-center gap-1 transition"
                  >
                    <Plus className="w-3.5 h-3.5" /> Auto-Log Detected Item{parsedPreview.length > 1 ? 's' : ''}
                  </button>
                </div>
              )}

              {pasteFeedback && (
                <div className="text-[11px] text-emerald-400 font-medium">{pasteFeedback}</div>
              )}
            </div>

            {/* Quick-Add Staples */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  One-Tap Staples
                </h2>
                <span className="text-xs text-emerald-400 font-semibold">
                  {totals.protein}g P • {totals.calories} kcal
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {QUICK_MEALS.map((item) => (
                  <button
                    key={item.name}
                    onClick={() => handleQuickMeal(item)}
                    className="text-left p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 hover:border-emerald-500/50 active:scale-[0.99] transition"
                  >
                    <div className="text-xs font-medium text-zinc-100 line-clamp-1">
                      {item.name}
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-1 flex items-center justify-between">
                      <span className="text-emerald-400 font-semibold">{item.protein}g P</span>
                      <span>{item.calories} kcal</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Food Entry */}
            <form
              onSubmit={handleAddMeal}
              className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-3"
            >
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Manual Food Entry
              </h2>
              <input
                type="text"
                placeholder="e.g., Chicken Soup + Shredded Breast"
                value={mealName}
                onChange={(e) => setMealName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  placeholder="Protein (g)"
                  value={mealProt}
                  onChange={(e) => setMealProt(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
                />
                <input
                  type="number"
                  placeholder="Calories"
                  value={mealCal}
                  onChange={(e) => setMealCal(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-semibold text-sm flex items-center justify-center gap-1.5 transition"
              >
                <Plus className="w-4 h-4" /> Log Food
              </button>
            </form>

            {/* Today's Food Log */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Today&apos;s Intake ({meals.length})
              </h2>
              {meals.length === 0 ? (
                <p className="text-xs text-zinc-500 py-3 text-center">No meals logged yet today.</p>
              ) : (
                <div className="divide-y divide-zinc-800/80">
                  {meals.map((m) => (
                    <div key={m.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-medium text-zinc-100">{m.name}</div>
                        <div className="text-xs text-zinc-400">
                          <span className="text-emerald-400 font-semibold">{m.protein}g P</span> •{' '}
                          {m.calories} kcal • {m.time}
                        </div>
                      </div>
                      <button
                        onClick={() => setMeals((prev) => prev.filter((x) => x.id !== m.id))}
                        className="p-1.5 text-zinc-500 hover:text-rose-400"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'workout' && (
          <>
            {/* Split Focus & Set Logger */}
            <form
              onSubmit={handleAddSet}
              className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Log Working Set
                </h2>
                <span className="text-xs font-semibold text-emerald-400">
                  {totals.sessionVol.toLocaleString()} lbs
                </span>
              </div>

              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Session Split</label>
                <input
                  type="text"
                  value={splitFocus}
                  onChange={(e) => setSplitFocus(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Exercise</label>
                <select
                  value={selectedEx}
                  onChange={(e) => setSelectedEx(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                >
                  {EXERCISE_LIBRARY.map((ex) => (
                    <option key={ex.name} value={ex.name}>
                      {ex.name} ({ex.group})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="2.5"
                  placeholder="Weight (lbs)"
                  value={setWeight}
                  onChange={(e) => setSetWeight(e.target.value)}
                  className="px-3 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
                />
                <input
                  type="number"
                  placeholder="Reps"
                  value={setReps}
                  onChange={(e) => setSetReps(e.target.value)}
                  className="px-3 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm flex items-center justify-center gap-1.5 transition"
                >
                  <Plus className="w-4 h-4" /> Add Set
                </button>
                {sets.length > 0 && (
                  <button
                    type="button"
                    onClick={handleRepeatLastSet}
                    className="px-3.5 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold"
                  >
                    Repeat
                  </button>
                )}
              </div>
            </form>

            {/* Muscle Group Summary */}
            {muscleBreakdown.length > 0 && (
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Session Muscle Breakdown
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {muscleBreakdown.map(([grp, stat]) => (
                    <div
                      key={grp}
                      className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800/80 text-xs"
                    >
                      <div className="text-zinc-400">{grp}</div>
                      <div className="font-bold text-white mt-0.5">
                        {stat.sets} sets • {stat.vol.toLocaleString()} lb
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Logged Sets List */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Today&apos;s Sets ({sets.length})
              </h2>
              {sets.length === 0 ? (
                <p className="text-xs text-zinc-500 py-3 text-center">
                  No sets logged yet. Pick an exercise above to start!
                </p>
              ) : (
                <div className="divide-y divide-zinc-800/80">
                  {sets.map((s, i) => (
                    <div key={s.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-medium text-zinc-100 flex items-center gap-1.5">
                          <span className="text-xs font-mono text-zinc-500">#{i + 1}</span>
                          {s.exercise}
                          {s.isPr && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                              <Trophy className="w-2.5 h-2.5" /> PR
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-400">
                          {s.weight} lbs × {s.reps} reps ={' '}
                          <span className="text-emerald-400 font-semibold">
                            {s.volume.toLocaleString()} lbs
                          </span>
                        </div>
                      </div>
                      <button
                        onClick={() => setSets((prev) => prev.filter((x) => x.id !== s.id))}
                        className="p-1.5 text-zinc-500 hover:text-rose-400"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'sync' && (
          <div className="space-y-4">
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Google Sheet Export (Workout & Nutrition Tracker)
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] text-zinc-400 block mb-1">Date</label>
                  <input
                    type="text"
                    value={dateStr}
                    onChange={(e) => setDateStr(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-zinc-400 block mb-1">Morning Weight (lbs)</label>
                  <input
                    type="text"
                    value={weightLbs}
                    onChange={(e) => setWeightLbs(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
                  />
                </div>
              </div>

              <button
                onClick={() => copyText(dailyLogRowTSV, 'daily')}
                className="w-full py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition"
              >
                {copiedType === 'daily' ? (
                  <>
                    <Check className="w-4 h-4" /> Copied Daily_Log Row!
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" /> Copy Daily_Log Row (Paste into Sheet)
                  </>
                )}
              </button>

              <button
                onClick={() => copyText(liftDetailsTSV || 'No sets logged', 'lifts')}
                className="w-full py-2.5 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-semibold text-xs flex items-center justify-center gap-1.5 transition"
              >
                {copiedType === 'lifts' ? (
                  <>
                    <Check className="w-4 h-4" /> Copied Lift_Details Rows!
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" /> Copy Lift_Details Rows ({sets.length} sets)
                  </>
                )}
              </button>

              <button
                onClick={downloadCSV}
                className="w-full py-2.5 px-3 rounded-xl bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-zinc-300 font-semibold text-xs flex items-center justify-center gap-1.5 transition"
              >
                <Download className="w-4 h-4" /> Download CSV Backup
              </button>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-2 text-xs text-zinc-400">
              <div className="font-semibold text-zinc-200 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-emerald-400" /> Android APK Build Ready
              </div>
              <p>
                This project is configured for Capacitor (<code className="text-emerald-300">com.recompos.tracker</code>). Run{' '}
                <code className="text-zinc-200">npm install && npm run android:init</code> to generate the Android Studio project and build your APK.
              </p>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Tab Bar */}
      <nav className="fixed bottom-0 left-0 right-0 max-w-md mx-auto bg-zinc-950/95 backdrop-blur border-t border-zinc-800 px-2 py-2 grid grid-cols-4 gap-1 z-30">
        {[
          { id: 'dashboard', label: 'Dashboard', icon: Activity },
          { id: 'nutrition', label: 'Nutrition', icon: Utensils },
          { id: 'workout', label: 'Workout', icon: Dumbbell },
          { id: 'sync', label: 'Sheet Sync', icon: FileSpreadsheet }
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition ${
              tab === id ? 'text-emerald-400 bg-emerald-500/10' : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <Icon className="w-4 h-4" />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
import React, { useState } from 'react';
import { Copy, Pencil, Save } from 'lucide-react';
import { Btn, Card, Modal, Segmented, inputCls, Empty } from '../components/ui';
import { useApp } from '../state';
import { dayStats } from '../derived';
import { proteinGapSuggestions } from '../logic/foods';
import { EditMealModal } from '../components/EditModals';
import { FrequentPanel, ScanPanel, DescribePanel, BarcodePanel, PastePanel, ManualPanel, FoodsManager } from '../components/NutritionPanels';

const MODES = [
  { id: 'quick', label: 'Frequent' },
  { id: 'scan', label: '📷 Scan' },
  { id: 'describe', label: '✨ Describe' },
  { id: 'barcode', label: 'Barcode' },
  { id: 'paste', label: 'Paste' },
  { id: 'manual', label: 'Manual' }
];

function ProteinGap() {
  const { foods, logMeals, showToast } = useApp();
  const st = dayStats(useApp());
  const gap = st.proteinFloor - st.protein;
  if (st.meals.length === 0 && gap <= 0) return null;
  if (gap <= 0) {
    return (
      <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
        Protein floor reached ({st.protein}g of {st.proteinFloor}g). Nice.
      </div>
    );
  }
  const room = st.targetWindow.maxCal - st.calories;
  const ideas = proteinGapSuggestions(foods, gap, room);
  return (
    <Card title="Protein gap">
      <div className="flex items-end justify-between">
        <div>
          <div className="text-2xl font-bold text-white">{gap}g</div>
          <div className="text-[11px] text-zinc-400">to your {st.proteinFloor}g floor • {Math.max(0, room)} kcal left</div>
        </div>
      </div>
      {ideas.length === 0 ? (
        <Empty>Save a few higher-protein foods and suggestions will show up here.</Empty>
      ) : (
        <div className="space-y-1.5">
          {ideas.map((c, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                logMeals(c.items.map((f) => ({ name: f.name, protein: f.protein, calories: f.calories, carbs: f.carbs, fats: f.fats })));
                showToast(`Logged ${c.items.map((f) => f.name).join(' + ')}`);
              }}
              className="w-full flex items-center justify-between gap-2 rounded-xl bg-zinc-950 border border-zinc-800 hover:border-emerald-500/50 px-3 py-2 text-left"
            >
              <span className="min-w-0">
                <span className="block truncate text-xs text-zinc-100">{c.items.map((f) => f.name).join(' + ')}</span>
                <span className={`text-[10px] ${c.fitsCalories ? 'text-zinc-500' : 'text-amber-400'}`}>
                  {c.calories} kcal{c.fitsCalories ? '' : ' (over your calorie range)'}{c.partial ? ' • partial' : ''}
                </span>
              </span>
              <span className="shrink-0 text-xs font-semibold text-emerald-300">+{c.protein}g</span>
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}

export default function Nutrition() {
  const app = useApp();
  const { day, copyPreviousMeals, saveFood, showToast, today, viewDate } = app;
  const meals = day.meals;
  const st = dayStats(app);
  const [mode, setMode] = useState('quick');
  const [edit, setEdit] = useState(null);
  const [select, setSelect] = useState(false);
  const [picked, setPicked] = useState({});
  const [comboName, setComboName] = useState(null);

  const chosen = meals.filter((m) => picked[m.id]);
  const saveCombo = () => {
    const sum = (k) => chosen.reduce((a, m) => a + (Number(m[k]) || 0), 0);
    saveFood({ name: comboName.trim(), kind: 'meal', protein: sum('protein'), calories: sum('calories'), carbs: sum('carbs'), fats: sum('fats'), items: chosen.map((m) => m.name) });
    showToast(`Saved "${comboName.trim()}" to My Foods`);
    setComboName(null);
    setSelect(false);
    setPicked({});
  };

  return (
    <>
      <ProteinGap />

      <Card
        title="Log food"
        right={
          <Btn variant="outline" className="py-1" onClick={copyPreviousMeals}>
            <Copy className="w-3 h-3" /> Copy {viewDate === today ? 'yesterday' : 'previous day'}
          </Btn>
        }
      >
        <Segmented options={MODES} value={mode} onChange={setMode} />
        {mode === 'quick' && <FrequentPanel />}
        {mode === 'scan' && <ScanPanel />}
        {mode === 'describe' && <DescribePanel />}
        {mode === 'barcode' && <BarcodePanel />}
        {mode === 'paste' && <PastePanel />}
        {mode === 'manual' && <ManualPanel />}
      </Card>

      <Card
        title={`${viewDate === today ? "Today's" : viewDate} Intake (${meals.length})`}
        right={
          meals.length > 1 && (
            <button type="button" onClick={() => { setSelect(!select); setPicked({}); }} className="text-[11px] text-zinc-400">
              {select ? 'Done' : 'Select'}
            </button>
          )
        }
      >
        <div className="text-xs font-semibold text-emerald-400">
          {st.protein}g P • {st.calories} kcal
        </div>
        {meals.length === 0 ? (
          <Empty>No meals logged yet today.</Empty>
        ) : (
          <div className="divide-y divide-zinc-800/80">
            {meals.map((m) => (
              <div key={m.id} className="py-2.5 flex items-center justify-between gap-2">
                {select && (
                  <input type="checkbox" aria-label={`Select ${m.name}`} checked={!!picked[m.id]} onChange={(e) => setPicked({ ...picked, [m.id]: e.target.checked })} className="accent-emerald-500" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-zinc-100">{m.name}</div>
                  <div className="text-xs text-zinc-400">
                    <span className="text-emerald-400 font-semibold">{m.protein}g P</span> • {m.calories} kcal • {m.time}
                  </div>
                </div>
                <button type="button" aria-label={`Edit ${m.name}`} onClick={() => setEdit(m)} className="p-1.5 text-zinc-500 hover:text-zinc-200">
                  <Pencil className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
        {select && chosen.length > 0 && (
          <Btn variant="primary" className="w-full" onClick={() => setComboName('')}>
            <Save className="w-3.5 h-3.5" /> Save {chosen.length} as one meal
          </Btn>
        )}
      </Card>

      <FoodsManager />

      {edit && <EditMealModal meal={edit} onClose={() => setEdit(null)} />}
      {comboName !== null && (
        <Modal title="Save as meal" onClose={() => setComboName(null)}>
          <input aria-label="Meal combo name" autoFocus className={inputCls} placeholder="e.g. Morning breakfast" value={comboName} onChange={(e) => setComboName(e.target.value)} />
          <Btn variant="primary" className="w-full" disabled={!comboName.trim()} onClick={saveCombo}>
            Save
          </Btn>
        </Modal>
      )}
    </>
  );
}

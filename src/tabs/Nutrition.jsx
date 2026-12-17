import React, { useState } from 'react';
import { Copy, Pencil, Save } from 'lucide-react';
import { Btn, Card, Modal, Segmented, inputCls, Empty } from '../components/ui';
import { useApp } from '../state';
import { dayStats } from '../derived';
import { proteinGapSuggestions } from '../logic/foods';
import { macroGap, macroTotals } from '../logic/macros';
import { groupMeals, groupTotals, nextMealName, cleanGroup } from '../logic/mealGroups';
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
  const { foods, logMeals, showToast, settings, setSetting } = useApp();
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
  const chosen = (settings.quickAddIds || []).map((id) => foods.find((f) => f.id === id)).filter(Boolean);
  const ideas = chosen.length
    ? chosen.map((f) => ({ items: [f], protein: f.protein, calories: f.calories, fitsCalories: f.calories <= room + 100, partial: f.protein < gap }))
    : proteinGapSuggestions(foods, gap, room);
  const setQuick = (ids) => setSetting('quickAddIds', ids.slice(0, 6));
  return (
    <Card title="Macro gap">
      <div className="flex items-end justify-between">
        <div>
          <div className="text-2xl font-bold text-white">{gap}g</div>
          <div className="text-[11px] text-zinc-400">protein to your {st.proteinFloor}g floor • {Math.max(0, room)} kcal left</div>
        </div>
      </div>
      {[['Carbs', macroTotals(st.meals).carbs, settings.carbGoal], ['Fats', macroTotals(st.meals).fats, settings.fatGoal]].map(([label, total, goal]) => {
        const g = macroGap(total, goal);
        return g ? <div key={label} className="text-[11px] text-zinc-400">{label}: {g.remaining > 0 ? `${g.remaining}g left` : `${g.over}g over`} of {g.goal}g goal</div> : null;
      })}
      <div className="space-y-1.5 rounded-xl border border-zinc-800 bg-zinc-950 p-2">
        <div className="flex items-center justify-between text-[11px] text-zinc-400">
          <span>Quick add {chosen.length ? `(${chosen.length} chosen)` : '(automatic suggestions)'}</span>
          {chosen.length > 0 && <button type="button" className="text-zinc-500 hover:text-zinc-300" onClick={() => setQuick([])}>Use suggestions</button>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {chosen.map((f) => (
            <span key={f.id} className="inline-flex items-center gap-1 rounded-full border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-200">
              {f.name}
              <button type="button" aria-label={`Remove ${f.name} from quick add`} onClick={() => setQuick(chosen.filter((c) => c.id !== f.id).map((c) => c.id))} className="text-zinc-500 hover:text-rose-300">×</button>
            </span>
          ))}
        </div>
        {chosen.length < 6 && foods.some((f) => !chosen.some((c) => c.id === f.id)) && (
          <select aria-label="Add a food to quick add" value="" onChange={(e) => e.target.value && setQuick([...chosen.map((c) => c.id), e.target.value])} className={inputCls}>
            <option value="">+ Add a saved food...</option>
            {foods.filter((f) => !chosen.some((c) => c.id === f.id)).map((f) => (
              <option key={f.id} value={f.id}>{f.name} ({f.protein}g P)</option>
            ))}
          </select>
        )}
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
  const { day, copyPreviousMeals, saveFood, showToast, today, viewDate, settings, updateMeal } = app;
  const meals = day.meals;
  const st = dayStats(app);
  const [mode, setMode] = useState('quick');
  const [edit, setEdit] = useState(null);
  const [select, setSelect] = useState(false);
  const [picked, setPicked] = useState({});
  const [comboName, setComboName] = useState(null);
  const [plateName, setPlateName] = useState(null);
  const existingPlates = [...new Set(meals.map((m) => m.group).filter(Boolean))];

  const chosen = meals.filter((m) => picked[m.id]);
  const [openPlates, setOpenPlates] = useState({});
  const renderMeal = (m) => (
    <div key={m.id} className="py-2.5 flex items-center justify-between gap-2">
      {select && (
        <input type="checkbox" aria-label={`Select ${m.name}`} checked={!!picked[m.id]} onChange={(e) => setPicked({ ...picked, [m.id]: e.target.checked })} className="accent-emerald-500" />
      )}
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-zinc-100">{m.name}</div>
        <div className="text-xs text-zinc-400">
          <span className="text-emerald-400 font-semibold">{m.protein}g P</span> • {m.calories} kcal
          {(settings.carbGoal > 0 || settings.fatGoal > 0) && (m.carbs || m.fats) ? <span> • {Number(m.carbs) || 0}g C • {Number(m.fats) || 0}g F</span> : null} • {m.time}
        </div>
      </div>
      <button type="button" aria-label={`Edit ${m.name}`} onClick={() => setEdit(m)} className="p-1.5 text-zinc-500 hover:text-zinc-200">
        <Pencil className="w-4 h-4" />
      </button>
    </div>
  );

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
          {(settings.carbGoal > 0 || settings.fatGoal > 0) && (
            <span className="text-zinc-300"> • {macroTotals(meals).carbs}g C • {macroTotals(meals).fats}g F</span>
          )}
        </div>
        {meals.length === 0 ? (
          <Empty>No meals logged yet today.</Empty>
        ) : (
          <div className="divide-y divide-zinc-800/80">
            {groupMeals(meals).map((entry) => {
              if (entry.kind === 'single') return renderMeal(entry.meals[0]);
              const t = groupTotals(entry.meals);
              const isOpen = !!openPlates[entry.name];
              return (
                <div key={entry.key} className="py-2.5">
                  <button type="button" aria-expanded={isOpen} onClick={() => setOpenPlates({ ...openPlates, [entry.name]: !isOpen })} className="w-full flex items-center justify-between gap-2 text-left">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-zinc-100">{entry.name} <span className="text-[11px] text-zinc-500">({entry.meals.length} items)</span></span>
                      <span className="text-xs text-zinc-400"><span className="text-emerald-400 font-semibold">{t.protein}g P</span> • {t.calories} kcal</span>
                    </span>
                    <span className="text-zinc-500 text-xs">{isOpen ? '▴' : '▾'}</span>
                  </button>
                  {isOpen && <div className="mt-2 ml-3 border-l border-zinc-800 pl-3 divide-y divide-zinc-800/80">{entry.meals.map((m) => renderMeal(m))}</div>}
                </div>
              );
            })}
          </div>
        )}
        {select && chosen.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            <Btn variant="outline" className="w-full" onClick={() => setPlateName(nextMealName(existingPlates))}>
              Group as plate
            </Btn>
            <Btn variant="primary" className="w-full" onClick={() => setComboName('')}>
            <Save className="w-3.5 h-3.5" /> Save {chosen.length} as one meal
          </Btn>
          </div>
        )}
      </Card>

      <FoodsManager />

      {edit && <EditMealModal meal={edit} onClose={() => setEdit(null)} />}
      {plateName !== null && (
        <Modal title="Group as plate" onClose={() => setPlateName(null)}>
          <p className="text-[11px] text-zinc-400">These {chosen.length} items will show as one plate you can open and close. The name is editable.</p>
          <input aria-label="Plate name" autoFocus maxLength={40} className={inputCls} value={plateName} onChange={(e) => setPlateName(e.target.value)} />
          <Btn
            variant="primary"
            className="w-full"
            disabled={!cleanGroup(plateName)}
            onClick={() => {
              const name = cleanGroup(plateName);
              chosen.forEach((m) => updateMeal(m.id, { group: name }));
              setPicked({});
              setSelect(false);
              setPlateName(null);
              showToast(`Grouped ${chosen.length} items as ${name}`);
            }}
          >
            Group them
          </Btn>
        </Modal>
      )}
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

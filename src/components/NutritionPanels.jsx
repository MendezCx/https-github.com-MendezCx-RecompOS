import React, { useMemo, useState } from 'react';
import { Sparkles, ClipboardPaste, Plus, Trash2, ScanBarcode, Camera as CameraIcon, Pencil } from 'lucide-react';
import { PhotoSourceButtons } from './PhotoPick';
import { Btn, Card, Modal, NumField, Segmented, inputCls } from './ui';
import { useApp } from '../state';
import { parseMacroText } from '../logic/parse';
import { frequentFoods, foodKey } from '../logic/foods';
import { getKey, setKey, mealsFromImage, mealsFromText, barcodeFromImage, lookupBarcode } from '../gemini';

const intOrZero = (v) => Math.round(Number(v) || 0);

// ---------- Gemini key ----------
export function GeminiKey() {
  const [key, setK] = useState(getKey());
  const [open, setOpen] = useState(!getKey());
  return (
    <div className="space-y-2">
      <button type="button" onClick={() => setOpen(!open)} className="text-[11px] text-zinc-400 underline underline-offset-2">
        {key ? 'Gemini key saved. Change it' : 'Add your Gemini API key'}
      </button>
      {open && (
        <input
          type="password"
          aria-label="Gemini API key"
          placeholder="Paste Gemini API Key (AIza...)"
          value={key}
          onChange={(e) => {
            setK(e.target.value);
            setKey(e.target.value);
            if (e.target.value.trim()) setOpen(false);
          }}
          className={inputCls}
        />
      )}
    </div>
  );
}

// ---------- Editable review list (used by scan / describe / barcode / paste) ----------
export function ReviewItems({ items: initial, note, onSave, onCancel }) {
  const [items, setItems] = useState(initial);
  const set = (i, k, v) => setItems((prev) => prev.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  const total = items.reduce((a, it) => ({ cal: a.cal + intOrZero(it.calories), p: a.p + intOrZero(it.protein) }), { cal: 0, p: 0 });
  // Calories/protein the parser could not find stay blank and must be filled in (type 0 if truly none).
  const blank = (v) => v === null || v === undefined || v === '';
  const missing = items.some((it) => blank(it.calories) || blank(it.protein));
  return (
    <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-zinc-950/70 p-3">
      {note && <p className="text-[11px] text-zinc-400">{note}</p>}
      {items.map((it, i) => (
        <div key={i} className="space-y-1.5 border-b border-zinc-800/70 pb-2 last:border-0">
          <div className="flex gap-2">
            <input aria-label="Name" className={inputCls} value={it.name} onChange={(e) => set(i, 'name', e.target.value)} />
            {items.length > 1 && (
              <button type="button" aria-label="Remove item" onClick={() => setItems(items.filter((_, j) => j !== i))} className="text-zinc-500 hover:text-rose-400">
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {[['calories', 'kcal'], ['protein', 'P g'], ['carbs', 'C g'], ['fats', 'F g']].map(([k, l]) => (
              <label key={k} className="text-[10px] text-zinc-500">
                {l}
                <input
                  type="number"
                  aria-label={k}
                  className={`${inputCls} mt-0.5 ${(k === 'calories' || k === 'protein') && blank(it[k]) ? '!border-amber-500' : ''}`}
                  value={it[k] ?? (k === 'calories' || k === 'protein' ? '' : 0)}
                  onChange={(e) => set(i, k, e.target.value)}
                />
              </label>
            ))}
          </div>
        </div>
      ))}
      <div className="flex items-center justify-between text-[11px] text-zinc-400">
        <span>
          Total: <span className="text-emerald-300 font-semibold">{total.p}g P</span> • {total.cal} kcal
        </span>
      </div>
      {missing && <p className="text-[11px] text-amber-300">Some values were not found. Fill the highlighted boxes (type 0 if there are none).</p>}
      <div className="flex gap-2">
        <Btn variant="primary" className="flex-1" disabled={missing} onClick={() => onSave(items)}>
          Save to log
        </Btn>
        <Btn onClick={onCancel}>Cancel</Btn>
      </div>
    </div>
  );
}

// Shared "run an AI/lookup job, then review the result" shell.
function useDraft() {
  const [draft, setDraft] = useState(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (label, fn) => {
    try {
      setBusy(true);
      setStatus(label);
      const result = await fn();
      if (result) {
        setDraft(result);
        setStatus('');
      }
    } catch (err) {
      setStatus(err?.message?.toLowerCase().includes('cancel') ? '' : `Error: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };
  return { draft, setDraft, status, setStatus, busy, run };
}

const StatusLine = ({ status }) =>
  status ? <div className={`text-[12px] ${status.startsWith('Error') ? 'text-rose-400' : 'text-emerald-400'}`}>{status}</div> : null;

// ---------- Scan ----------
// Take or choose a photo, SEE it, tell Gemini what is in it (optional), then estimate. The note steers the answer.
export function ScanPanel() {
  const { logMeals, showToast, foods } = useApp();
  const { draft, setDraft, status, setStatus, busy, run } = useDraft();
  const [shot, setShot] = useState(null);
  const [hint, setHint] = useState('');
  const chips = useMemo(() => frequentFoods(foods, 6).map((f) => f.name), [foods]);
  const addChip = (name) =>
    setHint((h) => (h.toLowerCase().includes(name.toLowerCase()) ? h : h.trim() ? `${h.trim().replace(/,$/, '')}, ${name}` : name));
  const guard = () => {
    if (!getKey()) throw new Error('Add your Gemini API key first.');
  };
  const estimate = () => run('Estimating...', async () => mealsFromImage(shot.base64, shot.format, hint.trim(), foods));
  const start = () => {
    setShot(null);
    setHint('');
    setDraft(null);
    setStatus('');
  };
  return (
    <div className="space-y-2">
      {!shot && !draft && (
        <>
          <PhotoSourceButtons
            guard={guard}
            disabled={busy}
            onPick={(p) => {
              setStatus('');
              setShot(p);
            }}
            onError={(e) => setStatus(`Error: ${e.message}`)}
          />
          <p className="text-[11px] text-zinc-500">Take or choose a photo, then say what is in it before it is analyzed.</p>
        </>
      )}
      {shot && !draft && (
        <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
          <img alt="Your meal photo" src={`data:image/${shot.format};base64,${shot.base64}`} className="h-48 w-full rounded-lg border border-zinc-800 object-cover" />
          <label className="block text-[11px] text-zinc-400">
            What is in this? (optional)
            <textarea
              rows={2}
              aria-label="What is in this photo"
              placeholder="e.g. carne asada and 3 eggs"
              value={hint}
              onChange={(e) => setHint(e.target.value)}
              className={`${inputCls} mt-1`}
            />
          </label>
          {chips.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {chips.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => addChip(name)}
                  className="rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-300 hover:border-emerald-500/50"
                >
                  + {name}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            <Btn variant="primary" className="col-span-2 py-2.5" disabled={busy} onClick={estimate}>
              <Sparkles className="h-3.5 w-3.5" /> {busy ? 'Working...' : 'Estimate with Gemini'}
            </Btn>
            <Btn variant="outline" className="py-2.5" disabled={busy} onClick={start}>
              Retake
            </Btn>
          </div>
          <p className="text-[10px] text-zinc-600">The photo and your note are sent to Google Gemini. Nothing is saved until you review it.</p>
        </div>
      )}
      <GeminiKey />
      <StatusLine status={status} />
      {draft && (
        <ReviewItems
          items={draft}
          note="AI estimates are rough. Fix anything off. Corrections are remembered for next time."
          onCancel={() => setDraft(null)}
          onSave={(items) => {
            logMeals(items);
            showToast(`Logged ${items.length} item${items.length === 1 ? '' : 's'}`);
            start();
          }}
        />
      )}
    </div>
  );
}

// ---------- Describe (natural language) ----------
export function DescribePanel() {
  const { logMeals, showToast, foods } = useApp();
  const [text, setText] = useState('');
  const { draft, setDraft, status, busy, run } = useDraft();
  return (
    <div className="space-y-2">
      <textarea
        rows={2}
        aria-label="Describe your meal"
        placeholder="e.g. 2 eggs, 2 slices of toast and a whey shake"
        value={text}
        onChange={(e) => setText(e.target.value)}
        className={inputCls}
      />
      <Btn variant="primary" className="w-full" disabled={busy || !text.trim() || !!draft} onClick={() => run('Estimating...', async () => mealsFromText(text.trim(), foods))}>
        <Sparkles className="w-3.5 h-3.5" /> Estimate with Gemini
      </Btn>
      <GeminiKey />
      <StatusLine status={status} />
      {draft && (
        <ReviewItems
          items={draft}
          note="Foods you have saved are reused exactly. Review before saving."
          onCancel={() => setDraft(null)}
          onSave={(items) => {
            logMeals(items);
            showToast(`Logged ${items.length} item${items.length === 1 ? '' : 's'}`);
            setText('');
            setDraft(null);
          }}
        />
      )}
    </div>
  );
}

// ---------- Barcode ----------
export function BarcodePanel() {
  const { logMeals, showToast } = useApp();
  const [code, setCode] = useState('');
  const { draft, setDraft, status, setStatus, busy, run } = useDraft();
  const [basis, setBasis] = useState('');
  const lookup = (c) =>
    run('Looking up...', async () => {
      const p = await lookupBarcode(c);
      setBasis(p.basis);
      return [{ name: p.name, calories: p.calories, protein: p.protein, carbs: p.carbs, fats: p.fats }];
    });
  const fromPhoto = (photo) =>
    run('Reading barcode...', async () => {
      const digits = await barcodeFromImage(photo.base64, photo.format);
      if (!digits) throw new Error("Couldn't read a barcode from that photo. Type the number instead.");
      setCode(digits);
      const p = await lookupBarcode(digits);
      setBasis(p.basis);
      return [{ name: p.name, calories: p.calories, protein: p.protein, carbs: p.carbs, fats: p.fats }];
    });
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input
          inputMode="numeric"
          aria-label="Barcode number"
          placeholder="Barcode digits (UPC / EAN)"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, ''))}
          className={inputCls}
        />
        <Btn variant="primary" disabled={busy || code.length < 8} onClick={() => lookup(code)}>
          <ScanBarcode className="w-3.5 h-3.5" /> Look up
        </Btn>
      </div>
      <p className="text-[11px] text-zinc-500">Or read the barcode from a photo (Gemini):</p>
      <PhotoSourceButtons
        disabled={busy}
        guard={() => {
          if (!getKey()) throw new Error('Add your Gemini API key to read a barcode from a photo.');
        }}
        onPick={fromPhoto}
        onError={(e) => setStatus(`Error: ${e.message}`)}
      />
      <GeminiKey />
      <StatusLine status={status} />
      {draft && (
        <ReviewItems
          items={draft}
          note={`Open Food Facts data (${basis}). It is community-supplied, so check it against the label and edit to match what you ate.`}
          onCancel={() => setDraft(null)}
          onSave={(items) => {
            logMeals(items);
            showToast('Logged');
            setCode('');
            setDraft(null);
          }}
        />
      )}
    </div>
  );
}

// ---------- Paste ----------
export function PastePanel() {
  const { logMeals, showToast } = useApp();
  const [text, setText] = useState('');
  const [review, setReview] = useState(null);
  const [msg, setMsg] = useState('');
  const parsed = useMemo(() => parseMacroText(text), [text]);
  const paste = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (t) setText(t);
    } catch {
      setMsg('Tap inside the box and paste manually.');
      setTimeout(() => setMsg(''), 2500);
    }
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-[11px] text-zinc-400">Paste a meal estimate from any chat, e.g. “Bistec con Papas: 31g protein, 535 kcal”.</p>
        <Btn variant="outline" className="shrink-0 py-1" onClick={paste}>
          <ClipboardPaste className="w-3 h-3" /> Paste
        </Btn>
      </div>
      <textarea rows={2} aria-label="Paste meal text" placeholder="Paste meal text or multi-line summary here..." value={text} onChange={(e) => setText(e.target.value)} className={inputCls} />
      {parsed.length > 0 && !review && (
        <div className="space-y-1.5 rounded-xl border border-emerald-500/30 bg-zinc-950/90 p-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">Detected ({parsed.length})</div>
          {parsed.map((p, i) => (
            <div key={i} className="flex justify-between text-xs">
              <span className="truncate pr-2 text-zinc-200">{p.name}</span>
              <span className="shrink-0 font-semibold text-emerald-300">
                {p.protein ?? '?'}g P • {p.calories ?? '?'} kcal
              </span>
            </div>
          ))}
          <Btn variant="primary" className="w-full" onClick={() => setReview(parsed)}>
            <Plus className="w-3.5 h-3.5" /> Review & log
          </Btn>
        </div>
      )}
      {review && (
        <ReviewItems
          items={review}
          onCancel={() => setReview(null)}
          onSave={(items) => {
            logMeals(items);
            showToast(`Logged ${items.length} item${items.length === 1 ? '' : 's'}`);
            setText('');
            setReview(null);
          }}
        />
      )}
      {msg && <div className="text-[11px] text-emerald-400">{msg}</div>}
    </div>
  );
}

// ---------- Manual ----------
export function ManualPanel() {
  const { logMeals } = useApp();
  const [f, setF] = useState({ name: '', protein: '', calories: '' });
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!f.name.trim()) return;
        logMeals([{ name: f.name.trim(), protein: f.protein, calories: f.calories }]);
        setF({ name: '', protein: '', calories: '' });
      }}
    >
      <input type="text" placeholder="e.g., Chicken Soup + Shredded Breast" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inputCls} />
      <div className="grid grid-cols-2 gap-2">
        <input type="number" placeholder="Protein (g)" value={f.protein} onChange={(e) => setF({ ...f, protein: e.target.value })} className={inputCls} />
        <input type="number" placeholder="Calories" value={f.calories} onChange={(e) => setF({ ...f, calories: e.target.value })} className={inputCls} />
      </div>
      <Btn type="submit" variant="ghost" className="w-full py-2.5">
        <Plus className="w-4 h-4" /> Log Food
      </Btn>
    </form>
  );
}

// ---------- Frequent / my foods (tap to log) ----------
const PORTIONS = [
  { id: '0.5', label: '½×' },
  { id: '1', label: '1×' },
  { id: '1.5', label: '1½×' },
  { id: '2', label: '2×' }
];

export function FrequentPanel() {
  const { foods, logMeals, settings, setSetting } = useApp();
  const [q, setQ] = useState('');
  const [portion, setPortion] = useState('1');
  const chosen = (settings.frequentIds || []).map((id) => foods.find((f) => f.id === id)).filter(Boolean);
  const setChosen = (ids) => setSetting('frequentIds', ids.slice(0, 8));
  const list = useMemo(() => {
    const k = foodKey(q);
    if (k) return foods.filter((f) => foodKey(f.name).includes(k)).slice(0, 12);
    return chosen.length ? chosen : frequentFoods(foods, 8);
  }, [foods, q, settings.frequentIds]);
  // Scaled portions are logged as their own entry and do not overwrite what the app remembers for 1 serving.
  const log = (f) => {
    const m = Number(portion);
    if (m === 1) {
      logMeals([{ name: f.name, protein: f.protein, calories: f.calories, carbs: f.carbs, fats: f.fats }]);
    } else {
      logMeals(
        [{ name: `${f.name} ×${m}`, protein: f.protein * m, calories: f.calories * m, carbs: (f.carbs || 0) * m, fats: (f.fats || 0) * m }],
        { remember: false }
      );
    }
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="text-[11px] text-zinc-500">Portion</span>
        <Segmented options={PORTIONS} value={portion} onChange={setPortion} />
      </div>
      <input type="search" aria-label="Search my foods" placeholder="Search my foods..." value={q} onChange={(e) => setQ(e.target.value)} className={inputCls} />
      <div className="flex items-center justify-between text-[11px] text-zinc-400">
        <span>{chosen.length && !q ? `Your frequent list (${chosen.length})` : 'Automatic: your most-used foods'}</span>
        {chosen.length > 0 && !q && <button type="button" className="text-zinc-500 hover:text-zinc-300" onClick={() => setChosen([])}>Use automatic</button>}
      </div>
      {chosen.length > 0 && !q && foods.some((f) => !chosen.some((c) => c.id === f.id)) && chosen.length < 8 && (
        <select aria-label="Add a food to my frequent list" value="" onChange={(e) => e.target.value && setChosen([...chosen.map((c) => c.id), e.target.value])} className={inputCls}>
          <option value="">+ Add a saved food...</option>
          {foods.filter((f) => !chosen.some((c) => c.id === f.id)).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      )}
      {chosen.length === 0 && !q && (
        <select aria-label="Start my frequent list" value="" onChange={(e) => e.target.value && setChosen([e.target.value])} className={inputCls}>
          <option value="">Choose your own frequent foods...</option>
          {foods.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      )}
      <div className="grid grid-cols-2 gap-2">
        {list.map((f) => (
          <div key={f.id} className="relative">
          {chosen.length > 0 && !q && (
            <button type="button" aria-label={`Remove ${f.name} from my frequent list`} onClick={() => setChosen(chosen.filter((c) => c.id !== f.id).map((c) => c.id))} className="absolute right-1 top-1 z-10 rounded-full bg-zinc-900 px-1.5 text-[11px] text-zinc-500 hover:text-rose-300">×</button>
          )}
          <button type="button" onClick={() => log(f)} className="text-left p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 hover:border-emerald-500/50 active:scale-[0.99] transition">
            <div className="text-xs font-medium text-zinc-100 line-clamp-1">{f.name}</div>
            <div className="text-[11px] text-zinc-400 mt-1 flex items-center justify-between">
              <span className="text-emerald-400 font-semibold">{f.protein}g P</span>
              <span>{f.calories} kcal</span>
            </div>
          </button>
          </div>
        ))}
        {list.length === 0 && <p className="col-span-2 text-xs text-zinc-500">No saved food matches. Log it once and it is remembered.</p>}
      </div>
    </div>
  );
}

// ---------- Food editor + manager + recipe builder ----------
function FoodEditModal({ food, onClose }) {
  const { saveFood, deleteFood, settings, setSetting, showToast } = useApp();
  const pinnedIds = settings.widgetStapleIds || [];
  const pinned = !!food && pinnedIds.includes(food.id);
  const togglePin = () => {
    if (pinned) setSetting('widgetStapleIds', pinnedIds.filter((id) => id !== food.id));
    else if (pinnedIds.length >= 4) showToast('The quick-log widget holds 4 foods. Unpin one first.');
    else setSetting('widgetStapleIds', [...pinnedIds, food.id]);
  };
  const [f, setF] = useState({ name: food?.name || '', protein: food?.protein || 0, calories: food?.calories || 0, carbs: food?.carbs || 0, fats: food?.fats || 0 });
  return (
    <Modal title={food ? 'Edit food' : 'New food'} onClose={onClose}>
      <input aria-label="Food name" className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Name (include your usual serving)" />
      <div className="grid grid-cols-2 gap-2">
        <NumField label="Calories" value={f.calories} onChange={(v) => setF({ ...f, calories: v })} />
        <NumField label="Protein (g)" value={f.protein} onChange={(v) => setF({ ...f, protein: v })} />
        <NumField label="Carbs (g)" value={f.carbs} onChange={(v) => setF({ ...f, carbs: v })} />
        <NumField label="Fats (g)" value={f.fats} onChange={(v) => setF({ ...f, fats: v })} />
      </div>
      {food && (
        <label className="flex items-center gap-2 text-xs text-zinc-300">
          <input type="checkbox" aria-label="Pin to quick-log widget" checked={pinned} onChange={togglePin} className="accent-emerald-500" />
          Pin to the quick-log widget ({pinnedIds.length}/4 pinned)
        </label>
      )}
      <div className="flex gap-2">
        <Btn variant="primary" className="flex-1" onClick={() => { if (f.name.trim()) { saveFood({ ...(food || {}), ...f, name: f.name.trim() }); onClose(); } }}>
          Save
        </Btn>
        {food && (
          <Btn variant="danger" onClick={() => { if (pinned) setSetting('widgetStapleIds', pinnedIds.filter((id) => id !== food.id)); deleteFood(food.id); onClose(); }}>
            Delete
          </Btn>
        )}
      </div>
    </Modal>
  );
}

function RecipeBuilder({ onClose }) {
  const { foods, saveFood, showToast } = useApp();
  const [name, setName] = useState('');
  const [servings, setServings] = useState(1);
  const [rows, setRows] = useState([]);
  const addFrom = (id) => {
    const f = foods.find((x) => x.id === id);
    if (f) setRows((r) => [...r, { name: f.name, protein: f.protein, calories: f.calories, carbs: f.carbs || 0, fats: f.fats || 0, qty: 1 }]);
  };
  const upd = (i, k, v) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const totals = rows.reduce(
    (a, r) => ({ p: a.p + r.protein * r.qty, c: a.c + r.calories * r.qty, cb: a.cb + r.carbs * r.qty, f: a.f + r.fats * r.qty }),
    { p: 0, c: 0, cb: 0, f: 0 }
  );
  const sv = Math.max(1, Number(servings) || 1);
  return (
    <Modal title="Recipe builder" onClose={onClose}>
      <input aria-label="Recipe name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Recipe name, e.g. Chicken & rice bowl" />
      <select aria-label="Add ingredient" className={inputCls} value="" onChange={(e) => addFrom(e.target.value)}>
        <option value="">+ Add ingredient from my foods...</option>
        {foods.map((f) => (
          <option key={f.id} value={f.id}>{f.name} ({f.calories} kcal, {f.protein}g P)</option>
        ))}
      </select>
      <button type="button" className="text-[11px] text-emerald-400 underline underline-offset-2" onClick={() => setRows((r) => [...r, { name: 'Ingredient', protein: 0, calories: 0, carbs: 0, fats: 0, qty: 1 }])}>
        + custom ingredient
      </button>
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[1fr_3.2rem_3.2rem_3rem_1.5rem] gap-1.5 items-end">
          <input aria-label="Ingredient name" className={inputCls} value={r.name} onChange={(e) => upd(i, 'name', e.target.value)} />
          <input aria-label="Ingredient kcal" type="number" className={inputCls} value={r.calories} onChange={(e) => upd(i, 'calories', Number(e.target.value) || 0)} />
          <input aria-label="Ingredient protein" type="number" className={inputCls} value={r.protein} onChange={(e) => upd(i, 'protein', Number(e.target.value) || 0)} />
          <input aria-label="Ingredient quantity" type="number" step="0.25" className={inputCls} value={r.qty} onChange={(e) => upd(i, 'qty', Number(e.target.value) || 0)} />
          <button type="button" aria-label="Remove ingredient" onClick={() => setRows(rows.filter((_, j) => j !== i))} className="pb-2 text-zinc-500 hover:text-rose-400">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
      {rows.length > 0 && <p className="text-[10px] text-zinc-500">Columns: name, kcal, protein g, quantity (multiplier)</p>}
      <NumField label="Servings this makes" value={servings} onChange={setServings} />
      <div className="text-xs text-zinc-300">
        Per serving: <span className="font-semibold text-emerald-300">{Math.round(totals.p / sv)}g P</span> • {Math.round(totals.c / sv)} kcal
      </div>
      <Btn
        variant="primary"
        className="w-full"
        disabled={!name.trim() || rows.length === 0}
        onClick={() => {
          saveFood({ name: name.trim(), kind: 'recipe', protein: Math.round(totals.p / sv), calories: Math.round(totals.c / sv), carbs: Math.round(totals.cb / sv), fats: Math.round(totals.f / sv), items: rows, servings: sv });
          showToast('Recipe saved to My Foods');
          onClose();
        }}
      >
        Save recipe
      </Btn>
    </Modal>
  );
}

export function FoodsManager() {
  const { foods, settings } = useApp();
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(null); // food | 'new'
  const [recipe, setRecipe] = useState(false);
  const sorted = useMemo(() => [...foods].sort((a, b) => a.name.localeCompare(b.name)), [foods]);
  return (
    <Card
      title={`My Foods (${foods.length})`}
      right={
        <button type="button" onClick={() => setOpen(!open)} className="text-[11px] text-zinc-400">
          {open ? 'Hide' : 'Manage'}
        </button>
      }
    >
      {open && (
        <div className="space-y-2">
          <div className="flex gap-2">
            <Btn variant="outline" className="flex-1" onClick={() => setEdit('new')}>
              <Plus className="w-3.5 h-3.5" /> New food
            </Btn>
            <Btn variant="outline" className="flex-1" onClick={() => setRecipe(true)}>
              Recipe builder
            </Btn>
          </div>
          <div className="divide-y divide-zinc-800/80">
            {sorted.map((f) => (
              <button key={f.id} type="button" onClick={() => setEdit(f)} className="w-full py-2 flex items-center justify-between text-left gap-2">
                <span className="min-w-0">
                  <span className="block truncate text-xs text-zinc-100">
                    {(settings.widgetStapleIds || []).includes(f.id) && <span title="Pinned to the quick-log widget" className="mr-1">📌</span>}
                    {f.name}
                    {f.kind !== 'food' && <span className="ml-1.5 rounded bg-zinc-800 px-1 text-[9px] uppercase text-zinc-400">{f.kind}</span>}
                  </span>
                  <span className="text-[11px] text-zinc-500">
                    {f.protein}g P • {f.calories} kcal • used {f.uses || 0}×
                  </span>
                </span>
                <Pencil className="w-3.5 h-3.5 shrink-0 text-zinc-500" />
              </button>
            ))}
          </div>
        </div>
      )}
      {edit && <FoodEditModal food={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {recipe && <RecipeBuilder onClose={() => setRecipe(false)} />}
    </Card>
  );
}

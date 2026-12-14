import React, { useState } from 'react';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';

const MODEL = 'gemini-3.5-flash-lite';
const KEY_STORE = 'gemini_api_key';

const friendlyError = (status, message) => {
  if (status === 400 || status === 403) return 'Gemini rejected the API key. Re-paste it with the key button.';
  if (status === 404) return `Model "${MODEL}" was not found. Update MODEL in SnapMealButton.jsx.`;
  if (status === 429) return 'Gemini rate limit or quota hit. Try again in a minute.';
  return message || 'Gemini API error';
};

const field =
  'w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-emerald-500';

export default function SnapMealButton({ onAddMeal }) {
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [draft, setDraft] = useState(null); // editable scan result awaiting Save/Cancel
  const [apiKey, setApiKey] = useState(() => localStorage.getItem(KEY_STORE) || '');
  const [showKeyInput, setShowKeyInput] = useState(!localStorage.getItem(KEY_STORE));

  const saveKey = (val) => {
    const trimmed = val.trim();
    setApiKey(trimmed);
    localStorage.setItem(KEY_STORE, trimmed);
    if (trimmed) setShowKeyInput(false);
  };

  const handleSnapMeal = async () => {
    if (!apiKey) {
      setShowKeyInput(true);
      setStatus('Enter your Gemini API key first.');
      return;
    }

    try {
      setStatus('Opening camera...');
      const photo = await Camera.getPhoto({
        quality: 80,
        allowEditing: false,
        resultType: CameraResultType.Base64,
        source: CameraSource.Prompt
      });
      if (!photo.base64String) return;

      setLoading(true);
      setStatus('Analyzing meal with Gemini...');

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: 'Analyze this food photo and estimate total nutrition. Return ONLY valid JSON with no markdown formatting: {"name": "Short Meal Name", "calories": 0, "protein": 0, "carbs": 0, "fats": 0}'
                  },
                  {
                    inline_data: {
                      mime_type: `image/${photo.format || 'jpeg'}`,
                      data: photo.base64String
                    }
                  }
                ]
              }
            ],
            generationConfig: { responseMimeType: 'application/json' }
          })
        }
      );

      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(friendlyError(response.status, data.error?.message));

      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        throw new Error("Couldn't read Gemini's answer. Try the photo again.");
      }

      // Don't auto-log: AI estimates are rough, so let the user review first.
      setDraft({
        name: parsed.name || 'Scanned Meal',
        calories: Math.round(Number(parsed.calories) || 0),
        protein: Math.round(Number(parsed.protein) || 0),
        carbs: Math.round(Number(parsed.carbs) || 0),
        fats: Math.round(Number(parsed.fats) || 0)
      });
      setStatus('Review the estimate, fix anything off, then save.');
    } catch (err) {
      if (err?.message?.toLowerCase().includes('cancel')) {
        setStatus('');
      } else {
        setStatus(`Error: ${err.message}`);
      }
    } finally {
      setLoading(false);
    }
  };

  const setVal = (k) => (e) => setDraft((d) => ({ ...d, [k]: e.target.value }));

  const saveDraft = () => {
    const meal = {
      id: `m-scan-${Date.now()}`,
      name: (draft.name || '').trim() || 'Scanned Meal',
      calories: Math.round(Number(draft.calories) || 0),
      protein: Math.round(Number(draft.protein) || 0),
      carbs: Math.round(Number(draft.carbs) || 0),
      fats: Math.round(Number(draft.fats) || 0),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
    onAddMeal(meal);
    setStatus(`Logged: ${meal.name} (${meal.calories} kcal, ${meal.protein}g P)`);
    setDraft(null);
  };

  const cancelDraft = () => {
    setDraft(null);
    setStatus('');
  };

  return (
    <div style={{ margin: '12px 0', padding: '12px', borderRadius: '12px', background: '#18181b', border: '1px solid #27272a' }}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <button
          onClick={handleSnapMeal}
          disabled={loading || !!draft}
          style={{
            flex: 1,
            padding: '12px 16px',
            borderRadius: '10px',
            border: 'none',
            background: loading || draft ? '#3f3f46' : '#10b981',
            color: '#fff',
            fontWeight: 'bold',
            fontSize: '15px',
            cursor: 'pointer'
          }}
        >
          {loading ? 'Analyzing Meal...' : '📷 Snap & Log Meal'}
        </button>
        <button
          onClick={() => setShowKeyInput(!showKeyInput)}
          title="API Key Settings"
          style={{
            padding: '12px',
            borderRadius: '10px',
            border: '1px solid #3f3f46',
            background: '#27272a',
            color: '#a1a1aa',
            cursor: 'pointer'
          }}
        >
          🔑
        </button>
      </div>

      {showKeyInput && (
        <div style={{ marginTop: '10px' }}>
          <input
            type="password"
            placeholder="Paste Gemini API Key (AIza...)"
            value={apiKey}
            onChange={(e) => saveKey(e.target.value)}
            style={{
              width: '100%',
              padding: '10px',
              borderRadius: '8px',
              border: '1px solid #3f3f46',
              background: '#09090b',
              color: '#fff',
              boxSizing: 'border-box'
            }}
          />
        </div>
      )}

      {draft && (
        <div className="mt-3 space-y-2 rounded-xl border border-emerald-500/30 bg-zinc-950/70 p-3">
          <input className={field} value={draft.name} onChange={setVal('name')} placeholder="Meal name" />
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px] text-zinc-400">
              Calories
              <input type="number" className={field} value={draft.calories} onChange={setVal('calories')} />
            </label>
            <label className="text-[11px] text-zinc-400">
              Protein (g)
              <input type="number" className={field} value={draft.protein} onChange={setVal('protein')} />
            </label>
            <label className="text-[11px] text-zinc-400">
              Carbs (g)
              <input type="number" className={field} value={draft.carbs} onChange={setVal('carbs')} />
            </label>
            <label className="text-[11px] text-zinc-400">
              Fats (g)
              <input type="number" className={field} value={draft.fats} onChange={setVal('fats')} />
            </label>
          </div>
          <div className="flex gap-2 pt-1">
            <button
              onClick={saveDraft}
              className="flex-1 rounded-lg bg-emerald-500 py-2 text-sm font-semibold text-zinc-950 hover:bg-emerald-400"
            >
              Save to log
            </button>
            <button
              onClick={cancelDraft}
              className="rounded-lg bg-zinc-800 px-4 py-2 text-sm font-semibold text-zinc-200 hover:bg-zinc-700"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {status && (
        <div style={{ marginTop: '8px', fontSize: '13px', color: status.startsWith('Error') ? '#f87171' : '#34d399' }}>
          {status}
        </div>
      )}
    </div>
  );
}

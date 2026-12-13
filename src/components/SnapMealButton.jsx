import React, { useState } from 'react';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';

export default function SnapMealButton({ onAddMeal }) {
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('gemini_api_key') || '');
  const [showKeyInput, setShowKeyInput] = useState(!localStorage.getItem('gemini_api_key'));

  const saveKey = (val) => {
    const trimmed = val.trim();
    setApiKey(trimmed);
    localStorage.setItem('gemini_api_key', trimmed);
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
`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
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
            generationConfig: {
              responseMimeType: 'application/json'
            }
          })
        }
      );

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error?.message || 'Gemini API error');
      }

      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      const parsed = JSON.parse(rawText);

      const mealEntry = {
        id: Date.now(),
        name: parsed.name || 'Scanned Meal',
        calories: Math.round(Number(parsed.calories) || 0),
        protein: Math.round(Number(parsed.protein) || 0),
        carbs: Math.round(Number(parsed.carbs) || 0),
        fats: Math.round(Number(parsed.fats) || 0),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };

      onAddMeal(mealEntry);
      setStatus(`Logged: ${mealEntry.name} (${mealEntry.calories} kcal, ${mealEntry.protein}g P)`);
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

  return (
    <div style={{ margin: '12px 0', padding: '12px', borderRadius: '12px', background: '#18181b', border: '1px solid #27272a' }}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <button
          onClick={handleSnapMeal}
          disabled={loading}
          style={{
            flex: 1,
            padding: '12px 16px',
            borderRadius: '10px',
            border: 'none',
            background: loading ? '#3f3f46' : '#10b981',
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
            placeholder="Paste fresh Gemini API Key (AIza...)"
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

      {status && (
        <div style={{ marginTop: '8px', fontSize: '13px', color: status.startsWith('Error') ? '#f87171' : '#34d399' }}>
          {status}
        </div>
      )}
    </div>
  );
}
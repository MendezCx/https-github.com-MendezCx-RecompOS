// All Gemini calls live here so the key, model, and error handling are in one place.
import { foodKey } from './logic/foods';

export const MODEL = 'gemini-3.5-flash-lite';
const KEY_STORE = 'gemini_api_key';

export const getKey = () => {
  try {
    return localStorage.getItem(KEY_STORE) || '';
  } catch {
    return '';
  }
};
export const setKey = (v) => {
  try {
    localStorage.setItem(KEY_STORE, (v || '').trim());
  } catch {
    /* ignore */
  }
};

const friendlyError = (status, message) => {
  if (status === 400 || status === 403) return 'Gemini rejected the API key. Re-paste it with the key button.';
  if (status === 404) return `Model "${MODEL}" was not found. Update MODEL in src/gemini.js.`;
  if (status === 429) return 'Gemini rate limit or quota hit. Try again in a minute.';
  return message || 'Gemini API error';
};

export async function generate(parts, { json = true } = {}) {
  const key = getKey();
  if (!key) throw new Error('Add your Gemini API key first (tap the key button).');
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ parts }],
      ...(json ? { generationConfig: { responseMimeType: 'application/json' } } : {})
    })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(friendlyError(response.status, data.error?.message));
  return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
}

export function parseJsonLoose(text) {
  const cleaned = String(text || '').replace(/```json|```/gi, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new Error("Couldn't read Gemini's answer. Try again.");
  }
}

const cleanItem = (p) => ({
  name: String(p?.name || 'Meal').trim() || 'Meal',
  calories: Math.round(Number(p?.calories) || 0),
  protein: Math.round(Number(p?.protein) || 0),
  carbs: Math.round(Number(p?.carbs) || 0),
  fats: Math.round(Number(p?.fats) || 0)
});

// Copies the words off a screenshot or PDF of a notes app. It only TRANSCRIBES: the app's own reader (noteParser) does the understanding,
// and the person can fix the text before anything is read. mimeType: image/png, image/jpeg, application/pdf ...
export async function transcribeNote(base64, mimeType = 'image/jpeg') {
  const text = await generate(
    [
      {
        text:
          'Transcribe ALL the text in this file exactly as written, one line of text per line. Keep spelling mistakes, abbreviations, numbers, ' +
          'and symbols (x, \u00d7, ~, @, \u00b0, &, +, -, brackets) exactly as they appear. Do not correct, add, remove, reorder, summarize or explain ' +
          'anything. Do not use markdown. If text is cut off at the top or bottom, transcribe what is visible. Return only the transcribed text.'
      },
      { inline_data: { mime_type: mimeType, data: base64 } }
    ],
    { json: false }
  );
  return String(text || '').replace(/^\s*```[a-z]*\s*\n?/i, '').replace(/\n?```\s*$/i, '').trim().slice(0, 60000);
}

// A food photo, optionally with the person's own note about what is in it ("carne asada and 3 eggs").
// The note says WHAT the food is; the photo is used for portion sizes and anything the note left out.
// Returns one item per distinct food so each can be corrected separately. Saved foods are reused exactly.
export async function mealsFromImage(base64, format = 'jpeg', hint = '', savedFoods = []) {
  const note = String(hint || '').replace(/[\r\n"]+/g, ' ').trim().slice(0, 300);
  const known = savedFoods
    .slice(0, 40)
    .map((f) => `${f.name} = ${f.calories} kcal, ${f.protein}g protein`)
    .join('\n');
  const text = await generate([
    {
      text:
        'Analyze this food photo and estimate nutrition. Return ONLY a JSON array with one object per distinct food on the plate: ' +
        '[{"name":"Short Name","calories":0,"protein":0,"carbs":0,"fats":0}]. ' +
        (note
          ? `The person says this photo contains: "${note}". Treat that as what the food IS and do not contradict it. Use the photo to judge portion sizes, and also include anything clearly visible that they did not mention. `
          : '') +
        (known ? `If an item matches one of the user's saved foods, use these exact values:\n${known}\n` : '')
    },
    { inline_data: { mime_type: `image/${format || 'jpeg'}`, data: base64 } }
  ]);
  const parsed = parseJsonLoose(text);
  return (Array.isArray(parsed) ? parsed : [parsed]).map(cleanItem);
}

// Kept for older callers: a single combined item.
export async function mealFromImage(base64, format = 'jpeg') {
  return (await mealsFromImage(base64, format))[0];
}

// Describe a meal in plain words. Saved foods are passed along so exact known values are reused.
export async function mealsFromText(description, savedFoods = []) {
  const known = savedFoods
    .slice(0, 40)
    .map((f) => `${f.name} = ${f.calories} kcal, ${f.protein}g protein`)
    .join('\n');
  const text = await generate([
    {
      text:
        'Estimate nutrition for this meal description. Return ONLY a JSON array with one object per distinct food: ' +
        '[{"name":"Short Name","calories":0,"protein":0,"carbs":0,"fats":0}]. ' +
        (known ? `If an item matches one of the user's saved foods, use these exact values:\n${known}\n` : '') +
        `Description: ${description}`
    }
  ]);
  const parsed = parseJsonLoose(text);
  return (Array.isArray(parsed) ? parsed : [parsed]).map(cleanItem);
}

export async function barcodeFromImage(base64, format = 'jpeg') {
  const text = await generate([
    { text: 'Read the barcode number printed on this product. Return ONLY JSON: {"barcode": "digits only, or empty string if unreadable"}' },
    { inline_data: { mime_type: `image/${format || 'jpeg'}`, data: base64 } }
  ]);
  return String(parseJsonLoose(text).barcode || '').replace(/\D/g, '');
}

export async function explainWeek(stats) {
  return generate(
    [{ text: `You are a concise, encouraging fitness coach. In 3 short sentences, explain this week's body-recomposition stats and give one practical tip. Do not invent numbers.\n${JSON.stringify(stats)}` }],
    { json: false }
  );
}

// Open Food Facts: free, no key. Community data, so always review before saving.
export async function lookupBarcode(code) {
  const clean = String(code || '').replace(/\D/g, '');
  if (clean.length < 8) throw new Error('Enter the full barcode number (8 to 14 digits).');
  const res = await fetch(
    `https://world.openfoodfacts.org/api/v2/product/${clean}.json?fields=product_name,brands,serving_size,nutriments`
  );
  if (!res.ok) throw new Error('Open Food Facts lookup failed. Check your connection.');
  const data = await res.json();
  if (data.status !== 1 || !data.product) throw new Error('Product not found in Open Food Facts.');
  const p = data.product;
  const n = p.nutriments || {};
  const hasServing = n['energy-kcal_serving'] !== undefined || n.proteins_serving !== undefined;
  const pick = (s, h) => Number(hasServing ? n[s] : n[h]) || 0;
  return {
    name: [p.brands, p.product_name].filter(Boolean).join(' ').trim() || `Barcode ${clean}`,
    basis: hasServing ? `per serving${p.serving_size ? ` (${p.serving_size})` : ''}` : 'per 100 g',
    calories: Math.round(pick('energy-kcal_serving', 'energy-kcal_100g')),
    protein: Math.round(pick('proteins_serving', 'proteins_100g')),
    carbs: Math.round(pick('carbohydrates_serving', 'carbohydrates_100g')),
    fats: Math.round(pick('fat_serving', 'fat_100g'))
  };
}

export { foodKey };

// Optional: rephrase the local weekly summary in plain language. Only the summary lines are sent, never the raw logs.
export async function explainWeeklySummary(lines) {
  const safe = (Array.isArray(lines) ? lines : []).map((l) => String(l).replace(/[\r\n"]+/g, ' ').slice(0, 200)).slice(0, 12);
  const text = await generate([
    {
      text:
        'Rewrite these weekly fitness summary lines as a short, friendly paragraph (no more than 4 sentences). ' +
        'Use only the numbers given. Do not give medical advice and do not invent numbers.\n' +
        safe.map((l) => `- ${l}`).join('\n')
    }
  ]);
  return String(text || '').trim().slice(0, 1200);
}

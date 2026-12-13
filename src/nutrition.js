// Parse named meals and multiline calorie/protein estimates. Missing values stay null.
export function parseMacroText(raw = '') {
  const result = [];
  let current = { name: '', calories: null, protein: null };
  const flush = () => {
    if (current.calories !== null || current.protein !== null) result.push({ ...current, name: current.name || 'Pasted Meal Estimate' });
    current = { name: '', calories: null, protein: null };
  };
  const patterns = {
    calories: /(?:\b(?:calories|kcal|cal)\s*[:=]?\s*~?\s*(\d+(?:\.\d+)?)\s*(?:kcal)?|\b(\d+(?:\.\d+)?)\s*(?:kcal|calories|cal)\b)/i,
    protein: /(?:\b(?:protein|prot)\s*[:=]?\s*~?\s*(\d+(?:\.\d+)?)\s*g?|\b(\d+(?:\.\d+)?)\s*g\s*(?:protein|prot|p)\b)/i
  };
  for (const original of raw.split(/\n|;/)) {
    let line = original.replace(/\*\*/g, '').replace(/^\s*[-*•]+\s*/, '').trim();
    if (!line) continue;
    if (/^(?:grand\s+)?total\b/i.test(line) && (result.length || current.calories !== null || current.protein !== null)) { flush(); break; }
    const values = {};
    for (const [key, re] of Object.entries(patterns)) {
      const match = line.match(re);
      if (match) { values[key] = Number(match[1] ?? match[2]); line = line.replace(match[0], ''); }
    }
    const name = line.replace(/\b(?:carbs?|fat|fiber)\s*[:=]?\s*\d+(?:\.\d+)?\s*g?/gi, '').replace(/^[\s|:(),\-–—]+|[\s|:(),\-–—]+$/g, '').trim();
    if (!Object.keys(values).length) {
      if (/^(?:carbs?|fat|fiber)\b/i.test(original.trim().replace(/^[-*• ]+/, ''))) continue;
      if (name) { flush(); current.name = name; }
      continue;
    }
    if (Object.keys(values).some(k => current[k] !== null) || (name && current.name && (current.calories !== null || current.protein !== null))) flush();
    if (name) current.name = name;
    Object.assign(current, values);
  }
  flush();
  return result;
}

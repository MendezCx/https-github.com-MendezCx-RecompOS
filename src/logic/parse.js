// Parses pasted meal estimates, including multi-line blocks like
//   Chicken and rice
//   Calories: 550 kcal
//   Protein: 45g
// Missing values stay null (never silently 0) so the review step can ask you to confirm them.
// Approach adapted from the ChatGPT v1.2 parser, with cleaner name handling.
const PATTERNS = {
  calories: /(?:\b(?:calories|kcal|cal)\s*[:=]?\s*~?\s*(\d+(?:\.\d+)?)\s*(?:kcal)?|\b(\d+(?:\.\d+)?)\s*(?:kcal|calories|cal)\b)/i,
  protein: /(?:\b(?:protein|prot)\s*[:=]?\s*~?\s*(\d+(?:\.\d+)?)\s*g?|\b(\d+(?:\.\d+)?)\s*g\s*(?:protein|prot|p)\b)/i
};
const SEP = '\\s|:,~\\-–—';
const trimName = (s) =>
  s
    .replace(/\b(?:carbs?|fat|fiber)\s*[:=]?\s*\d+(?:\.\d+)?\s*g?/gi, '')
    .replace(/\(\s*[,;:~\s\-–—]*\)/g, '') // parentheses emptied by removing the numbers inside
    .replace(new RegExp(`^[${SEP}]+|[${SEP}]+$`, 'g'), '')
    .trim();

export function parseMacroText(raw = '') {
  const result = [];
  let current = { name: '', calories: null, protein: null };
  const flush = () => {
    if (current.calories !== null || current.protein !== null) {
      result.push({ ...current, name: current.name || 'Pasted Meal Estimate' });
    }
    current = { name: '', calories: null, protein: null };
  };

  for (const original of String(raw).split(/\n|;/)) {
    let line = original.replace(/\*\*/g, '').replace(/^\s*[-*•]+\s*/, '').trim();
    if (!line) continue;
    // A "Total" line repeats the items above it, so stop before double counting.
    if (/^(?:grand\s+)?total\b/i.test(line) && (result.length || current.calories !== null || current.protein !== null)) {
      flush();
      break;
    }
    const values = {};
    for (const [key, re] of Object.entries(PATTERNS)) {
      const match = line.match(re);
      if (match) {
        values[key] = Number(match[1] ?? match[2]);
        line = line.replace(match[0], '');
      }
    }
    const name = trimName(line);
    if (!Object.keys(values).length) {
      // Carb/fat/fiber-only lines belong to the current meal; any other text starts a new one.
      if (/^(?:carbs?|fat|fiber)\b/i.test(original.trim().replace(/^[-*• ]+/, ''))) continue;
      if (name) {
        flush();
        current.name = name;
      }
      continue;
    }
    if (
      Object.keys(values).some((k) => current[k] !== null) ||
      (name && current.name && (current.calories !== null || current.protein !== null))
    ) {
      flush();
    }
    if (name) current.name = name;
    Object.assign(current, values);
  }
  flush();
  return result;
}

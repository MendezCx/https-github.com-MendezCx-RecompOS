// Nutrition and training correlations over the last N days. Descriptive only: it shows what happened together,
// never that one caused the other. It needs enough days on both sides before it says anything.
export const CORR_WINDOW = 28;
export const MIN_DAYS = 10;

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

export function correlations(days, today) {
  const from = new Date(Date.parse(today + 'T00:00:00Z') - (CORR_WINDOW - 1) * 86400000).toISOString().slice(0, 10);
  const dates = Object.keys(days).filter((d) => d >= from && d <= today).sort();
  const rows = dates.map((d) => {
    const day = days[d];
    const protein = day.meals.reduce((a, m) => a + (Number(m.protein) || 0), 0);
    const calories = day.meals.reduce((a, m) => a + (Number(m.calories) || 0), 0);
    const volume = day.sets.filter((s) => !s.warmup).reduce((a, s) => a + (Number(s.weight) || 0) * (Number(s.reps) || 0), 0);
    return { d, protein, calories, volume, sleep: Number(day.sleep) || null, trained: day.sets.some((s) => !s.warmup), logged: day.meals.length > 0 };
  });
  const out = [];
  // Protein on the day vs next day's training volume (only days with food logged and a training day after)
  const pairs = [];
  rows.forEach((r, i) => {
    const nxt = rows[i + 1];
    if (r.logged && nxt && nxt.d === addOne(r.d) && nxt.trained) pairs.push({ x: r.protein, y: nxt.volume });
  });
  const hi = pairs.filter((p) => p.x >= 130);
  const lo = pairs.filter((p) => p.x < 130 && p.x > 0);
  if (pairs.length >= MIN_DAYS && hi.length >= 3 && lo.length >= 3) {
    const diff = Math.round(((mean(hi.map((p) => p.y)) - mean(lo.map((p) => p.y))) / mean(lo.map((p) => p.y))) * 100);
    out.push({ key: 'protein-volume', text: `Days after you hit 130 g protein, your next session averaged ${diff >= 0 ? `${diff}% more` : `${-diff}% less`} volume (${hi.length} vs ${lo.length} days). This is a pattern, not proof of cause.` });
  }
  // Sleep vs training volume the same day
  const sleepRows = rows.filter((r) => r.sleep && r.trained);
  const goodS = sleepRows.filter((r) => r.sleep >= 7);
  const badS = sleepRows.filter((r) => r.sleep < 6);
  if (sleepRows.length >= MIN_DAYS && goodS.length >= 3 && badS.length >= 3) {
    const diff = Math.round(((mean(goodS.map((r) => r.volume)) - mean(badS.map((r) => r.volume))) / mean(badS.map((r) => r.volume))) * 100);
    out.push({ key: 'sleep-volume', text: `Sessions after 7+ hours of sleep averaged ${diff}% ${diff >= 0 ? 'more' : 'less'} volume than after under 6 hours (${goodS.length} vs ${badS.length} sessions).` });
  }
  return { window: { from, to: today, days: rows.length }, insights: out, enough: rows.length >= MIN_DAYS, note: rows.length >= MIN_DAYS ? '' : `Log at least ${MIN_DAYS} days of food and training to see patterns (${rows.length} so far).` };
}

function addOne(d) {
  return new Date(Date.parse(d + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
}

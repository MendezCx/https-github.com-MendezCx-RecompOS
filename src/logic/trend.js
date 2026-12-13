import { diffDays } from './dates';

export const parseWeight = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) && n >= 40 && n <= 700 ? n : null;
};

export const weightSeries = (days) =>
  Object.keys(days)
    .sort()
    .map((date) => ({ date, w: parseWeight(days[date].weight) }))
    .filter((p) => p.w !== null);

// Exponentially smoothed "trend weight". Gaps between weigh-ins count for more.
export function trendSeries(series, alpha = 0.2) {
  const out = [];
  let t = null;
  let prev = null;
  for (const p of series) {
    if (t === null) t = p.w;
    else {
      const gap = Math.max(1, diffDays(p.date, prev));
      t += (1 - Math.pow(1 - alpha, gap)) * (p.w - t);
    }
    prev = p.date;
    out.push({ date: p.date, w: p.w, trend: t });
  }
  return out;
}

// lb per week from a least-squares line through the recent trend points.
export function weeklyRate(trend, windowDays = 14) {
  if (trend.length < 2) return null;
  const last = trend[trend.length - 1];
  const pts = trend.filter((p) => diffDays(last.date, p.date) <= windowDays);
  if (pts.length < 2) return null;
  const x0 = pts[0].date;
  const xs = pts.map((p) => diffDays(p.date, x0));
  if (xs[xs.length - 1] < 5) return null; // not enough time span for a meaningful slope
  const ys = pts.map((p) => p.trend);
  const n = pts.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  xs.forEach((x, i) => {
    num += (x - mx) * (ys[i] - my);
    den += (x - mx) ** 2;
  });
  return den === 0 ? null : (num / den) * 7;
}

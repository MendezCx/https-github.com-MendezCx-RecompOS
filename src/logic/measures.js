import { BODY_KEYS } from '../storage';
import { addDays, diffDays } from './dates';

// Body measurements. Waist keeps its original field (day.waist); the rest live in day.body.
export const BODY_SITES = [
  { key: 'waist', label: 'Waist', hint: 'at the navel, relaxed' },
  { key: 'chest', label: 'Chest', hint: 'across the nipple line' },
  { key: 'hips', label: 'Hips', hint: 'widest point' },
  { key: 'arm', label: 'Arm', hint: 'flexed, mid-biceps' },
  { key: 'thigh', label: 'Thigh', hint: 'mid-thigh' },
  { key: 'neck', label: 'Neck', hint: 'below the Adam\'s apple' }
];
export const SITE_KEYS = BODY_SITES.map((s) => s.key);

const MIN_IN = 3;
const MAX_IN = 120;

export const siteRaw = (day, key) => (key === 'waist' ? day?.waist : day?.body?.[key]);

export const parseInches = (v) => {
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n >= MIN_IN && n <= MAX_IN ? Math.round(n * 10) / 10 : null;
};

export const siteSeries = (days, key) =>
  Object.keys(days)
    .sort()
    .map((date) => ({ date, y: parseInches(siteRaw(days[date], key)) }))
    .filter((p) => p.y !== null);

// Latest reading, change over roughly four weeks, and how long ago it was measured.
// A "change" needs two readings at least 14 days apart (tape measures are noisy; closer readings say nothing).
export function siteSummary(days, key, today) {
  const series = siteSeries(days, key).filter((p) => p.date <= today);
  if (!series.length) return { key, latest: null, change4w: null, count: 0, daysAgo: null };
  const latest = series[series.length - 1];
  const target = addDays(latest.date, -28);
  let ref = null;
  for (const p of series) {
    if (p.date >= latest.date) break;
    if (diffDays(latest.date, p.date) < 14) continue;
    if (diffDays(latest.date, p.date) > 42) continue;
    if (ref === null || Math.abs(diffDays(p.date, target)) < Math.abs(diffDays(ref.date, target))) ref = p;
  }
  return {
    key,
    latest,
    change4w: ref ? Math.round((latest.y - ref.y) * 10) / 10 : null,
    count: series.length,
    daysAgo: diffDays(today, latest.date)
  };
}

export const measuredDays = (days) =>
  Object.keys(days).filter((d) => SITE_KEYS.some((k) => parseInches(siteRaw(days[d], k)) !== null)).length;

export { BODY_KEYS };

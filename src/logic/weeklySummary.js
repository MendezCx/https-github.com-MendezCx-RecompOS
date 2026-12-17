import { addDays } from './dates';
import { deloadAdvice } from './deload';
import { trendSeries, weightSeries } from './trend';
import { sumMacro } from './macros';

// A plain-language summary of the last 7 days, built from local numbers only. Gemini (optional) only rephrases these lines.
export function weeklySummary(days, today) {
  const from = addDays(today, -6);
  const inWeek = Object.keys(days).filter((d) => d >= from && d <= today).sort();
  const sessions = inWeek.filter((d) => days[d].sets.some((s) => !s.warmup));
  const meals = inWeek.flatMap((d) => days[d].meals);
  const logged = inWeek.filter((d) => days[d].meals.length > 0);
  const protein = logged.length ? Math.round(sumMacro(meals, 'protein') / logged.length) : null;
  const calories = logged.length ? Math.round(sumMacro(meals, 'calories') / logged.length) : null;
  const trend = trendSeries(weightSeries(days).filter((p) => p.date <= today));
  const weight = trend.length ? Math.round(trend[trend.length - 1].trend * 10) / 10 : null;
  const sleep = inWeek.map((d) => Number(days[d].sleep)).filter((v) => v > 0);
  const deload = deloadAdvice(days, today);

  const lines = [];
  lines.push(`Training: ${sessions.length} session${sessions.length === 1 ? '' : 's'} this week.`);
  if (protein !== null) lines.push(`Protein: ${protein} g a day on average across ${logged.length} logged day${logged.length === 1 ? '' : 's'}.`);
  if (calories !== null) lines.push(`Calories: ${calories} kcal a day on average.`);
  if (weight !== null) lines.push(`Trend weight: ${weight} lb.`);
  if (sleep.length) lines.push(`Sleep: ${(sleep.reduce((a, b) => a + b, 0) / sleep.length).toFixed(1)} h a night on average.`);
  if (deload.level !== 'none') lines.push(`Deload check: ${deload.text}`);
  return { from, to: today, lines, numbers: { sessions: sessions.length, protein, calories, weight, sleepAvg: sleep.length ? Math.round((sleep.reduce((a, b) => a + b, 0) / sleep.length) * 10) / 10 : null, deload: deload.level } };
}

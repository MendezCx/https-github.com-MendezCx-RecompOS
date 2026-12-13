import { addDays, weekStart } from './dates';

export function weekGroupStats(days, startDate) {
  const end = addDays(startDate, 6);
  const out = {};
  Object.keys(days).forEach((date) => {
    if (date < startDate || date > end) return;
    days[date].sets.forEach((s) => {
      const g = s.group || 'General';
      if (!out[g]) out[g] = { sets: 0, vol: 0 };
      out[g].sets += 1;
      out[g].vol += Number(s.volume) || 0;
    });
  });
  return out;
}

export function compareWeeks(days, today) {
  const thisStart = weekStart(today);
  const prevStart = addDays(thisStart, -7);
  return { thisStart, prevStart, thisWeek: weekGroupStats(days, thisStart), prevWeek: weekGroupStats(days, prevStart) };
}

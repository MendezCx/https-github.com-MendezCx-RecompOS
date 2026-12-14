import { addDays, diffDays } from './dates';

export const BACKUP_EVERY_DAYS = 7;
export const SNOOZE_DAYS = 3;

// The app only ever stores your data on this phone, so the Dashboard nudges you to back up.
// Never nags an empty app, never twice in a snooze window.
export function backupStatus(store, today) {
  const s = store.settings;
  const hasData = Object.values(store.days).some((d) => d.meals.length || d.sets.length || d.weight || d.waist);
  const last = s.lastBackupAt ? s.lastBackupAt.slice(0, 10) : '';
  const daysSince = last && /^\d{4}-\d{2}-\d{2}$/.test(last) ? Math.max(0, diffDays(today, last)) : null;
  const snoozed = !!s.backupSnoozeUntil && s.backupSnoozeUntil > today;
  const due = hasData && !snoozed && (daysSince === null || daysSince >= BACKUP_EVERY_DAYS);
  return { due, daysSince, hasData, snoozed };
}

export const snoozeUntil = (today) => addDays(today, SNOOZE_DAYS);

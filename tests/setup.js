import { beforeEach, vi } from 'vitest';

// Freeze "now" at local noon of the day the run started, so no run can straddle midnight and flake.
// Captured ONCE: a test that moves the clock (e.g. past midnight) must not shift later tests' "today".
// (Date only; timers stay real unless a test enables fake timers itself.)
const NOON = (() => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  return d.getTime();
})();
vi.setSystemTime(NOON);
beforeEach(() => vi.setSystemTime(NOON));

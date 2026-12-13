export const DEFAULT_PLATES = [45, 35, 25, 10, 5, 2.5];

// Greedy plate loading per side.
export function platesPerSide(target, bar = 45, plates = DEFAULT_PLATES) {
  const t = Number(target) || 0;
  if (t <= 0) return { perSide: [], loaded: 0, remainder: 0, ok: false };
  if (t < bar) return { perSide: [], loaded: bar, remainder: t - bar, ok: false, belowBar: true };
  let left = (t - bar) / 2;
  const perSide = [];
  [...plates].sort((a, b) => b - a).forEach((p) => {
    const count = Math.floor((left + 1e-9) / p);
    if (count > 0) {
      perSide.push({ plate: p, count });
      left -= count * p;
    }
  });
  const loaded = t - left * 2;
  return { perSide, loaded, remainder: Math.round(left * 2 * 100) / 100, ok: left < 1e-6 };
}

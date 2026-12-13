// Date helpers. All dates are "YYYY-MM-DD" strings; math is done in UTC so DST never shifts a day.
const pad = (n) => String(n).padStart(2, '0');
const fmt = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const parse = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

export const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; // local calendar day
};
export const addDays = (s, n) => {
  const d = parse(s);
  d.setUTCDate(d.getUTCDate() + n);
  return fmt(d);
};
export const diffDays = (a, b) => Math.round((parse(a) - parse(b)) / 86400000); // a - b
export const weekStart = (s) => addDays(s, -((parse(s).getUTCDay() + 6) % 7)); // Monday
export const range = (from, to) => {
  const out = [];
  for (let c = from; c <= to; c = addDays(c, 1)) out.push(c);
  return out;
};
export const shortDate = (s) => s.slice(5).replace('-', '/');
export const mean = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
export const sum = (arr, f = (x) => x) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);

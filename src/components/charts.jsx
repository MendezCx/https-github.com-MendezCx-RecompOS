import React from 'react';
import { diffDays, shortDate } from '../logic/dates';

// Small dependency-free SVG line chart. series: [{ name, color, dashed, dots, points: [{ date, y }] }]
export function LineChart({ series, height = 150, unit = '', emptyText = 'Not enough data yet.' }) {
  const all = series.flatMap((s) => s.points);
  if (all.length < 2) return <p className="text-xs text-zinc-500 py-3">{emptyText}</p>;
  const dates = all.map((p) => p.date).sort();
  const d0 = dates[0];
  const span = Math.max(1, diffDays(dates[dates.length - 1], d0));
  let lo = Math.min(...all.map((p) => p.y));
  let hi = Math.max(...all.map((p) => p.y));
  if (hi - lo < 1) {
    lo -= 0.5;
    hi += 0.5;
  }
  const pad = (hi - lo) * 0.12;
  lo -= pad;
  hi += pad;
  const W = 320;
  const H = height;
  const L = 34;
  const R = 8;
  const T = 8;
  const B = 18;
  const x = (d) => L + (diffDays(d, d0) / span) * (W - L - R);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const fmt = (v) => (Math.abs(v) >= 100 ? Math.round(v) : v.toFixed(1));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="chart">
      {[lo + pad, (lo + hi) / 2, hi - pad].map((v, i) => (
        <g key={i}>
          <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#27272a" strokeWidth="1" />
          <text x={L - 4} y={y(v) + 3} textAnchor="end" fontSize="9" fill="#71717a">
            {fmt(v)}
          </text>
        </g>
      ))}
      {series.map((s) => (
        <g key={s.name}>
          {s.points.length > 1 && (
            <polyline
              fill="none"
              stroke={s.color}
              strokeWidth={s.dashed ? 1.5 : 2.5}
              strokeDasharray={s.dashed ? '3 3' : undefined}
              strokeLinejoin="round"
              points={s.points.map((p) => `${x(p.date)},${y(p.y)}`).join(' ')}
            />
          )}
          {s.dots && s.points.map((p) => <circle key={p.date} cx={x(p.date)} cy={y(p.y)} r="2.2" fill={s.color} />)}
        </g>
      ))}
      <text x={L} y={H - 4} fontSize="9" fill="#71717a">
        {shortDate(dates[0])}
      </text>
      <text x={W - R} y={H - 4} textAnchor="end" fontSize="9" fill="#71717a">
        {shortDate(dates[dates.length - 1])}
        {unit ? ` · ${unit}` : ''}
      </text>
    </svg>
  );
}

export function Bar({ value, max, color = 'bg-emerald-400' }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
      <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

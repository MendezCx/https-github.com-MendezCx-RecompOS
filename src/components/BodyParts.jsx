import React, { useMemo, useState } from 'react';
import { Card, Empty, Segmented, inputCls } from './ui';
import { LineChart } from './charts';
import { useApp } from '../state';
import { BODY_SITES, SITE_KEYS, siteSeries, siteSummary } from '../logic/measures';
import { shortDate } from '../logic/dates';

const ENTRY_SITES = BODY_SITES.filter((s) => s.key !== 'waist'); // waist is entered in the check-in card

const fmtChange = (c) => (c === null ? 'needs 2+ weeks' : c === 0 ? 'no change' : `${c > 0 ? '+' : '-'}${Math.abs(c).toFixed(1)} in`);

export function MeasurementsCard() {
  const { day, days, today, viewDate, updateDay } = useApp();
  const [site, setSite] = useState('waist');
  const summaries = useMemo(() => SITE_KEYS.map((k) => siteSummary(days, k, today)), [days, today]);
  const series = useMemo(() => siteSeries(days, site).map((p) => ({ date: p.date, y: p.y })), [days, site]);
  const anyDue = summaries.some((s) => s.latest === null || s.daysAgo >= 14);
  const setSite_ = (key, value) => updateDay((d) => ({ ...d, body: { ...(d.body || {}), [key]: value } }));
  return (
    <Card title={`Body measurements • ${viewDate === today ? 'today' : viewDate}`}>
      <div className="grid grid-cols-3 gap-2">
        {ENTRY_SITES.map((s) => (
          <label key={s.key} className="text-[11px] text-zinc-400">
            {s.label} (in)
            <input
              aria-label={`${s.label} (in)`}
              type="text"
              inputMode="decimal"
              value={day.body?.[s.key] || ''}
              onChange={(e) => setSite_(s.key, e.target.value)}
              className={`${inputCls} mt-1`}
            />
            <span className="mt-0.5 block text-[9px] leading-tight text-zinc-600">{s.hint}</span>
          </label>
        ))}
      </div>
      <p className="text-[11px] text-zinc-500">Waist goes in the Check-in card above. Measure the same way each time, ideally every one to two weeks, and judge by the four-week change, not a single reading.</p>

      <div className="divide-y divide-zinc-800/70 rounded-xl border border-zinc-800">
        <div className="grid grid-cols-4 gap-2 px-3 py-1.5 text-[10px] uppercase tracking-wide text-zinc-500">
          <span>Site</span>
          <span>Latest</span>
          <span className="col-span-2">4-week change</span>
        </div>
        {summaries.map((s, i) => (
          <div key={s.key} className="grid grid-cols-4 gap-2 px-3 py-2 text-xs">
            <span className="text-zinc-300">{BODY_SITES[i].label}</span>
            <span className="font-semibold text-zinc-100">{s.latest ? `${s.latest.y} in` : '–'}</span>
            <span className={`col-span-2 ${s.change4w === null ? 'text-zinc-500' : 'text-zinc-300'}`}>
              {s.latest ? fmtChange(s.change4w) : 'not measured'}
              {s.latest && <span className="text-zinc-600"> · {shortDate(s.latest.date)}</span>}
            </span>
          </div>
        ))}
      </div>
      {anyDue && <p className="text-[11px] text-amber-300/90">Some sites have not been measured in two weeks or more.</p>}

      <Segmented options={BODY_SITES.map((s) => ({ id: s.key, label: s.label }))} value={site} onChange={setSite} />
      {series.length < 2 ? (
        <Empty>Two or more {BODY_SITES.find((s) => s.key === site).label.toLowerCase()} readings are needed for a chart.</Empty>
      ) : (
        <LineChart height={120} series={[{ name: site, color: '#38bdf8', dots: true, points: series }]} unit="in" />
      )}
    </Card>
  );
}

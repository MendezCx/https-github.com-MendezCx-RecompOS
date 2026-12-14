import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, Upload } from 'lucide-react';
import { Btn, Card } from '../components/ui';
import { useApp } from '../state';
import { dailyLogText, setRowsText, setCount, pendingDaily, pendingSets, benchmarkText, benchmarkCells } from '../logic/sheet';
import { buildBackupJSON, buildCsv, parseBackupJSON, todayStr } from '../storage';
import { saveAndShare } from '../exporter';

export default function Export() {
  const app = useApp();
  const { day, store, applyRestoredStore, setConfirm, viewDate, today, settings, setSetting } = app;
  const [copied, setCopied] = useState('');
  const [msg, setMsg] = useState('');
  const [copyErr, setCopyErr] = useState('');

  const flash = (m) => {
    setMsg(m);
    setTimeout(() => setMsg(''), 4000);
  };

  // The single day you are viewing, in your sheet's exact column layout.
  const dailyRow = useMemo(() => dailyLogText([viewDate], store), [viewDate, store]);
  const liftRows = useMemo(() => setRowsText([viewDate], store, { totalRow: settings.sheetTotalRows }), [viewDate, store, settings.sheetTotalRows]);

  // "Catch up": every day your sheet does not have yet, in one paste.
  const dailyDates = useMemo(() => pendingDaily(store, settings.sheetDailyThrough, today), [store, settings.sheetDailyThrough, today]);
  const setDates = useMemo(() => pendingSets(store, settings.sheetSetsThrough, today), [store, settings.sheetSetsThrough, today]);
  const pendingSetCount = useMemo(() => setCount(setDates, store), [setDates, store]);
  const benchmarkCount = useMemo(() => benchmarkCells(store.days).length, [store.days]);

  // Resolves true only if the text really reached the clipboard. The catch-up buttons move your "up to date through" date
  // only on success, so a failed copy can never make you think days were pasted when they were not.
  const copy = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setCopyErr('Could not copy to the clipboard, so nothing was marked as copied. Try again.');
      return false;
    }
    setCopyErr('');
    setCopied(label);
    setTimeout(() => setCopied(''), 2000);
    return true;
  };

  const shareCsv = async () => {
    try {
      await saveAndShare(`RecompOS_${todayStr()}.csv`, buildCsv(store), 'text/csv');
      flash('CSV ready.');
    } catch (e) {
      flash(`Export failed: ${e.message}`);
    }
  };
  const shareBackup = async () => {
    try {
      await app.backupNow();
      flash('Backup ready.');
    } catch (e) {
      flash(`Backup failed: ${e.message}`);
    }
  };
  const restore = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const restored = parseBackupJSON(await file.text());
      const n = Object.keys(restored.days).length;
      setConfirm({
        title: 'Restore this backup?',
        body: `This replaces everything currently in the app with the backup (${n} logged day${n === 1 ? '' : 's'}, ${restored.foods.length} foods, ${restored.templates.length} templates). Progress photos are not part of backups and stay as they are. Back up first if you are unsure.`,
        confirmLabel: 'Restore',
        onConfirm: () => {
          applyRestoredStore(restored); // also discards any widget-logged meals queued before the restore
          flash('Backup restored.');
        }
      });
    } catch (err) {
      flash(err.message);
    }
  };

  return (
    <>
      <Card title="Your Google Sheet: catch up">
        <p className="text-[11px] leading-relaxed text-zinc-400">
          Copies every day your sheet does not have yet in one paste. Tell it the last date your sheet already has; after each copy it moves
          that date forward. Today is included, so copy it last, once you are done logging.
        </p>
        <div className="space-y-1.5 rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
          <label className="block text-[11px] text-zinc-400">
            Daily_Log is up to date through
            <input type="date" aria-label="Daily_Log is up to date through" value={settings.sheetDailyThrough} onChange={(e) => setSetting('sheetDailyThrough', e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none" />
          </label>
          <Btn
            variant="primary"
            className="w-full py-2.5"
            disabled={dailyDates.length === 0}
            onClick={async () => {
              if (await copy(dailyLogText(dailyDates, store), 'catchDaily')) setSetting('sheetDailyThrough', dailyDates[dailyDates.length - 1]);
            }}
          >
            {copied === 'catchDaily' ? <><Check className="w-4 h-4" /> Copied Daily_Log rows!</> : <><Copy className="w-4 h-4" /> Copy Daily_Log rows ({dailyDates.length} {dailyDates.length === 1 ? 'day' : 'days'})</>}
          </Btn>
        </div>
        <div className="space-y-1.5 rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
          <label className="block text-[11px] text-zinc-400">
            Lift_Details set log is up to date through
            <input type="date" aria-label="Lift_Details is up to date through" value={settings.sheetSetsThrough} onChange={(e) => setSetting('sheetSetsThrough', e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none" />
          </label>
          <Btn
            variant="primary"
            className="w-full py-2.5"
            disabled={setDates.length === 0}
            onClick={async () => {
              if (await copy(setRowsText(setDates, store, { totalRow: settings.sheetTotalRows }), 'catchSets')) setSetting('sheetSetsThrough', setDates[setDates.length - 1]);
            }}
          >
            {copied === 'catchSets' ? <><Check className="w-4 h-4" /> Copied set rows!</> : <><Copy className="w-4 h-4" /> Copy set rows ({pendingSetCount} sets, {setDates.length} {setDates.length === 1 ? 'day' : 'days'})</>}
          </Btn>
          <label className="flex items-center gap-2 text-[11px] text-zinc-300">
            <input type="checkbox" aria-label="Add a total row after each day" checked={settings.sheetTotalRows} onChange={(e) => setSetting('sheetTotalRows', e.target.checked)} className="accent-emerald-500" />
            Add a "Total (date)" row after each day, like your sheet
          </label>
        </div>
        <Btn className="w-full py-2.5" disabled={benchmarkCount === 0} onClick={() => copy(benchmarkText(store.days), 'bench')}>
          {copied === 'bench' ? <><Check className="w-4 h-4" /> Copied benchmark rows!</> : <><Copy className="w-4 h-4" /> Copy benchmark rows ({benchmarkCount} lifts)</>}
        </Btn>
        {copyErr && <p className="text-xs leading-relaxed text-rose-300">{copyErr}</p>}
        <p className="text-[10px] text-zinc-600">
          Benchmark rows (peak set, first-hit date, best single-set volume, starting set) are worked out from what you logged in the app, so they
          do not include lifts from before it. Paste them over your benchmarks table.
        </p>
      </Card>
      <Card title={`One day (copy & paste) • ${viewDate}`}>
        <Btn variant="primary" className="w-full py-2.5" onClick={() => copy(dailyRow, 'daily')}>
          {copied === 'daily' ? <><Check className="w-4 h-4" /> Copied Daily_Log Row!</> : <><Copy className="w-4 h-4" /> Copy Daily_Log Row (Paste into Sheet)</>}
        </Btn>
        <Btn className="w-full py-2.5" onClick={() => copy(liftRows || 'No sets logged', 'lifts')}>
          {copied === 'lifts' ? <><Check className="w-4 h-4" /> Copied Lift_Details Rows!</> : <><Copy className="w-4 h-4" /> Copy Lift_Details Rows ({day.sets.length} sets)</>}
        </Btn>
      </Card>
      <Card title="Files & backup">
        <Btn variant="outline" className="w-full py-2.5" onClick={shareCsv}><Download className="w-4 h-4" /> Export CSV (all days)</Btn>
        <Btn variant="outline" className="w-full py-2.5" onClick={shareBackup}><Download className="w-4 h-4" /> Back up everything (JSON)</Btn>
        <label className="w-full py-2.5 px-3 rounded-xl bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-zinc-300 font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer">
          <Upload className="w-4 h-4" /> Restore from backup
          <input type="file" accept=".json,application/json" onChange={restore} className="hidden" />
        </label>
        {msg && <div className="text-[11px] text-emerald-400 font-medium">{msg}</div>}
        <p className="text-[10px] text-zinc-600">Backups include logs, foods, templates and settings. Progress photos stay on this phone only.</p>
      </Card>
    </>
  );
}

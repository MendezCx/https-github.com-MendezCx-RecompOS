import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, Upload } from 'lucide-react';
import { Btn, Card } from '../components/ui';
import { useApp } from '../state';
import { dayStats } from '../derived';
import { buildBackupJSON, buildCsv, parseBackupJSON, todayStr } from '../storage';
import { saveAndShare } from '../exporter';

export default function Export() {
  const app = useApp();
  const { day, store, applyRestoredStore, setConfirm, viewDate } = app;
  const st = dayStats(app);
  const [copied, setCopied] = useState('');
  const [msg, setMsg] = useState('');

  const flash = (m) => {
    setMsg(m);
    setTimeout(() => setMsg(''), 4000);
  };

  const dailyRow = useMemo(() => {
    const notes = `${day.dayType} ${day.splitFocus} (${st.sessionSets} sets, ${st.sessionVol.toFixed(1)} lbs); ${st.protein}g protein / ${st.calories} kcal (${day.meals.map((m) => m.name).join(', ')})`;
    return [
      viewDate, day.dayType, day.splitFocus, st.sessionSets, st.sessionVol.toFixed(1), st.cumulativeVol.toFixed(1), st.calories, st.protein,
      `${st.targetWindow.minCal.toLocaleString()} - ${st.targetWindow.maxCal.toLocaleString()}`,
      st.proteinHit ? `HIT (${st.proteinFloor}g+)` : 'IN PROGRESS', day.weight, notes
    ].join('\t');
  }, [day, st, viewDate]);

  const liftRows = useMemo(
    () => day.sets.map((s, i) => [viewDate, s.exercise, s.group, i + 1, s.weight, s.reps, s.volume].join('\t')).join('\n'),
    [day.sets, viewDate]
  );

  const copy = (text, label) => {
    navigator.clipboard?.writeText(text);
    setCopied(label);
    setTimeout(() => setCopied(''), 2000);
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
      await saveAndShare(`RecompOS_backup_${todayStr()}.json`, buildBackupJSON(store), 'application/json');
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
      <Card title={`Google Sheet (copy & paste) • ${viewDate}`}>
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

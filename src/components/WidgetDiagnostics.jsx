import React, { useState, useSyncExternalStore } from 'react';
import { Card, Btn } from './ui';
import { useApp } from '../state';
import { bridge } from '../widgetBridge';
import { describeDrain, describePublish, describeSteps, formatDiagnostics, getWidgetStatus, subscribeWidgetStatus } from '../widgetStatus';

// Shows whether the app <-> home-screen widget connection is really working. Only exists in the Android app.
export default function WidgetDiagnostics() {
  const { publishWidgetsNow, drainWidgetActions, showToast } = useApp();
  const js = useSyncExternalStore(subscribeWidgetStatus, getWidgetStatus);
  const [native, setNative] = useState(null);
  const [busy, setBusy] = useState(false);

  if (!bridge.isAvailable()) return null;

  const check = async () => {
    setBusy(true);
    setNative(await bridge.status());
    setBusy(false);
  };
  const sendNow = async () => {
    publishWidgetsNow();
    await new Promise((r) => setTimeout(r, 600)); // let the publish settle, then ask native what it sees
    await check();
  };
  const applyNow = async () => {
    await drainWidgetActions();
    await check();
  };
  const copy = async () => {
    const text = formatDiagnostics(js, native);
    try {
      await navigator.clipboard.writeText(text);
      showToast('Diagnostics copied');
    } catch {
      showToast('Could not copy. Take a screenshot instead.');
    }
  };

  const p = js.lastPublish;
  const state = !p ? 'waiting' : p.error || p.accepted === false ? 'problem' : 'ok';
  const badge = { waiting: ['No data sent yet', 'text-zinc-400'], problem: ['Problem', 'text-rose-300'], ok: ['Connected', 'text-emerald-300'] }[state];

  return (
    <Card title="Home-screen widgets" right={<span className={`text-xs font-semibold ${badge[1]}`}>{badge[0]}</span>}>
      <div className="space-y-1 text-[11px] text-zinc-400">
        <div>Last send: <span className="text-zinc-200">{describePublish(p)}</span></div>
        <div>Widget meals: <span className={js.lastDrain && js.lastDrain.error ? 'text-rose-300' : 'text-zinc-200'}>{describeDrain(js.lastDrain)}</span></div>
        <div>Steps: <span className={js.lastSteps && js.lastSteps.error ? 'text-rose-300' : 'text-zinc-200'}>{describeSteps(js.lastSteps)}</span></div>
        {js.lastSkip && <div>Skipped: <span className="text-amber-300">{js.lastSkip.reason}</span></div>}
        <div>
          Last widget tap:{' '}
          <span className="text-zinc-200">
            {js.lastLaunch ? (js.lastLaunch.error ? `ERROR ${js.lastLaunch.error}` : js.lastLaunch.target ? `opened ${js.lastLaunch.target}` : 'nothing pending') : 'none yet'}
          </span>
        </div>
        {native && (
          <div className="mt-2 space-y-1 rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
            {native.error ? (
              <div className="text-rose-300">Native check failed: {native.error}</div>
            ) : (
              <>
                <div>Widgets on screen: <span className="text-zinc-200">protein {native.proteinWidgets}, dashboard {native.dashboardWidgets}, workout {native.workoutWidgets ?? '-'}, progress {native.progressWidgets ?? '-'}, quick log {native.quickLogWidgets ?? '-'}</span></div>
                <div>Protein check-ins: <span className="text-zinc-200">alarm {native.reminderArmed ? 'on' : 'off'}, notifications allowed {String(native.notificationsAllowed ?? '-')}, sent today {native.reminderSentToday ?? '-'}, last check: {native.reminderLast || '-'}</span></div>
                <div>Step sensor: <span className="text-zinc-200">{String(native.stepsSensor ?? '-')}, permission {String(native.stepsPermitted ?? '-')}, steps counted today {native.stepsToday ?? '-'}, refresh tick {native.stepTickArmed ? 'on' : 'off'}</span></div>
                <div>Waiting in the widget outbox: <span className="text-zinc-200">{native.outboxPending ?? '-'}</span></div>
                <div>Native snapshot: <span className="text-zinc-200">{native.snapshot ? `${native.snapshot.date}, seq ${native.snapshot.seq}${native.snapshot.hidden ? ', hidden' : `, ${native.snapshot.protein}g P, ${native.snapshot.calories} kcal`}` : 'none stored'}</span></div>
                <div>Phone date (native): <span className="text-zinc-200">{native.today}</span></div>
                <div>Midnight alarm: <span className="text-zinc-200">{native.alarmArmed ? 'scheduled' : 'not scheduled'}</span></div>
                <div>Native last error: <span className={native.lastError ? 'text-rose-300' : 'text-zinc-200'}>{native.lastError || 'none'}</span></div>
              </>
            )}
          </div>
        )}
      </div>
      <div className="grid grid-cols-4 gap-2">
        <Btn variant="primary" disabled={busy} onClick={sendNow}>Send now</Btn>
        <Btn variant="outline" disabled={busy} onClick={applyNow}>Apply</Btn>
        <Btn variant="outline" disabled={busy} onClick={check}>Check</Btn>
        <Btn variant="outline" onClick={copy}>Copy</Btn>
      </div>
      <p className="text-[10px] text-zinc-600">If something looks wrong, tap Send now, then Copy and paste the text to whoever is helping you. Apply collects meals logged from the widget.</p>
    </Card>
  );
}

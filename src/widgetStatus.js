// Visible record of what the widget bridge is doing, so a broken connection is never silent.
// Shown on the Dashboard ("Home-screen widgets") and copyable for support.
let state = { lastPublish: null, lastSkip: null, lastLaunch: null, lastDrain: null, lastSteps: null };
const listeners = new Set();

export const getWidgetStatus = () => state;
export const subscribeWidgetStatus = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const set = (patch) => {
  state = { ...state, ...patch };
  listeners.forEach((f) => {
    try {
      f();
    } catch {
      /* ignore */
    }
  });
};
export const recordPublish = (r) => set({ lastPublish: { at: Date.now(), ...r } });
export const recordSkip = (reason) => set({ lastSkip: { at: Date.now(), reason } });
export const recordLaunch = (r) => set({ lastLaunch: { at: Date.now(), ...r } });
export const recordSteps = (r) => set({ lastSteps: { at: Date.now(), ...r } });
export const recordDrain = (r) => set({ lastDrain: { at: Date.now(), ...r } });
export const resetWidgetStatus = () => {
  state = { lastPublish: null, lastSkip: null, lastLaunch: null, lastDrain: null, lastSteps: null };
};

const t = (ms) => (ms ? new Date(ms).toLocaleTimeString() : '-');

export function describePublish(p) {
  if (!p) return 'nothing sent yet';
  if (p.error) return `${t(p.at)}  ERROR: ${p.error}`;
  if (p.accepted === false) return `${t(p.at)}  rejected by native (${p.reason || 'unknown'})`;
  return `${t(p.at)}  accepted${p.widgets !== undefined ? `, ${p.widgets} widget(s) on screen` : ''}`;
}

export function describeSteps(r) {
  if (!r) return 'not read yet';
  if (r.skipped) return `${t(r.at)}  ${r.skipped}`;
  if (r.error) return `${t(r.at)}  ERROR: ${r.error}`;
  if (r.ok === false) return `${t(r.at)}  no fresh reading (${r.sensor === false ? 'no step sensor' : r.permitted === false ? 'permission not granted' : 'the phone did not answer in time'}), using the saved total: ${Number(r.steps) || 0} steps`;
  return `${t(r.at)}  ${Number(r.steps) || 0} steps today`;
}

export function describeDrain(d) {
  if (!d) return 'nothing to apply yet';
  if (d.error) return `${t(d.at)}  ERROR: ${d.error}`;
  if (!d.applied && !d.skipped) return `${t(d.at)}  nothing pending`;
  return `${t(d.at)}  applied ${d.applied || 0}${d.skipped ? `, ${d.skipped} already applied` : ''}, ${d.remaining ?? 0} left in the outbox`;
}

export function formatDiagnostics(js, native) {
  const lines = ['RecompOS widget diagnostics', `last send: ${describePublish(js.lastPublish)}`];
  if (js.lastSkip) lines.push(`last skipped: ${js.lastSkip.reason} at ${t(js.lastSkip.at)}`);
  lines.push(`widget meals: ${describeDrain(js.lastDrain)}`);
  lines.push(`steps: ${describeSteps(js.lastSteps)}`);
  lines.push(
    `last widget tap: ${js.lastLaunch ? (js.lastLaunch.error ? `ERROR ${js.lastLaunch.error}` : js.lastLaunch.target ? `opened ${js.lastLaunch.target}${js.lastLaunch.templateId ? ` (template ${js.lastLaunch.templateId})` : ''} at ${t(js.lastLaunch.at)}` : `none pending at ${t(js.lastLaunch.at)}`) : 'none yet'}`
  );
  if (native) {
    if (native.error) lines.push(`native status ERROR: ${native.error}`);
    else {
      lines.push(`android api: ${native.sdk}`);
      lines.push(`widgets on screen: protein=${native.proteinWidgets} dashboard=${native.dashboardWidgets} workout=${native.workoutWidgets ?? '-'} progress=${native.progressWidgets ?? '-'} quicklog=${native.quickLogWidgets ?? '-'}`);
      lines.push(`widget outbox pending: ${native.outboxPending ?? '-'}`);
      lines.push(`check-ins: alarm ${native.reminderArmed ? 'on' : 'off'}  notifications allowed: ${native.notificationsAllowed ?? '-'}  sent today: ${native.reminderSentToday ?? '-'}  last check: ${native.reminderLast || '-'}`);
      lines.push(`step sensor: ${native.stepsSensor ?? '-'}  permission: ${native.stepsPermitted ?? '-'}  steps today (native): ${native.stepsToday ?? '-'}  tick armed: ${native.stepTickArmed ?? '-'}`);
      lines.push(`phone date (native): ${native.today}`);
      lines.push(`native snapshot: ${native.snapshot ? JSON.stringify(native.snapshot) : 'NONE stored'}`);
      lines.push(`midnight alarm: ${native.alarmArmed ? 'scheduled' : 'not scheduled'}`);
      lines.push(`native last error: ${native.lastError || 'none'}`);
    }
  }
  return lines.join('\n');
}

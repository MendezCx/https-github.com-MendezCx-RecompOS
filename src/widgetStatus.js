// Visible record of what the widget bridge is doing, so a broken connection is never silent.
// Shown on the Dashboard ("Home-screen widgets") and copyable for support.
let state = { lastPublish: null, lastSkip: null, lastLaunch: null };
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
export const resetWidgetStatus = () => {
  state = { lastPublish: null, lastSkip: null, lastLaunch: null };
};

const t = (ms) => (ms ? new Date(ms).toLocaleTimeString() : '-');

export function describePublish(p) {
  if (!p) return 'nothing sent yet';
  if (p.error) return `${t(p.at)}  ERROR: ${p.error}`;
  if (p.accepted === false) return `${t(p.at)}  rejected by native (${p.reason || 'unknown'})`;
  return `${t(p.at)}  accepted${p.widgets !== undefined ? `, ${p.widgets} widget(s) on screen` : ''}`;
}

export function formatDiagnostics(js, native) {
  const lines = ['RecompOS widget diagnostics', `last send: ${describePublish(js.lastPublish)}`];
  if (js.lastSkip) lines.push(`last skipped: ${js.lastSkip.reason} at ${t(js.lastSkip.at)}`);
  lines.push(
    `last widget tap: ${js.lastLaunch ? (js.lastLaunch.error ? `ERROR ${js.lastLaunch.error}` : js.lastLaunch.target ? `opened ${js.lastLaunch.target} at ${t(js.lastLaunch.at)}` : `none pending at ${t(js.lastLaunch.at)}`) : 'none yet'}`
  );
  if (native) {
    if (native.error) lines.push(`native status ERROR: ${native.error}`);
    else {
      lines.push(`android api: ${native.sdk}`);
      lines.push(`widgets on screen: protein=${native.proteinWidgets} dashboard=${native.dashboardWidgets}`);
      lines.push(`phone date (native): ${native.today}`);
      lines.push(`native snapshot: ${native.snapshot ? JSON.stringify(native.snapshot) : 'NONE stored'}`);
      lines.push(`midnight alarm: ${native.alarmArmed ? 'scheduled' : 'not scheduled'}`);
      lines.push(`native last error: ${native.lastError || 'none'}`);
    }
  }
  return lines.join('\n');
}

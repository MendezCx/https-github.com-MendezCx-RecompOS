import { Capacitor, registerPlugin } from '@capacitor/core';

// Thin, failure-proof wrapper around the native WidgetBridge plugin (android/.../widget/WidgetBridgePlugin.java).
// In a browser/PWA every call is a safe no-op. A native problem must never break the app.
const WidgetBridge = registerPlugin('WidgetBridge', {
  web: () =>
    Promise.resolve({
      publishSnapshot: async () => ({ accepted: false, reason: 'web' }),
      consumeLaunchTarget: async () => ({}),
      addListener: async () => ({ remove: async () => {} })
    })
});

const isAvailable = () => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

export const bridge = {
  isAvailable,
  async send(snapshot) {
    if (!isAvailable()) return { accepted: false, reason: 'web' };
    return WidgetBridge.publishSnapshot(snapshot);
  },
  // Asks native what it can see (widgets on screen, stored snapshot, last native error). Never throws.
  async status() {
    if (!isAvailable()) return { error: 'not running as the Android app' };
    try {
      return await WidgetBridge.getStatus();
    } catch (e) {
      return { error: String((e && e.message) || e) };
    }
  },
  async consumeLaunchTarget() {
    if (!isAvailable()) return null;
    try {
      const res = await WidgetBridge.consumeLaunchTarget();
      return { target: (res && res.target) || null, templateId: (res && res.templateId) || null };
    } catch (e) {
      return { error: String((e && e.message) || e) };
    }
  },
  // ---- rest timer notification (never throws; the in-app timer is unaffected) ----
  async scheduleRest(endsAt) {
    if (!isAvailable()) return { scheduled: false, unavailable: true };
    try {
      return await WidgetBridge.scheduleRest({ endsAt: Number(endsAt) });
    } catch (e) {
      return { scheduled: false, error: String((e && e.message) || e) };
    }
  },
  async cancelRest() {
    if (!isAvailable()) return { cancelled: false, unavailable: true };
    try {
      return await WidgetBridge.cancelRest();
    } catch (e) {
      return { cancelled: false, error: String((e && e.message) || e) };
    }
  },
  // ---- protein check-in notifications (never throw) ----
  async notificationStatus() {
    if (!isAvailable()) return { permitted: false, unavailable: true };
    try {
      return await WidgetBridge.notificationStatus();
    } catch (e) {
      return { permitted: false, error: String((e && e.message) || e) };
    }
  },
  async requestNotificationPermission() {
    if (!isAvailable()) return { granted: false, unavailable: true };
    try {
      return await WidgetBridge.requestNotificationPermission();
    } catch (e) {
      return { granted: false, error: String((e && e.message) || e) };
    }
  },
  async sendTestReminder() {
    if (!isAvailable()) return { posted: false, unavailable: true };
    try {
      return await WidgetBridge.sendTestReminder();
    } catch (e) {
      return { posted: false, error: String((e && e.message) || e) };
    }
  },
  // ---- phone step sensor (all of these never throw) ----
  async stepsStatus() {
    if (!isAvailable()) return { sensor: false, permitted: false, needsPermission: false, unavailable: true };
    try {
      return await WidgetBridge.stepsStatus();
    } catch (e) {
      return { error: String((e && e.message) || e) };
    }
  },
  async requestStepPermission() {
    if (!isAvailable()) return { granted: false, sensor: false, unavailable: true };
    try {
      return await WidgetBridge.requestStepPermission();
    } catch (e) {
      return { granted: false, error: String((e && e.message) || e) };
    }
  },
  // Takes one reading now and returns today's steps plus recently finished days.
  async sampleSteps() {
    if (!isAvailable()) return { ok: false, unavailable: true };
    try {
      return await WidgetBridge.sampleSteps();
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  },
  async readSteps() {
    if (!isAvailable()) return { ok: false, unavailable: true };
    try {
      return await WidgetBridge.readSteps();
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  },
  // Widget-logged meals waiting for the app to apply them. Never throws.
  async readOutbox() {
    if (!isAvailable()) return { actions: [] };
    try {
      const res = await WidgetBridge.readOutbox();
      if (res && res.error) return { error: String(res.error) };
      return { actions: Array.isArray(res && res.actions) ? res.actions : [] };
    } catch (e) {
      return { error: String((e && e.message) || e) };
    }
  },
  // Only call this AFTER the actions are persisted and published. Never throws.
  async ackOutbox(ids) {
    if (!isAvailable()) return { remaining: 0 };
    try {
      const res = await WidgetBridge.ackOutbox({ ids });
      if (res && res.error) return { error: String(res.error) };
      return { remaining: Number(res && res.remaining) || 0 };
    } catch (e) {
      return { error: String((e && e.message) || e) };
    }
  },
  // A backup restore replaces everything, so pending widget actions from before it are discarded. Never throws.
  async clearOutbox() {
    if (!isAvailable()) return { cleared: true };
    try {
      const res = await WidgetBridge.clearOutbox();
      return res && res.error ? { error: String(res.error) } : { cleared: true };
    } catch (e) {
      return { error: String((e && e.message) || e) };
    }
  },
  async onOutboxChanged(callback) {
    if (!isAvailable()) return () => {};
    try {
      const handle = await WidgetBridge.addListener('outboxChanged', () => callback());
      return () => {
        try {
          handle.remove();
        } catch {
          /* ignore */
        }
      };
    } catch {
      return () => {};
    }
  },
  // Fires when a widget opens the already-running app (works even if visibilitychange never fires).
  async onLaunchTarget(callback) {
    if (!isAvailable()) return () => {};
    try {
      const handle = await WidgetBridge.addListener('launchTarget', () => callback());
      return () => {
        try {
          handle.remove();
        } catch {
          /* ignore */
        }
      };
    } catch {
      return () => {};
    }
  }
};

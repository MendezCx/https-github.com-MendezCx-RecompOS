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
  async consumeLaunchTarget() {
    if (!isAvailable()) return null;
    try {
      const res = await WidgetBridge.consumeLaunchTarget();
      return (res && res.target) || null;
    } catch {
      return null;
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

// The place you were in the app: which tab, and how far down the page. View only. It never holds logs or settings.
export const VIEW_KEY = 'recompos_view_v1';
export const TABS = ['dashboard', 'nutrition', 'workout', 'progress', 'export'];

export function readView(storage = globalThis.localStorage) {
  try {
    const raw = storage && storage.getItem(VIEW_KEY);
    const v = raw ? JSON.parse(raw) : null;
    return {
      tab: v && TABS.includes(v.tab) ? v.tab : 'dashboard',
      scrollY: v && Number.isFinite(Number(v.scrollY)) && Number(v.scrollY) >= 0 ? Math.min(Number(v.scrollY), 1e7) : 0
    };
  } catch {
    return { tab: 'dashboard', scrollY: 0 };
  }
}

export function writeView(view, storage = globalThis.localStorage) {
  try {
    storage && storage.setItem(VIEW_KEY, JSON.stringify({ tab: TABS.includes(view.tab) ? view.tab : 'dashboard', scrollY: Math.max(0, Math.round(Number(view.scrollY) || 0)) }));
  } catch {
    // storage full or blocked: losing the view position is harmless
  }
}

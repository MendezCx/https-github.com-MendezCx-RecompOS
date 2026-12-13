// Serializes snapshot publications to native so an older asynchronous call can never overwrite a newer one.
//   - one send in flight at a time; while it runs, only the LATEST snapshot is kept (latest wins)
//   - every send carries { sessionId, seq }: sessionId is random per launch, seq restarts at 1.
//     Native accepts a different session, or a strictly higher seq within the same session.
//     (No timestamps or persisted counters: backup restores and clock changes could make a new
//     snapshot look "older" and widgets would ignore the app.)
//   - identical content is skipped unless forced; forced resends are throttled
//   - a failing send never throws and never blocks the app
const randomId = () => {
  try {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  } catch {
    /* fall through */
  }
  return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};

export function createPublisher(send, { sessionId = randomId(), now = () => Date.now(), forceThrottleMs = 2000 } = {}) {
  let seq = 0;
  let inFlight = null;
  let pending = null; // { snapshot, force }
  let lastKey = null; // content of the last snapshot native confirmed
  let lastSendAt = -Infinity;

  const run = async () => {
    while (pending) {
      const { snapshot, force } = pending;
      pending = null;
      const key = JSON.stringify(snapshot);
      const sameContent = key === lastKey;
      const forced = force && now() - lastSendAt >= forceThrottleMs;
      if (sameContent && !forced) continue;
      try {
        seq += 1;
        lastSendAt = now();
        const res = await send({ ...snapshot, sessionId, seq });
        if (res && res.accepted === false) continue; // rejected or stale: not confirmed, so a later publish retries
        lastKey = key;
      } catch {
        /* native unavailable or failed: ignore, a later publish retries because lastKey is unchanged */
      }
    }
  };

  return {
    sessionId,
    publish(snapshot, { force = false } = {}) {
      pending = { snapshot, force: force || (pending ? pending.force : false) };
      if (!inFlight) {
        inFlight = run().finally(() => {
          inFlight = null;
        });
      }
      return inFlight;
    },
    // test helper
    idle: () => inFlight || Promise.resolve()
  };
}

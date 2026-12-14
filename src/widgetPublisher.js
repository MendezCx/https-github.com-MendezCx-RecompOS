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

export function createPublisher(send, { sessionId = randomId(), now = () => Date.now(), forceThrottleMs = 2000, onResult = null } = {}) {
  let seq = 0;
  let inFlight = null;
  let running = false; // cleared by the loop itself, synchronously, the moment it has nothing left to send
  let pending = null; // { snapshot, force }
  let lastKey = null; // content of the last snapshot native confirmed
  let lastSendAt = -Infinity;

  const report = (r) => {
    try {
      if (onResult) onResult(r);
    } catch {
      /* a status listener must never break publishing */
    }
  };

  // The loop owns `running`: it is cleared in this function's own finally, i.e. synchronously at the moment the loop
  // has checked `pending` for the last time. (Clearing it from a .then/.finally callback or after an extra await leaves a
  // one-tick gap in which a second publish() sees "running", stores itself in `pending`, and is never sent.)
  const run = async () => {
    let outcome = { accepted: false, skipped: true }; // what the NEWEST publication ended up as
    try {
      while (pending) {
        const { snapshot, force, immediate } = pending;
        pending = null;
        const key = JSON.stringify(snapshot);
        const sameContent = key === lastKey;
        const forced = force && (immediate || now() - lastSendAt >= forceThrottleMs);
        if (sameContent && !forced) {
          outcome = { accepted: true, deduped: true }; // native already has exactly this
          continue;
        }
        try {
          seq += 1;
          lastSendAt = now();
          const res = await send({ ...snapshot, sessionId, seq });
          report({ seq, accepted: res ? res.accepted : undefined, reason: res ? res.reason : undefined, widgets: res ? res.widgets : undefined });
          if (res && res.accepted === false) {
            outcome = { accepted: false, reason: res.reason }; // rejected or stale: not confirmed, so a later publish retries
            continue;
          }
          lastKey = key;
          outcome = { accepted: true };
        } catch (e) {
          // never throws into the app, but the failure is REPORTED so it can be shown instead of hidden
          report({ seq, error: String((e && e.message) || e) });
          outcome = { accepted: false, error: String((e && e.message) || e) };
        }
      }
      return outcome;
    } finally {
      running = false;
    }
  };

  return {
    sessionId,
    publish(snapshot, { force = false, immediate = false } = {}) {
      pending = {
        snapshot,
        force: force || (pending ? pending.force : false),
        immediate: immediate || (pending ? pending.immediate : false)
      };
      if (!running) {
        running = true;
        inFlight = run();
      }
      return inFlight;
    },
    // test helper
    idle: () => inFlight || Promise.resolve()
  };
}

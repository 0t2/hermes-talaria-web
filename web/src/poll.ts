// Polling helpers: change checks that spare React a render when a reply says nothing new, a backoff
// for polls that keep answering the same, and a hook that runs one such poll.
import { useCallback, useEffect, useRef } from "./react";

/** Same content, for plain JSON replies (key order as the server sent it). */
export const sameJson = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

export function sameSet<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): boolean {
  if (a === b) return true;
  if (a.size !== b.size) return false;
  for (const item of a) if (!b.has(item)) return false;
  return true;
}

export function sameMap<K, V>(a: ReadonlyMap<K, V>, b: ReadonlyMap<K, V>): boolean {
  if (a === b) return true;
  if (a.size !== b.size) return false;
  for (const [key, value] of a) if (!b.has(key) || b.get(key) !== value) return false;
  return true;
}

/** A delay that doubles from `min` to `max` while nothing changes, and drops back on a change. */
export class Backoff {
  delay: number;
  constructor(private min: number, private max: number) {
    this.delay = min;
  }
  reset(): number {
    return (this.delay = this.min);
  }
  /** The delay before the next look, after a look that did or did not see a change. */
  next(changed: boolean): number {
    return (this.delay = changed ? this.min : Math.min(this.max, this.delay * 2));
  }
}

/**
 * Runs `load` now and again on a timer while the tab is shown, backing off from `min` to `max`
 * while replies stay the same. A timed look is skipped while another is on its way, so a slow
 * server is never asked twice at once. A reply is used unless `load` has changed since it was
 * asked (another board, say) or a reply asked later was already used. Showing the tab again looks
 * at once. Returns "look now", for
 * after a user action: that always asks, and starts the backoff again.
 */
export function usePoll<T>(
  load: (() => Promise<T>) | null,
  onValue: (value: T) => void,
  onError: (error: unknown) => void,
  min = 5000,
  max = 30_000,
): () => Promise<void> {
  const latest = useRef({ onValue, onError });
  latest.current = { onValue, onError };
  const loadRef = useRef(load);
  loadRef.current = load;
  const s = useRef({ epoch: 0, issued: 0, applied: 0, inFlight: 0, timer: 0, alive: false, last: "", backoff: new Backoff(min, max) }).current;

  const run = useCallback(async (timed: boolean): Promise<void> => {
    const fetch = loadRef.current;
    if (!fetch) return;
    // The look on its way schedules the next when it ends.
    if (timed && s.inFlight > 0) return;
    if (timed && document.visibilityState !== "visible") return schedule();
    const epoch = s.epoch;
    const mine = ++s.issued;
    s.inFlight++;
    try {
      const value = await fetch();
      if (epoch !== s.epoch || mine < s.applied) return;
      s.applied = mine;
      const json = JSON.stringify(value);
      s.backoff.next(json !== s.last);
      s.last = json;
      latest.current.onValue(value);
    } catch (e) {
      if (epoch !== s.epoch || mine < s.applied) return;
      latest.current.onError(e);
    } finally {
      s.inFlight--;
      if (s.inFlight === 0) schedule();
    }
    function schedule() {
      window.clearTimeout(s.timer);
      if (s.alive) s.timer = window.setTimeout(() => void run(true), s.backoff.delay);
    }
  }, []);

  useEffect(() => {
    s.epoch++;
    s.last = "";
    s.backoff.reset();
    s.alive = !!load;
    void run(false);
    return () => {
      s.alive = false;
      window.clearTimeout(s.timer);
    };
  }, [load]);

  // Coming back to the tab looks at once rather than after a backed-off wait, and starts the
  // backoff again. A look already on its way schedules the next one, now at the short delay.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible" || !s.alive) return;
      s.backoff.reset();
      if (s.inFlight > 0) return;
      window.clearTimeout(s.timer);
      void run(false);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  return useCallback(() => {
    s.backoff.reset();
    return run(false);
  }, []);
}

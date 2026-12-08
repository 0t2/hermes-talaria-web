// Which scheduled reports are new since the last read of the inbox: comparison only, no browser or
// network access (tested in test/). The inbox is read again whenever Hermes says the job store
// changed, so the same items come back many times; this decides which of them to announce.

export interface NewsItem {
  sessionId: string;
  deliveredAt?: number | null;
  /** Gateway inbox: the run has not ended. */
  running?: boolean | null;
  /** Stored cron sessions (a dashboard without `inbox.list`): the session list calls the run active. */
  active?: boolean | null;
  unread: boolean;
}

export interface NewsState {
  profile: string;
  /** Finished runs already known, so never announced (again). Newest read first. */
  seen: string[];
  /** Runs seen while still going: announced once they show as finished. */
  pending: string[];
  /** Delivery time of the oldest item of the last read; null when it was empty. */
  oldest: number | null;
}

/** More than any one read returns (200), so an id still listed is never forgotten. */
export const NEWS_SEEN_MAX = 500;

/**
 * The reports to announce after a read, and what to remember for the next one. The first read, and
 * the first one for another profile, announce nothing: what is already there is not news.
 */
export function inboxNews<T extends NewsItem>(
  prev: NewsState | null,
  profile: string,
  items: readonly T[],
  fallback: boolean,
): { state: NewsState; fresh: T[] } {
  const busy = (item: T) => (fallback ? item.active === true : item.running === true);
  const baseline = !prev || prev.profile !== profile;
  const known = new Set(baseline ? [] : prev.seen);
  const waited = new Set(baseline ? [] : prev.pending);
  const before = baseline ? null : prev.oldest;

  const fresh: T[] = [];
  const finished: string[] = [];
  const pending: string[] = [];
  let oldest: number | null = null;
  for (const item of items) {
    const id = item.sessionId;
    const at = item.deliveredAt;
    if (typeof at === "number" && (oldest === null || at < oldest)) oldest = at;
    if (finished.includes(id) || pending.includes(id)) continue;
    if (!known.has(id) && busy(item)) {
      pending.push(id);
      continue;
    }
    finished.push(id);
    if (baseline || known.has(id)) continue;
    // Older than everything the last read held: "load more" brought it up, it did not just arrive.
    const dugUp = !waited.has(id) && before !== null && typeof at === "number" && at < before;
    // Stored cron sessions are never unread on arrival, so there a newly finished run is enough.
    if (!dugUp && (fallback || item.unread)) fresh.push(item);
  }

  const seen = finished.concat((baseline ? [] : prev.seen).filter((id) => !finished.includes(id))).slice(0, NEWS_SEEN_MAX);
  return { state: { profile, seen, pending, oldest }, fresh };
}

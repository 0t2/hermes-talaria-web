// One reader of `session.active_list` for the chat list and the bot roster: both poll it while a
// reply runs, so they share a call on its way and a reply younger than ACTIVE_TTL_MS.
// Protocol: hermes-talaria docs/api/02-chat-streaming.md, `session.active_list`.

export interface ActiveSession {
  /** Runtime id. */
  id?: string;
  /** Stored id. */
  session_key?: string;
  status?: string;
  last_active?: number;
  title?: string;
}

/** Replying: not waiting on the user and not idle. */
export const RUNNING_STATUSES: ReadonlySet<string> = new Set(["starting", "working", "streaming", "resuming"]);

export const ACTIVE_TTL_MS = 2000;

interface Caller {
  call(method: string, params: Record<string, unknown>, timeoutMs?: number): Promise<any>;
}

interface Entry {
  at: number;
  value: ActiveSession[] | null;
  /** Which call `value` came from: a slower, older call must not overwrite a newer reply. */
  seq: number;
  issued: number;
  pending: Promise<ActiveSession[]> | null;
}

export interface ReadOptions {
  /**
   * After something changed (a reply ended): skip the cached reply and any call already on its way,
   * since either may predate the change. Timed polls leave it off and share.
   */
  fresh?: boolean;
  profile?: string;
  now?: () => number;
}

// Per gateway: a branch's own socket must not answer for the main one.
const entries = new WeakMap<object, Map<string, Entry>>();

/** The live sessions; a failure is not kept, so the next caller asks again. */
export function readActiveList(gateway: Caller, { fresh = false, profile, now = Date.now }: ReadOptions = {}): Promise<ActiveSession[]> {
  let profiles = entries.get(gateway);
  if (!profiles) entries.set(gateway, profiles = new Map());
  let entry = profiles.get(profile ?? "");
  if (!entry) profiles.set(profile ?? "", (entry = { at: 0, value: null, seq: 0, issued: 0, pending: null }));
  if (!fresh) {
    if (entry.pending) return entry.pending;
    if (entry.value && now() - entry.at < ACTIVE_TTL_MS) return Promise.resolve(entry.value);
  }
  const mine = entry;
  const seq = ++mine.issued;
  const pending = gateway
    .call("session.active_list", profile ? { profile } : {}, 15_000)
    .then((reply) => {
      const value = ((reply?.sessions ?? []) as ActiveSession[]).filter((s) => !!s && typeof s === "object");
      if (seq > mine.seq) {
        mine.value = value;
        mine.at = now();
        mine.seq = seq;
      }
      return value;
    })
    .finally(() => {
      if (mine.pending === pending) mine.pending = null;
    });
  // Later callers share the newest call.
  entry.pending = pending;
  return pending;
}

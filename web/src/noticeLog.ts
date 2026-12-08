// What happened while this tab was open, for the notification panel's "Recent" list: a reply
// finished, something needs an answer, a scheduled job reported, a group chat moved. Kept in this
// browser only, and never with the words of a reply or a report: a title, what kind of thing it
// was, when, and where to find it. The functions that decide what is kept need no browser (tested
// in test/); the rest reads and writes localStorage.

export type NoticeKind = "ask" | "report" | "reply" | "room";
/** What a notice leads to: a chat, a bot's own chat, a report in the inbox, or a group chat. */
export type NoticeWhere = "chat" | "bot" | "report" | "room";

export interface NoticeEntry {
  kind: NoticeKind;
  where: NoticeWhere;
  title: string;
  /** When it happened, in milliseconds. */
  at: number;
  /** The bot (profile) it belongs to; empty for a group chat. */
  profile: string;
  /** The chat, the run filed in the inbox, or the room. For a bot's own chat, the bot's name. */
  id: string;
}

export const LOG_MAX = 200;
export const LOG_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const TITLE_MAX = 120;

/** What a notice is about. Two notices with the same target are one place to go. */
export const targetKey = (entry: Pick<NoticeEntry, "where" | "profile" | "id">) => `${entry.where}:${entry.profile}:${entry.id}`;

const KINDS: readonly string[] = ["ask", "report", "reply", "room"];
const WHERES: readonly string[] = ["chat", "bot", "report", "room"];

/** The entries of a stored log that can be believed: anything else in storage is dropped. */
export function parseLog(raw: string | null): NoticeEntry[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  const out: NoticeEntry[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const e = item as Record<string, unknown>;
    if (!KINDS.includes(e.kind as string) || !WHERES.includes(e.where as string)) continue;
    if (typeof e.title !== "string" || typeof e.profile !== "string" || typeof e.id !== "string" || !e.id) continue;
    if (typeof e.at !== "number" || !Number.isFinite(e.at)) continue;
    out.push({ kind: e.kind as NoticeKind, where: e.where as NoticeWhere, title: e.title, at: e.at, profile: e.profile, id: e.id });
  }
  return out;
}

/** Newest first, nothing older than thirty days, at most two hundred. */
export function pruneLog(log: readonly NoticeEntry[], now: number): NoticeEntry[] {
  return log
    .filter((entry) => now - entry.at <= LOG_MAX_AGE_MS)
    .sort((a, b) => b.at - a.at)
    .slice(0, LOG_MAX);
}

/**
 * The log with `entry` added. One entry per kind and target: a second reply in the same chat moves
 * its entry to the top instead of adding another.
 */
export function addNotice(log: readonly NoticeEntry[], entry: NoticeEntry, now: number): NoticeEntry[] {
  const key = targetKey(entry);
  const kept = log.filter((other) => other.kind !== entry.kind || targetKey(other) !== key);
  return pruneLog([{ ...entry, title: entry.title.replace(/\s+/g, " ").trim().slice(0, TITLE_MAX) }, ...kept], now);
}

// ---- This browser's copy ---------------------------------------------------------------------

const KEY = "talaria:notices";
let cache: NoticeEntry[] | null = null;
const listeners = new Set<(log: NoticeEntry[]) => void>();

export function readNotices(): NoticeEntry[] {
  if (cache) return cache;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    // Storage blocked: the log lasts until the page is closed.
  }
  cache = pruneLog(parseLog(raw), Date.now());
  return cache;
}

function write(next: NoticeEntry[]) {
  cache = next;
  try {
    if (next.length) window.localStorage.setItem(KEY, JSON.stringify(next));
    else window.localStorage.removeItem(KEY);
  } catch {
    // Kept for this page only.
  }
  listeners.forEach((listener) => listener(next));
}

/**
 * Another tab of this browser wrote the log. Its copy is taken as it stands: a write from this
 * tab's older copy would otherwise drop what was noted over there.
 */
export function noticesWrittenElsewhere(key: string | null, raw: string | null) {
  // A null key is storage cleared as a whole.
  if (key !== null && key !== KEY) return;
  const next = pruneLog(parseLog(raw), Date.now());
  cache = next;
  listeners.forEach((listener) => listener(next));
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (event) => {
    if (event.storageArea === window.localStorage) noticesWrittenElsewhere(event.key, event.newValue);
  });
}

/** Notes that something happened. `at` defaults to now. */
export function recordNotice(entry: Omit<NoticeEntry, "at"> & { at?: number }) {
  if (!entry.id) return;
  const now = Date.now();
  write(addNotice(readNotices(), { ...entry, at: entry.at ?? now }, now));
}

export function clearNotices() {
  write([]);
}

export function onNotices(listener: (log: NoticeEntry[]) => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

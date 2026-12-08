// How far the user has seen what Hermes keeps no unread mark for: a bot's own chat (the roster
// gives when it last moved) and a group chat (how long its log is). Kept in this browser. The
// first sight of a chat sets its mark, so nothing that was already there counts as news.
// Android: notify/Activity.kt and notify/RoomActivity.kt. The comparison needs no browser (tested in test/).

export type Marks = Record<string, number>;

export interface Sighting {
  key: string;
  /** Grows when there is something new: a time, or a place in a log. */
  mark: number;
}

/**
 * Which of `current` moved past their mark, and the marks to keep. Keys under `prefix` that are no
 * longer listed are forgotten; a key seen for the first time is remembered where it stands.
 */
export function unseen(marks: Marks, prefix: string, current: readonly Sighting[]): { fresh: string[]; next: Marks; changed: boolean } {
  const next: Marks = {};
  let changed = false;
  const listed = new Set(current.map((c) => c.key));
  for (const [key, mark] of Object.entries(marks)) {
    if (key.startsWith(prefix) && !listed.has(key)) changed = true;
    else next[key] = mark;
  }
  const fresh: string[] = [];
  for (const { key, mark } of current) {
    const known = next[key];
    if (known === undefined) {
      next[key] = mark;
      changed = true;
    } else if (mark > known) fresh.push(key);
  }
  return { fresh, next, changed };
}

export const botKey = (profile: string) => `bot:${profile}`;
/** A room's log starts over when its authority changes hands: a mark holds for one epoch. */
export const roomKey = (roomId: string, epoch: number) => `room:${roomId}:${epoch}`;

// ---- This browser's copy ---------------------------------------------------------------------

const KEY = "talaria:seen";
let cache: Marks | null = null;
const listeners = new Set<() => void>();

/** The marks in a stored value that can be believed. */
export function parseMarks(raw: string | null): Marks {
  const marks: Marks = {};
  try {
    const value = JSON.parse(raw ?? "null");
    if (value && typeof value === "object" && !Array.isArray(value)) {
      for (const [key, mark] of Object.entries(value)) if (typeof mark === "number" && Number.isFinite(mark)) marks[key] = mark;
    }
  } catch {
    // Unreadable: everything is seen for the first time.
  }
  return marks;
}

export function readMarks(): Marks {
  if (cache) return cache;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    // Blocked: everything is seen for the first time.
  }
  cache = parseMarks(raw);
  return cache;
}

/**
 * Another tab of this browser wrote the marks. Its copy is taken as it stands: a write from this
 * tab's older copy would otherwise put back as unseen what was read over there.
 */
export function marksWrittenElsewhere(key: string | null, raw: string | null) {
  // A null key is storage cleared as a whole.
  if (key !== null && key !== KEY) return;
  cache = parseMarks(raw);
  listeners.forEach((listener) => listener());
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (event) => {
    if (event.storageArea === window.localStorage) marksWrittenElsewhere(event.key, event.newValue);
  });
}

export function writeMarks(next: Marks) {
  cache = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Kept for this page only.
  }
  listeners.forEach((listener) => listener());
}

/** The user has seen `key` up to `mark`. */
export function markSeen(key: string, mark: number) {
  const marks = readMarks();
  if ((marks[key] ?? -Infinity) >= mark) return;
  writeMarks({ ...marks, [key]: mark });
}

export function onMarks(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

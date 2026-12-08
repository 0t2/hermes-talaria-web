// The open chat's decisions that need no socket: what the live overlay becomes when the stored rows
// are read again, whether a message whose answer was lost is in those rows, and when a waiting
// message may go. useChat does the reading and sending around them.
import { emptyLive, type LiveState } from "./live";
import type { Item, UserItem } from "./transcript";

/** The newest stored row among `items`; 0 when none is stored. */
export function newestRow(items: readonly Item[]): number {
  let newest = 0;
  for (const item of items) {
    const row = "rowId" in item ? item.rowId : undefined;
    if (typeof row === "number" && row > newest) newest = row;
  }
  return newest;
}

/**
 * How a message is told from the same words said before: the newest row held when it was sent, and
 * how many unstored bubbles with its text were on screen then (each of those gets a newer row too).
 */
export interface SentMark {
  text: string;
  afterRow: number;
  ahead: number;
}

/** A message this page sent, with the bubble shown for it. */
export interface Sent extends SentMark {
  key: string;
}

const isUser = (item: Item): item is UserItem => item.kind === "user";

/** The bubbles with this text that no stored row shows yet. */
export function unstoredSame(items: readonly Item[], text: string): number {
  const wanted = text.trim();
  return items.filter((item) => isUser(item) && item.rowId === undefined && item.text.trim() === wanted).length;
}

/** Whether the stored rows hold this message: a row newer than the ones seen when it was sent, beyond those of the bubbles ahead of it. */
export function storedSince(items: readonly Item[], mark: SentMark): boolean {
  const wanted = mark.text.trim();
  const rows = items.filter((item) => isUser(item) && typeof item.rowId === "number" && item.rowId > mark.afterRow && item.text.trim() === wanted);
  return rows.length > mark.ahead;
}

/**
 * The overlay once the stored rows were read again. Sub-agent cards and failures are in no row, so
 * they come back in `kept` for the caller to place. `later` is the first message sent after that
 * read began: the rows may not have it or its reply, so its bubble and what followed stay, the
 * bubble itself only until a row shows it.
 */
export function settleLive(prev: LiveState, history: readonly Item[], later: Sent | null): { live: LiveState; kept: Item[] } {
  const at = later ? prev.items.findIndex((item) => item.key === later.key) : -1;
  const before = at < 0 ? prev.items : prev.items.slice(0, at);
  const kept = before.filter((item) => item.kind === "subagent" || (item.kind === "assistant" && item.failed === true));
  if (!later || at < 0) return { live: { ...emptyLive(), todos: prev.todos, todoRevision: prev.todoRevision }, kept };
  const rest = prev.items.slice(storedSince(history, later) ? at + 1 : at);
  return { live: { ...prev, items: rest }, kept };
}

export type SendOutcome = "sent" | "refused" | "unsure" | "moved";

/** Whether the next waiting message may be sent now. */
export function mayRelease(state: { running: boolean; compressing: boolean; held: boolean; open: boolean; count: number }): boolean {
  return !state.running && !state.compressing && !state.held && state.open && state.count > 0;
}

/**
 * What a released message's outcome means for the list. Only a refusal comes back: after a lost
 * connection the stored rows decide whether it went, so it cannot be sent twice. Either way the
 * rest waits, to keep the order.
 */
export function afterRelease(outcome: SendOutcome): { requeue: boolean; hold: boolean } {
  return { requeue: outcome === "refused", hold: outcome === "refused" || outcome === "unsure" };
}

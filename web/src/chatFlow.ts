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

/**
 * The stored row a kept failure card already shows, if any. Hermes closes a failed turn with a row of
 * its own ("Your request was not processed…"), and the reply's final text ends with those words after
 * the reason. The card then takes that row's place, so the notice is not drawn twice; a reload shows
 * the row alone. Only the newest row counts, and only when the card holds its words.
 */
export function coveredFailure(history: readonly Item[], kept: readonly Item[]): { row: string; card: string } | null {
  const last = history[history.length - 1];
  if (last?.kind !== "assistant" || !last.failed) return null;
  const words = last.text.trim();
  if (!words) return null;
  const card = [...kept].reverse().find((item) => item.kind === "assistant" && item.failed === true);
  return card?.kind === "assistant" && card.text.includes(words) ? { row: last.key, card: card.key } : null;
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

export type PendingInput = {
  id: string;
  inputId?: string;
  text: string;
} & ({ status: "queued" } | { status: "unknown"; generation: number });

export interface ServerQueue {
  /** Undefined until this session announces support for holding the queue. */
  held?: boolean;
  pending: PendingInput[];
}

/** Where the composer's next message goes. */
export function routeMessage(state: {
  running: boolean;
  compressing: boolean;
  hasRuntime: boolean;
  sessionAuthority: boolean;
  queue: ServerQueue;
}): "now" | "local" | "gateway" {
  const { running, compressing, hasRuntime, sessionAuthority, queue } = state;
  if (compressing || (running && (!hasRuntime || !sessionAuthority))) return "local";
  if (queue.pending.some((input) => input.status === "unknown")) return "gateway";
  if (!running) return "now";
  return queue.held === undefined ? "local" : "gateway";
}

export function readServerQueue(queue: ServerQueue, info: Record<string, unknown>): ServerQueue {
  if (typeof info.queue_held !== "boolean" && !Array.isArray(info.pending)) return queue;
  const pending = Array.isArray(info.pending)
    ? info.pending.flatMap((row): PendingInput[] => {
        if ((row?.status !== "queued" && row?.status !== "unknown") ||
            typeof row.admission_id !== "string" || !row.admission_id) return [];
        const input = {
          id: row.admission_id,
          inputId: typeof row.input_id === "string" ? row.input_id : undefined,
          text: typeof row.text === "string" ? row.text : "",
        };
        if (row.status === "queued") return [{ ...input, status: "queued" }];
        if (!Number.isSafeInteger(row.execution_generation)) return [];
        return [{ ...input, status: "unknown", generation: row.execution_generation }];
      })
    : queue.pending;
  return { held: typeof info.queue_held === "boolean" ? info.queue_held : queue.held, pending };
}

export function interruptParams(sessionId: string, generation: number, queue: ServerQueue) {
  return {
    session_id: sessionId,
    execution_generation: generation,
    ...(queue.held !== undefined ? { hold_queue: true } : {}),
  };
}

export function queueAction(sessionId: string, input?: Extract<PendingInput, { status: "unknown" }>) {
  return input
    ? { method: "prompt.resolve_unknown", params: { session_id: sessionId, admission_id: input.id, execution_generation: input.generation } }
    : { method: "prompt.resume_queue", params: { session_id: sessionId } };
}

/**
 * How `session.redirect` took a message (gateway/session_busy_controls.py `correct`, the same on
 * 0.23.6 and 1.0.0). "taken": the running turn follows it now. "held": kept for the next turn.
 * "resend": no agent saw it (`rejected` with `delivered: false`, or no turn running any more, which
 * the gateway refuses as `stale_generation`), so it goes as an ordinary message. "refused": another
 * refusal; the words go back to the message box. "unsure": the agent may have read it, so it is not
 * sent again. `refusal` is the reason of a refused call. Android: chat/ChatConnection.kt `correct`.
 */
export function redirectOutcome(reply: unknown, refusal?: string): "taken" | "held" | "resend" | "refused" | "unsure" {
  if (refusal !== undefined) return refusal === "stale_generation" || refusal === "session_idle" ? "resend" : "refused";
  const answer = (reply && typeof reply === "object" ? reply : {}) as { status?: unknown; delivered?: unknown; voice_stopped?: unknown };
  if (answer.voice_stopped === true) return "taken";
  if (answer.status === "redirected") return "taken";
  if (answer.status === "queued") return "held";
  if (answer.status === "rejected" && answer.delivered === false) return "resend";
  return "unsure";
}

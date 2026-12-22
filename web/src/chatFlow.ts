// The open chat's decisions that need no socket: what the live overlay becomes when the stored rows
// are read again, whether a message whose answer was lost is in those rows, and when a waiting
// message may go. useChat does the reading and sending around them.
import { ConnectionLost, isShownRequest, RpcError, type GatewayEvent, type ServerRequest } from "./gateway";
import { emptyLive, setTodos, type LiveState } from "./live";
import { reasonOf } from "./rewind";
import { SignedOutError } from "./sdk";
import { parseUserText, type Item, type ToolItem, type UserItem } from "./transcript";
import type { LocalSteers } from "./outboxes";
import { httpStatus } from "./util";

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

// While a turn runs, its stored prompt may already be followed by steps and their tool results.
// An assistant answer at the end belongs to a previous turn, even if the next prompt repeats it.
function storedPrompt(history: readonly Item[], text: string): boolean {
  if (history[history.length - 1]?.kind === "assistant") return false;
  for (let i = history.length - 1; i >= 0; i--) {
    const item = history[i];
    // A steer is stored as a user row between tool rounds of the same turn.
    // Keep it in the transcript, but look past it for the turn's original prompt.
    if (item.kind === "user" && item.tag === "steered") continue;
    if (item.kind === "user") return item.text === text;
    if (item.kind !== "tool" && item.kind !== "assistant") break;
  }
  return false;
}

/** message.start only names the turn. Its user input arrives in session.info or a running resume. */
export function withStartedPrompt(prev: LiveState, info: Record<string, unknown>, history: readonly Item[]): LiveState {
  if (info.running !== true || !Array.isArray(info.pending)) return prev;
  const row = info.pending.find((input) => input?.status === "started" && !input.steering && !input.automation &&
    !input.display_kind && (info.execution_generation == null || input.execution_generation === info.execution_generation));
  if (!row || typeof row.admission_id !== "string" || !row.admission_id || typeof row.text !== "string") return prev;
  const key = `admitted:${row.admission_id}`;
  // Local sends already have a bubble, sometimes with a local picture or different display text.
  const ended = new Set(prev.ended);
  if (prev.items.some((item) => item.key === key || (isUser(item) && !item.tag && !ended.has(item.key)))) return prev;
  const parsed = parseUserText(row.text);
  if ((!parsed.text && !parsed.attachments.length) || storedPrompt(history, parsed.text)) return prev;
  const items = prev.items.slice();
  const start = items.findIndex((item) => !ended.has(item.key) && (item.kind === "assistant" || item.kind === "tool"));
  items.splice(start < 0 ? items.length : start, 0, { kind: "user", key, ...parsed });
  return { ...prev, items };
}

/** Restore accepted inputs for this running turn only. A steer is never a new prompt. */
export function withResumedSteers(prev: LiveState, info: Record<string, unknown>, local?: LocalSteers): LiveState {
  if (info.running !== true) return prev;
  const rows = new Map<string, string>();
  for (const row of Array.isArray(info.pending) ? info.pending : []) {
    if (row?.status !== "started" || row.steering !== true || row.automation ||
        (row.display_kind && row.display_kind !== "steer") ||
        (info.execution_generation != null && row.execution_generation !== info.execution_generation) ||
        typeof row.admission_id !== "string" || !row.admission_id || typeof row.text !== "string" || !row.text.trim()) continue;
    rows.set("steer:" + row.admission_id, row.text);
  }
  if (local && info.session_id === local.runtime && info.execution_generation === local.generation &&
      info.replay_epoch === local.epoch) {
    // A gateway may also list a direct session.steer as a pending admission.
    const pending = [...rows.values()];
    local.texts.forEach((text, index) => {
      const at = pending.indexOf(text);
      if (at >= 0) pending.splice(at, 1);
      else rows.set("steer:local:" + index, text);
    });
  }
  if (!rows.size) return prev;
  const items = prev.items.slice();
  const existing = items.filter((item): item is UserItem => isUser(item) && item.tag === "steered" && !prev.ended.includes(item.key));
  for (const [key, text] of rows) {
    const parsed = parseUserText(text);
    const at = existing.findIndex(item => item.key === key || item.text === parsed.text);
    if (at >= 0) existing.splice(at, 1);
    else items.push({ kind: "user", key, tag: "steered", ...parsed });
  }
  return items.length === prev.items.length ? prev : { ...prev, items };
}

/** A later history page may supply these rows. Match occurrences, not just distinct texts. */
function storedSteers(history: readonly Item[], live: readonly Item[]): Set<string> | undefined {
  if (!live.some(item => item.key.startsWith("steer:"))) return;
  const counts = new Map<string, number>();
  for (let i = history.length - 1; i >= 0; i--) {
    const row = history[i];
    if (!isUser(row)) continue;
    if (row.tag !== "steered") break;
    counts.set(row.text, (counts.get(row.text) ?? 0) + 1);
  }
  const hidden = new Set<string>();
  for (const item of live) {
    if (!isUser(item) || !item.key.startsWith("steer:")) continue;
    const count = counts.get(item.text) ?? 0;
    if (count) {
      hidden.add(item.key);
      counts.set(item.text, count - 1);
    }
  }
  return hidden;
}

function storedBubble(item: Item, sent: ReadonlySet<string>, history: readonly Item[]): boolean {
  return item.kind === "user" && (sent.has(item.key) ||
    (item.key.startsWith("admitted:") && storedPrompt(history, item.text)));
}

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
 * The overlay once the stored rows were read again. What belonged to replies that ended (`ended`)
 * goes: the rows hold it. Sub-agent cards and failures among it are in no row, so they come back in
 * `kept` for the caller to place (`placeKept`). What came after those ends stays (the next reply under
 * way, a message sent meanwhile), except a bubble of this page's (`sent`) whose message the rows now
 * show. So a settle that runs late, or again, never takes away the reply that followed.
 */
export function settleLive(prev: LiveState, history: readonly Item[], sent: readonly Sent[]): { live: LiveState; kept: Item[] } {
  const ended = new Set(prev.ended);
  const stored = new Set(sent.filter((s) => storedSince(history, s)).map((s) => s.key));
  const kept: Item[] = [];
  const items = prev.items.filter((item) => {
    if (ended.has(item.key)) {
      if (item.kind === "subagent" || (item.kind === "assistant" && item.failed === true)) kept.push(item);
      return false;
    }
    return !storedBubble(item, stored, history);
  });
  if (!items.length) return { live: { ...emptyLive(), todos: prev.todos, todoRevision: prev.todoRevision }, kept };
  return { live: { ...prev, items, ended: [] }, kept };
}

/**
 * Where kept cards go beside the stored rows (after the row `after`, null for the top). Hermes closes
 * a failed turn with a row of its own ("Your request was not processed…"), and the reply's final text
 * ends with those words after the reason: such a card takes the place of the newest failed row whose
 * words it holds (`covers`), so the notice is not drawn twice and the card sits at its own turn even
 * when later turns follow it. Rows another card covers already (`taken`) are skipped; the newest card
 * is matched first. Anything else goes after the newest row.
 */
export function placeKept(
  history: readonly Item[],
  kept: readonly Item[],
  taken: ReadonlySet<string> = new Set(),
): { key: string; after: string | null; covers?: string }[] {
  const used = new Set(taken);
  const newest = history[history.length - 1]?.key ?? null;
  const placed = new Map<string, { key: string; after: string | null; covers?: string }>();
  for (const card of [...kept].reverse()) {
    if (card.kind === "assistant" && card.failed === true) {
      for (let i = history.length - 1; i >= 0; i--) {
        const row = history[i];
        if (row.kind !== "assistant" || !row.failed || used.has(row.key)) continue;
        const words = row.text.trim();
        if (!words || !card.text.includes(words)) continue;
        used.add(row.key);
        placed.set(card.key, { key: card.key, after: row.key, covers: row.key });
        break;
      }
    }
    if (!placed.has(card.key)) placed.set(card.key, { key: card.key, after: newest });
  }
  return kept.map((card) => placed.get(card.key)!);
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
} & ({ status: "queued"; editable?: boolean; steerable?: boolean } | { status: "unknown"; generation: number });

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

/** A running input is no longer queued, but its submission has already reached Hermes. */
export function admittedSubmissions(info: Record<string, unknown>): string[] {
  if (!Array.isArray(info.pending)) return [];
  return info.pending.flatMap(row =>
    (row?.status === "started" || row?.status === "queued" || row?.status === "unknown") &&
    typeof row.admission_id === "string" && row.admission_id &&
    typeof row.input_id === "string" && row.input_id ? [row.input_id] : []);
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
        if (row.status === "queued") {
          if (row.display_kind === "hidden" || row.automation === true) return [];
          const controls = Array.isArray(row.controls) ? row.controls : [];
          return [{ ...input, status: "queued", editable: controls.includes("replace"),
            steerable: row.controls === undefined ? undefined : controls.includes("steer") && !!input.text.trim() }];
        }
        if (!Number.isSafeInteger(row.execution_generation)) return [];
        return [{ ...input, status: "unknown", generation: row.execution_generation }];
      })
    : queue.pending;
  return { held: typeof info.queue_held === "boolean" ? info.queue_held : queue.held, pending };
}

/** Stop ends the running turn only: what is queued runs on, as it does in Hermes's own clients. */
export function interruptParams(sessionId: string, generation: number) {
  return { session_id: sessionId, execution_generation: generation };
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

// ---- Rejoining a running reply ------------------------------------------------------------------

/**
 * The overlay once `session.resume` answered. The stored rows were just read and show every step
 * Hermes wrote, so what the overlay held when the resume was sent (`before`, by key) goes, except
 * sub-agent cards and failures, which no row holds. Events that came while the resume was awaited
 * are kept: the socket was already a viewer of the chat then, and they are the reply's live part.
 * The plan comes from the resume (`todo_state`).
 */
export function rejoinLive(prev: LiveState, before: ReadonlySet<string>, todoState: unknown): LiveState {
  const items = prev.items.filter(
    (item) => !before.has(item.key) || item.kind === "subagent" || (item.kind === "assistant" && item.failed === true),
  );
  return setTodos({ ...prev, items, status: undefined }, todoState);
}

/** An item kept beside the stored transcript (command output, background agents), placed after `after`. */
export interface Extra {
  item: Item;
  after: string | null;
  /** A stored row this item already shows: the row is left out and the item stands in its place. */
  covers?: string;
}

/** Keep the original order, including extras whose anchors have left the loaded pages. */
export function withExtras(history: Item[], extras: readonly Extra[]): Item[] {
  if (!extras.length) return history;
  const groups = new Map<string | null, Item[]>();
  const covered = new Set<string>();
  for (const extra of extras) {
    if (extra.covers !== undefined) covered.add(extra.covers);
    const group = groups.get(extra.after);
    if (group) group.push(extra.item);
    else groups.set(extra.after, [extra.item]);
  }
  const list: Item[] = [];
  const append = (key: string | null) => {
    const group = groups.get(key);
    if (!group) return;
    for (const item of group) list.push(item);
    groups.delete(key);
  };
  append(null);
  for (const item of history) {
    if (!covered.has(item.key)) list.push(item);
    append(item.key);
  }
  for (const extra of extras) if (groups.has(extra.after)) list.push(extra.item);
  return list;
}

export function toolIndex(history: readonly Item[]) {
  const stored = new Map<string, number>();
  history.forEach((item, index) => {
    if (item.kind === "tool") stored.set(item.key, index);
  });
  return stored;
}

/** One card for a call both stored and seen live: the row names it, the events say how it is going. */
function mergeTool(stored: ToolItem, live: ToolItem): ToolItem {
  const finished = stored.result !== undefined || live.result !== undefined || live.running === false;
  return {
    ...stored,
    label: stored.label ?? live.label,
    summary: stored.summary ?? live.summary,
    args: stored.args ?? live.args,
    previews: stored.previews ?? live.previews,
    result: live.result ?? stored.result,
    duration: live.duration ?? stored.duration,
    diff: live.diff ?? stored.diff,
    failed: live.failed ?? stored.failed,
    progress: finished ? undefined : live.progress,
    running: !finished && live.running === true,
  };
}

/**
 * The stored transcript and the live overlay as drawn together. Hermes stores each step of a reply
 * as it goes (the prompt when the turn starts, each step's text and tool calls before the tools run,
 * each result after it), so a page that joins a running reply shows those rows and the overlay adds
 * what comes next:
 * - A live card for a call the rows already hold (`t<callId>`) is drawn once, at the row's place,
 *   with the row's name and arguments and the live result and state.
 * - Live text before such a card is that step's text, which the rows hold too: it is not drawn twice.
 * - While a reply runs, the stored calls at the end of the rows with no result yet are still running.
 */
export function overlayLive(history: readonly Item[], live: readonly Item[], running: boolean, stored = toolIndex(history)): { history: Item[]; tail: Item[] } {
  const changed = new Map<number, Item>();
  let lastStored = -1;
  live.forEach((item, index) => {
    const at = item.kind === "tool" ? stored.get(item.key) : undefined;
    if (at === undefined || item.kind !== "tool") return;
    changed.set(at, mergeTool(history[at] as ToolItem, item));
    lastStored = index;
  });
  if (running) {
    for (let i = history.length - 1; i >= 0 && history[i].kind === "tool"; i--) {
      const card = history[i] as ToolItem;
      if (!changed.has(i) && card.result === undefined && !card.running) changed.set(i, { ...card, running: true });
    }
  }
  const shown = changed.size ? history.map((item, index) => changed.get(index) ?? item) : (history as Item[]);
  // A running resume can name the prompt even when the latest page starts
  // halfway through its tool calls. Put it before those steps until paging
  // brings back the original row. Never move a local send or a queued bubble.
  const prompt = running && live.find((item): item is UserItem => isUser(item) && item.key.startsWith("admitted:"));
  const clipped = prompt && history[history.length - 1]?.kind === "tool" &&
    !history.some(item => isUser(item) && item.tag !== "steered");
  const hidePrompt = prompt && (clipped || storedPrompt(history, prompt.text));
  // Until the current prompt reaches history, its predecessor may end with
  // the very same steer. Only compare against rows belonging to this turn.
  const steers = prompt && !hidePrompt ? undefined : storedSteers(history, live);
  if (lastStored < 0 && !hidePrompt && !steers?.size) return { history: shown, tail: live as Item[] };
  const tail = live.filter((item, index) => {
    if (steers?.has(item.key)) return false;
    if (hidePrompt && item === prompt) return false;
    if (item.kind === "tool" && stored.has(item.key)) return false;
    return !(index < lastStored && item.kind === "assistant" && item.failed !== true);
  });
  return { history: clipped && prompt ? [prompt, ...shown] : shown, tail };
}

// ---- Replaying what was missed ------------------------------------------------------------------

/**
 * Where the open chat's events stand: Hermes numbers each chat's events (`seq`) within a
 * `replay_epoch`. `admit` lets each frame through once, so the replay of `session.events.since`, the
 * frames the next resume writes after it and the live ones never apply the same event twice. A new
 * epoch starts the numbering again. There is no position to ask from until a resume of this chat
 * answered with its epoch (`resumed`).
 */
/** How many times a replay from one position is asked, the socket staying open, before going without it. */
export const REPLAY_TRIES = 2;

type ReplayPosition = Readonly<{ epoch: string; seq: number }>;

export class ReplayCursor {
  private session: string | null = null;
  private epoch = "";
  private seq = 0;
  /** Where a replay asks from at the least: the resume's watermark when the frames up to it were not counted. */
  private floor = 0;
  /** Frames were missed that no replay from here would bring: no position until the next attach. */
  private stale = false;
  /** Each resume starts a new set of attempts, even at the same epoch and sequence. */
  private retries: { position: ReplayPosition; failures: number } | null = null;

  /** Another chat, or none: nothing is known about its numbering. */
  reset(session: string | null = null) {
    this.session = session;
    this.epoch = "";
    this.seq = 0;
    this.floor = 0;
    this.stale = false;
    this.retries = null;
  }

  /** The frames that follow are `session`'s: counted from where it stands, or from nothing for another chat. */
  bind(session: string) {
    if (session !== this.session) this.reset(session);
  }

  /**
   * Another resume of the chat (a model change, an edit) made the socket a viewer of it without a
   * replay first: what Hermes published before that is not coming, and a replay from the count
   * would skip it. The next resync goes without one, from the rows, as when the position is unknown.
   */
  lost() {
    this.stale = true;
  }

  /**
   * Whether a frame of the open chat is new, and if so it is counted. A frame without a number goes
   * through; one from another epoch starts the count again.
   */
  admit(event: Pick<GatewayEvent, "session_id" | "seq" | "replay_epoch">): boolean {
    if (typeof event.seq !== "number" || !Number.isFinite(event.seq) || event.session_id !== this.session) return true;
    if (typeof event.replay_epoch === "string" && event.replay_epoch && event.replay_epoch !== this.epoch) {
      this.epoch = event.replay_epoch;
      this.seq = 0;
      this.floor = 0;
    }
    if (event.seq <= this.seq) return false;
    this.seq = event.seq;
    return true;
  }

  /**
   * A resume of `session` answered with its epoch and watermark (`last_sequence`). On a socket that
   * just became a viewer, frames up to the watermark are in what the resume and the rows describe, or
   * were written before its answer (a replay's catch-up): counting goes on from there. On a socket
   * that was a viewer already (`viewer`), Hermes may still have frames up to the watermark queued for
   * it, after the answer: they are not counted yet, so they are applied when they come.
   */
  resumed(session: string, epoch: unknown, lastSequence: unknown, viewer = false) {
    this.bind(session);
    this.stale = false;
    this.retries = null;
    if (typeof epoch !== "string" || !epoch) return;
    const last = typeof lastSequence === "number" && Number.isSafeInteger(lastSequence) && lastSequence >= 0 ? lastSequence : 0;
    if (epoch !== this.epoch) {
      this.epoch = epoch;
      this.seq = viewer ? 0 : last;
      this.floor = last;
    } else if (!viewer) {
      this.seq = Math.max(this.seq, last);
    }
  }

  /**
   * A replay asked from where the count stands failed in a way that may pass, on a socket still open
   * (a timeout, a busy Hermes). True once that happened `REPLAY_TRIES` times from the same position:
   * the replay is given up (`lost`), so the chat is attached without one rather than not at all.
   */
  replayFailed(at: ReplayPosition): boolean {
    // A late timeout belongs to the position it was asked from, never to the next one.
    if (!this.retries || this.position(this.session) !== at) return false;
    if (++this.retries.failures < REPLAY_TRIES) return false;
    this.lost();
    return true;
  }

  /** What to ask `session.events.since` from; null when `session` is not the chat counted or no resume said its epoch. */
  position(session: string | null): ReplayPosition | null {
    if (!session || session !== this.session || !this.epoch || this.stale) return null;
    const seq = Math.max(this.seq, this.floor);
    // Keep a stable identity while retrying. Live events can move the cursor during an RPC.
    if (this.retries?.position.epoch !== this.epoch || this.retries.position.seq !== seq) {
      this.retries = { position: { epoch: this.epoch, seq }, failures: 0 };
    }
    return this.retries.position;
  }
}

/**
 * Chat frames that come while an attach's `session.resume` is awaited (opening a chat, a resync,
 * starting the session for a message), whether the page knows the chat's id yet or not. Hermes reads
 * what its answer describes, makes the socket a viewer, and answers later: frames that come meanwhile
 * are newer than the answer (or a replay's catch-up), so they are held and applied after it.
 */
export class HeldFrames {
  private holds = new Set<GatewayEvent[]>();
  static readonly LIMIT = 5_000;

  /** Starts holding, until `take`. */
  open(): GatewayEvent[] {
    const hold: GatewayEvent[] = [];
    this.holds.add(hold);
    return hold;
  }

  /** Holds a frame for every resume awaited; false when none is. */
  hold(event: GatewayEvent): boolean {
    if (this.holds.size === 0) return false;
    for (const hold of this.holds) if (hold.length < HeldFrames.LIMIT) hold.push(event);
    return true;
  }

  /** Stops holding and gives the frames of `session` (none when the resume failed), in the order they came. */
  take(hold: GatewayEvent[], session: string | null): GatewayEvent[] {
    this.holds.delete(hold);
    return session ? hold.filter((event) => event.session_id === session) : [];
  }

  clear() {
    this.holds.clear();
  }
}

/** The requests in a resume's or a replay's `open_requests` that this client shows. */
export function readOpenRequests(list: unknown): ServerRequest[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((r): r is ServerRequest => !!r && typeof r === "object" && typeof r.id === "string" && typeof r.method === "string" && isShownRequest(r.method))
    .map((r) => ({ id: r.id, method: r.method, params: r.params ?? {} }));
}

/** `list` with the requests of `more` it does not hold yet, by id. */
export function mergeRequests(list: readonly ServerRequest[], more: readonly ServerRequest[]): ServerRequest[] {
  const added = more.filter((r, i) => !list.some((held) => held.id === r.id) && more.findIndex((o) => o.id === r.id) === i);
  return added.length ? [...list, ...added] : (list as ServerRequest[]);
}

export interface Replay {
  /** The chat asked about: the resume after the replay names it too, or Hermes writes it no catch-up. */
  session: string;
  /** The chat's events after the position asked from, oldest first. */
  events: GatewayEvent[];
  /** Server requests still waiting for an answer. */
  requests: ServerRequest[];
}

/**
 * A `session.events.since` answer for `session`. Null when it cannot be trusted to be complete
 * (`snapshot_required`: another epoch, a position ahead of the chat's, or events already dropped),
 * or is not an answer at all: the stored rows and the resume alone then say where the chat is.
 */
export function readReplay(reply: unknown, session: string): Replay | null {
  if (!reply || typeof reply !== "object") return null;
  const answer = reply as Record<string, unknown>;
  if (answer.snapshot_required === true || answer.truncated === true || !Array.isArray(answer.events)) return null;
  const events = answer.events.filter(
    (e): e is GatewayEvent =>
      !!e && typeof e === "object" && typeof e.type === "string" && (e.session_id === undefined || e.session_id === session),
  );
  return { session, events: events.map((e) => ({ ...e, session_id: session })), requests: readOpenRequests(answer.open_requests) };
}

/**
 * Asks Hermes for the open chat's events after the last one applied. It goes just before
 * `session.resume` of the same id on the same socket: Hermes remembers the position it answered,
 * and that resume writes the events published between the two before the live ones. Null when
 * there is no position yet (the chat was just opened), the answer is incomplete, or Hermes refused in
 * a way that will not change: then the resume and the stored rows are all there is, as before. A
 * closed socket is thrown, for recovery to run the resync again on the next one; another failure
 * that may pass (`recoveryVerdict`) is thrown too, until `REPLAY_TRIES` from the same position.
 */
export async function askReplay(
  call: (method: string, params: Record<string, unknown>, timeoutMs?: number) => Promise<unknown>,
  cursor: ReplayCursor,
  session: string | null,
): Promise<Replay | null> {
  const at = cursor.position(session);
  if (!session || !at) return null;
  let reply: unknown;
  try {
    reply = await call("session.events.since", { session_id: session, last_seen: at.seq, replay_epoch: at.epoch }, 30_000);
  } catch (error) {
    // The socket closed: the whole resync is tried again, from the same position, on the next socket.
    // A plain resume there would lose the part of the reply this would bring.
    if (error instanceof ConnectionLost && !error.message.endsWith(" timed out")) throw error;
    // A timeout or a busy Hermes, the socket still open: tried again, but not for ever. After
    // `REPLAY_TRIES` from the same position the chat is attached without a replay.
    if (recoveryVerdict(error) === "retry" && !cursor.replayFailed(at)) throw error;
    return null;
  }
  // Another chat opened, or a resume of another session, while it was asked.
  if (cursor.position(session) === null) return null;
  return readReplay(reply, session);
}

/**
 * Which chat to resume after a replay: the one the replay was asked about, never the id the stored
 * rows came under. A compressed chat's rows answer under the newest part of it while its live
 * session keeps its first id, and Hermes writes the catch-up only to a resume naming the same id
 * as the replay. Without a replay, the stored id, as before.
 */
export function rejoinTarget(replay: Pick<Replay, "session"> | null, stored: string | null, opened: string): string {
  return replay?.session ?? stored ?? opened;
}

/**
 * The turn counter once a resume answered. Its answer describes the chat as it was when the socket
 * joined, and a frame applied meanwhile may name a newer turn: within the same chat it never goes back.
 */
export function answeredGeneration(previous: number, answered: unknown, sameChat: boolean): number {
  const value = typeof answered === "number" && Number.isFinite(answered) ? answered : 0;
  return sameChat ? Math.max(previous, value) : value;
}

/**
 * The approvals and questions a replay brought that still wait after the resume (its `prompts` and
 * `open_requests`): the ones worth a notification. One answered meanwhile, here or elsewhere, is not.
 */
export function stillAsked(asks: readonly ServerRequest[], open: readonly ServerRequest[]): ServerRequest[] {
  const waiting = new Set(open.map((r) => r.id));
  return asks.filter((ask, i) => waiting.has(ask.id) && asks.findIndex((a) => a.id === ask.id) === i);
}

/**
 * The overlay once a replay carried it on and the rows were read again: it holds the reply as it went
 * on, so it stays, but a bubble this page showed for a message the rows now hold (`sent`, by its
 * key) is drawn from its row instead.
 */
export function afterReplay(prev: LiveState, history: readonly Item[], sent: readonly Sent[]): LiveState {
  const stored = new Set(sent.filter((s) => storedSince(history, s)).map((s) => s.key));
  const items = prev.items.filter(item => !storedBubble(item, stored, history));
  return items.length === prev.items.length ? prev : { ...prev, items };
}

// ---- Recovering a chat that could not be read -------------------------------------------------

/** What recovery re-runs: `resync` reads the rows and attaches again; `settle` only reads the rows. */
export type RecoveryJob = "resync" | "settle";

const merge = (a: RecoveryJob | null, b: RecoveryJob): RecoveryJob => (a === "resync" || b === "resync" ? "resync" : "settle");

/** Waits between tries, in ms: 1, 2, 4, 8, 15, then 30 s for as long as it takes. */
export const RECOVERY_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000];

export function recoveryDelay(failures: number): number {
  return RECOVERY_DELAYS_MS[Math.min(Math.max(failures, 1), RECOVERY_DELAYS_MS.length) - 1];
}

/** Refusals that pass: the store or the runtime is busy, starting or was restarted. */
const PASSING_REFUSALS = new Set(["storage_unavailable", "runtime_draining", "worker_not_live", "stale_epoch", "session_busy", "runtime_coordination_required"]);
/**
 * Gateway codes that pass: 4007 "session no longer live; retry resume", 4009 "busy" or "settling",
 * and an internal error.
 */
const PASSING_CODES = new Set([4007, 4009, -32603]);

/**
 * Whether a failed read or attach is worth trying again. A dropped socket, a network failure, a
 * timeout and a server error pass. A chat that is gone (404) or a refusal that will not change does
 * not, and neither does a sign-out: signing in again reads the chat anew (`session.onChange`).
 */
export function recoveryVerdict(error: unknown): "retry" | "stop" {
  if (error instanceof SignedOutError) return "stop";
  if (error instanceof ConnectionLost) return "retry";
  if (error instanceof RpcError) {
    const reason = reasonOf(error);
    if (reason) return PASSING_REFUSALS.has(reason) ? "retry" : "stop";
    return PASSING_CODES.has(error.code) || error.code >= 5000 ? "retry" : "stop";
  }
  const status = httpStatus(error);
  if (status !== null) return status >= 500 || status === 408 || status === 429 ? "retry" : "stop";
  // A fetch that never got a reply (TypeError), an aborted one, anything else: it may pass.
  return "retry";
}

/**
 * Runs the open chat's recovery: one job at a time, a request made meanwhile runs after it, and a
 * job that failed in a way that may pass (`recoveryVerdict`) is tried again after a growing wait
 * while the socket is open. `nudge` (the tab or the network came back) tries at once. When the
 * socket is not open nothing runs: its reopening asks again. `reset` forgets everything, for
 * another chat.
 */
export class Recovery {
  private job: RecoveryJob | null = null;
  private busy = false;
  private failures = 0;
  private timer = 0;
  private epoch = 0;

  constructor(
    private readonly run: (job: RecoveryJob) => Promise<void>,
    private readonly open: () => boolean,
  ) {}

  /** A job is waiting: failed and not yet tried again, or asked for while the socket was down. */
  get wanted(): boolean {
    return this.job !== null;
  }

  request(job: RecoveryJob) {
    this.job = merge(this.job, job);
    if (this.busy) return;
    this.clearTimer();
    void this.start();
  }

  nudge() {
    if (!this.job || this.busy) return;
    this.clearTimer();
    void this.start();
  }

  /** The socket left "open": stop waiting, the job stays for its reopening. */
  pause() {
    this.clearTimer();
  }

  reset() {
    this.epoch++;
    this.clearTimer();
    this.job = null;
    this.busy = false;
    this.failures = 0;
  }

  private clearTimer() {
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = 0;
  }

  private async start() {
    const job = this.job;
    if (!job || this.busy || !this.open()) return;
    this.job = null;
    this.busy = true;
    const epoch = this.epoch;
    let retry = false;
    try {
      await this.run(job);
      if (epoch === this.epoch) this.failures = 0;
    } catch (error) {
      if (epoch === this.epoch) {
        retry = recoveryVerdict(error) === "retry";
        this.failures = retry ? this.failures + 1 : 0;
      }
    } finally {
      if (epoch === this.epoch) this.busy = false;
    }
    if (epoch !== this.epoch) return;
    // Asked for again while it ran: at once, as one job.
    if (this.job) {
      if (retry) this.job = merge(this.job, job);
      void this.start();
      return;
    }
    if (!retry) return;
    this.job = job;
    this.timer = window.setTimeout(() => {
      this.timer = 0;
      void this.start();
    }, recoveryDelay(this.failures));
  }
}

/** An authority snapshot can stay lazy until the next prompt. It already accepts session settings. */
export function resumeSettingsReady(snapshot: { info?: { lazy?: boolean }; authority_epoch?: unknown }): boolean {
  return !!snapshot.info && (snapshot.info.lazy !== true || typeof snapshot.authority_epoch === "number");
}

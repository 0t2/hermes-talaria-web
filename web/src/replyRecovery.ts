import type { GatewayEvent } from "./gateway";
import { applyEvents, type LiveState, type ReplyPrefix } from "./live";

// A cancelled or steered queue entry has its own completion, without a turn generation.
export function settlesQueueOnly(event: GatewayEvent) {
  const p = event.payload;
  return event.type === "message.complete" && event.execution_generation == null &&
    p?.admission_id && (p.outcome === "cancelled" || p.outcome === "steered");
}

interface Position {
  epoch: string;
  seq: number;
}

type Saved = ReplyPrefix & Position & { time: number };

/** Tab-local only. The same stored chat may have a different agent, runtime or server epoch. */
export class ReplyPrefixes {
  private entries = new Map<string, Saved>();

  save(profile: string | undefined, stored: string | null, runtime: string | null, at: Position | null, live: LiveState) {
    if (!stored || !runtime || !at) return;
    const key = JSON.stringify([profile ?? "default", stored, runtime, at.epoch]);
    this.entries.delete(key);
    const item = live.items.find((row) => row.kind === "assistant" && row.streaming);
    if (item?.kind !== "assistant" || !item.piece || !item.text || item.incomplete ||
        item.text.length !== live.received[item.piece] || item.text.length > 128 * 1024) return;
    this.entries.set(key, { piece: item.piece, text: item.text, ...at, time: Date.now() });
    if (this.entries.size > 8) this.entries.delete(this.entries.keys().next().value!);
  }

  take(profile: string | undefined, stored: string, runtime: string, at: Position): Saved | undefined {
    const key = JSON.stringify([profile ?? "default", stored, runtime, at.epoch]);
    const saved = this.entries.get(key);
    this.entries.delete(key);
    if (saved && saved.seq <= at.seq && Date.now() - saved.time < 600_000) return saved;
  }
}

interface RecoveryText {
  prefix?: ReplyPrefix;
  events: GatewayEvent[];
}

/**
 * The resume already made this socket a viewer. Only read the active text through its watermark.
 * Newer frames belong to HeldFrames, and tools, questions and completed steps to resume + REST.
 */
export async function recentReply(
  call: (method: string, params: Record<string, unknown>, timeout: number) => Promise<any>,
  runtime: string,
  at: Position,
  prefix?: Saved,
): Promise<RecoveryText> {
  const fallback = { prefix, events: [] };
  const read = (after: number) => call("session.events.since", {
    session_id: runtime, last_seen: after, replay_epoch: at.epoch,
  }, 3000);
  const after = prefix?.seq ?? 0;
  try {
    let reply = await read(after);
    // A long turn may have evicted the start. Try one bounded window of recent events.
    if ((reply?.snapshot_required || reply?.truncated) && at.seq - 128 > after) reply = await read(at.seq - 128);
    if (reply?.snapshot_required || reply?.truncated || !Array.isArray(reply?.events)) return fallback;
    const epoch = reply.replay_epoch ?? reply.epoch;
    if (epoch && epoch !== at.epoch) return { events: [] };

    let events: GatewayEvent[] = [];
    let piece: string | undefined;
    for (const event of reply.events as GatewayEvent[]) {
      if (!event || (event.session_id && event.session_id !== runtime) ||
          (event.replay_epoch && event.replay_epoch !== at.epoch) ||
          !Number.isSafeInteger(event.seq) || event.seq! <= after || event.seq! > at.seq) continue;
      if (settlesQueueOnly(event)) continue;
      switch (event.type) {
        case "message.start": case "message.interim": case "message.complete": case "error":
        case "tool.start": case "tool.complete": case "reasoning.delta":
          events = [];
          prefix = undefined;
          break;
        case "message.delta": {
          const p = event.payload;
          if (!p || typeof p.turn_id !== "string" || !p.turn_id || !Number.isSafeInteger(p.segment) ||
              typeof p.offset !== "number" || !Number.isSafeInteger(p.offset) || p.offset < 0 || typeof p.text !== "string") break;
          const next = p.turn_id + ":" + p.segment;
          if (piece !== next) events = [];
          piece = next;
          events.push(event);
        }
      }
    }
    return { prefix, events };
  } catch {
    // A failed optional read must not undo the subscription or delay the next live delta indefinitely.
    return fallback;
  }
}

export function restoreReply(live: LiveState, text: RecoveryText): LiveState {
  // rejoinLive dropped the old bubble. Its offsets must not suppress the text that replaces it.
  return applyEvents({ ...live, received: {}, prefix: text.prefix }, text.events);
}

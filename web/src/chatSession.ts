// The socket can view several sessions. Only one supplies the transcript on screen.
import { answeredGeneration, askReplay, HeldFrames, ReplayCursor } from "./chatFlow";
import type { GatewayEvent } from "./gateway";

type Call = (method: string, params: Record<string, unknown>, timeoutMs?: number) => Promise<any>;
type Snapshot = Record<string, any>;

export class ChatSession {
  runtimeId: string | null = null;
  /** Interrupts and steers name a turn, never just its session. */
  generation = 0;
  readonly cursor = new ReplayCursor();
  readonly frames = new HeldFrames();
  /** Returning to a chat on the same socket does not make the socket a new viewer. */
  readonly viewing = new Set<string>();

  reset() {
    this.runtimeId = null;
    this.generation = 0;
    this.cursor.reset();
    this.frames.clear();
  }

  created(reply: Snapshot) {
    this.runtimeId = reply.session_id;
    this.generation = typeof reply.execution_generation === "number" ? reply.execution_generation : 0;
    this.cursor.resumed(reply.session_id, reply.replay_epoch, reply.last_sequence, this.viewing.has(reply.session_id));
    this.viewing.add(reply.session_id);
  }

  /** A resume for a mutation also subscribes the socket, but has no matching history read. */
  sawResume(snapshot: unknown) {
    const id = (snapshot as { session_id?: unknown } | null)?.session_id;
    if (typeof id !== "string" || this.runtimeId !== id || this.viewing.has(id)) return;
    this.viewing.add(id);
    this.cursor.lost();
  }

  replay(call: Call) {
    return askReplay(call, this.cursor, this.runtimeId);
  }

  /** Frames can arrive between Hermes taking the snapshot and sending its reply. Apply the
   * snapshot first, then those frames, and only then advance to the resume's watermark. */
  async resume(
    call: Call, id: string, current: () => boolean, restore: (snapshot: Snapshot) => void,
    receive: (event: GatewayEvent) => void, prepare?: (snapshot: Snapshot) => Promise<void>,
  ): Promise<Snapshot | false> {
    if (!current()) return false;
    const hold = this.frames.open();
    let reply: Snapshot;
    try {
      reply = await call("session.resume", { session_id: id, omit_messages: true }, 60_000);
      // Keep live frames held while recovering the prefix of an in-progress reply.
      if (prepare && current()) await prepare(reply);
    } catch (error) {
      // We may already have been a viewer. A refusal must not lose those live frames.
      for (const event of this.frames.take(hold, current() ? this.runtimeId : null)) receive(event);
      throw error;
    }
    if (!current()) {
      this.frames.take(hold, null);
      return false;
    }
    const sid = reply.session_id;
    const wasViewer = this.viewing.has(sid);
    this.generation = answeredGeneration(this.generation, reply.execution_generation, this.runtimeId === sid);
    this.runtimeId = sid;
    this.cursor.bind(sid);
    this.viewing.add(sid);
    const held = this.frames.take(hold, sid);
    restore(reply);
    for (const event of held) receive(event);
    this.cursor.resumed(sid, reply.replay_epoch, reply.last_sequence, wasViewer);
    return reply;
  }
}

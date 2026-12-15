import { afterEach, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import type { MessageRow } from "../src/api";
import { afterReplay, answeredGeneration, askReplay, HeldFrames, mergeRequests, overlayLive, placeKept, readOpenRequests, readReplay, Recovery, recoveryDelay, recoveryVerdict, rejoinLive, rejoinTarget, ReplayCursor, REPLAY_TRIES, settleLive, stillAsked, type RecoveryJob } from "../src/chatFlow";
import { ConnectionLost, RpcError, type GatewayEvent } from "../src/gateway";
import { applyEvent, emptyLive, type LiveState } from "../src/live";
import { HttpError, SignedOutError } from "../src/sdk";
import { buildTranscript, type Item, type ToolItem } from "../src/transcript";

// ---- What a running turn's stored rows look like ---------------------------------------------------
// Hermes 0.23.6 and 1.0.0 store the prompt when the turn starts (agent/turn_context.py
// `_persist_turn_start`), each step's text and tool calls before the tools run
// (agent/turn_tool_round.py), each result after its tool (agent/tool_executor.py), and a steer as
// its own user row after the newest result (agent/prompt_builder.py `steer_user_row`). Queued
// prompts wait in the admission table and get a row only when their turn starts.

const row = (id: number, role: MessageRow["role"], content: unknown, extra: Partial<MessageRow> = {}): MessageRow => ({
  id,
  role,
  content,
  timestamp: 1_700_000_000 + id,
  ...extra,
});
const call = (id: string, command: string) => ({ id, type: "function", function: { name: "terminal", arguments: JSON.stringify({ command }) } });

/** A reply three steps in: A finished, a steer came, B finished, C runs. */
const runningRows = [
  row(1, "user", "earlier"),
  row(2, "assistant", "done before"),
  row(3, "user", "run the steps"),
  row(4, "assistant", "Step A.", { tool_calls: [call("ca", "sleep 12; echo A")] }),
  row(5, "tool", "A", { tool_call_id: "ca" }),
  row(6, "user", "faster please", { display_kind: "steer" }),
  row(7, "assistant", "Step B.", { tool_calls: [call("cb", "sleep 12; echo B")] }),
  row(8, "tool", "B", { tool_call_id: "cb" }),
  row(9, "assistant", "Step C.", { tool_calls: [call("cc", "sleep 12; echo C")] }),
] as MessageRow[];

const keys = (items: readonly Item[]) => items.map((item) => item.key);
const event = (type: string, payload: Record<string, unknown>) => ({ type, session_id: "s", payload });

test("a running turn's stored rows read in the order they happened, steer included", () => {
  const history = buildTranscript(runningRows);
  assert.deepEqual(keys(history), ["m1", "m2", "m3", "m4", "tca", "m6", "m7", "tcb", "m9", "tcc"]);
  assert.equal((history[5] as any).tag, "steered");
  assert.equal((history[4] as ToolItem).result, "A");
  assert.equal((history[9] as ToolItem).result, undefined);
});

test("joining a running reply shows every stored step, and the call still running as running", () => {
  const history = buildTranscript(runningRows);
  const { history: shown, tail } = overlayLive(history, [], true);
  assert.deepEqual(keys(shown), keys(history));
  assert.equal((shown.at(-1) as ToolItem).running, true);
  // Finished calls are not running, and nothing is marked once the reply is over.
  assert.equal((shown[4] as ToolItem).running, undefined);
  assert.equal((overlayLive(history, [], false).history.at(-1) as ToolItem).running, undefined);
  assert.deepEqual(tail, []);
});

test("an older turn's call with no result is not taken for a running one", () => {
  const history = buildTranscript([row(1, "user", "x"), row(2, "assistant", "", { tool_calls: [call("c1", "ls")] }), row(3, "assistant", "gave up")] as MessageRow[]);
  assert.equal((overlayLive(history, [], true).history[1] as ToolItem).running, undefined);
});

test("a live result for a stored call fills that card in place: one card, one key", () => {
  const history = buildTranscript(runningRows);
  // Only the result arrives: the call's tool.start came before this page attached.
  let live = applyEvent(emptyLive(), event("tool.complete", { tool_id: "cc", name: "terminal", result_text: "C", duration_s: 12.1 }));
  live = applyEvent(live, event("message.delta", { text: "All done", turn_id: "t", segment: 3 }));
  const { history: shown, tail } = overlayLive(history, live.items, true);
  const card = shown.at(-1) as ToolItem;
  assert.equal(card.key, "tcc");
  assert.equal(card.summary, "sleep 12; echo C");
  assert.equal(card.result, "C");
  assert.equal(card.duration, 12.1);
  assert.equal(card.running, false);
  assert.deepEqual(tail.map((item) => item.kind), ["assistant"]);
  const all = keys([...shown, ...tail]);
  assert.equal(new Set(all).size, all.length);
});

test("a live start for a call already stored runs in the stored card", () => {
  const history = buildTranscript(runningRows);
  // An approval held the call after its row was stored; the tool starts only now.
  const live = applyEvent(emptyLive(), event("tool.start", { tool_id: "cc", name: "terminal", context: "echo C" }));
  const { history: shown, tail } = overlayLive(history, live.items, true);
  const card = shown.at(-1) as ToolItem;
  assert.equal(card.running, true);
  assert.equal(card.summary, "sleep 12; echo C");
  assert.deepEqual(tail, []);
});

test("live text of a step the rows were read again with is drawn once", () => {
  // Rows read again after the attach: step C was stored after the live part began.
  const history = buildTranscript(runningRows);
  let live = applyEvent(emptyLive(), event("message.delta", { text: "Step C.", turn_id: "t", segment: 2 }));
  live = applyEvent(live, event("tool.start", { tool_id: "cc", name: "terminal" }));
  live = applyEvent(live, event("message.delta", { text: "Then", turn_id: "t", segment: 3 }));
  const { tail } = overlayLive(history, live.items, true);
  assert.deepEqual(tail.map((item) => (item as any).text), ["Then"]);
});

test("live cards for calls no row holds stay after the rows", () => {
  const history = buildTranscript(runningRows.slice(0, 4));
  const live = applyEvent(emptyLive(), event("tool.start", { tool_id: "cz", name: "terminal" }));
  const { tail } = overlayLive(history, live.items, true);
  assert.deepEqual(keys(tail), ["tcz"]);
});

test("rejoining drops what the overlay held when the resume went out and keeps what came after", () => {
  const failed: Item = { kind: "assistant", key: "l1", text: "boom", failed: true };
  const agent = { kind: "subagent", key: "s1", goal: "g", status: "running" } as Item;
  const old: Item = { kind: "assistant", key: "l0", text: "partial", streaming: true };
  const oldCard: Item = { kind: "tool", key: "tca", callId: "ca", name: "terminal", running: true };
  const prev: LiveState = { ...emptyLive(), items: [old, oldCard, failed, agent], status: "Preparing terminal" };
  // Arrived while the resume was awaited.
  const fresh = applyEvent(prev, event("tool.start", { tool_id: "cb", name: "terminal" }));
  const next = rejoinLive(fresh, new Set(keys(prev.items)), { todos: [{ id: "1", content: "x", status: "pending" }], revision: 3 });
  assert.deepEqual(keys(next.items), ["l1", "s1", "tcb"]);
  assert.equal(next.status, undefined);
  assert.equal(next.todos.length, 1);
  assert.equal(next.todoRevision, 3);
  // Nothing held before (opening a chat): everything that came stays.
  assert.deepEqual(keys(rejoinLive(fresh, new Set(), null).items), keys(fresh.items));
});

// ---- Replaying what was missed (session.events.since) ---------------------------------------------
// gateway/session_controls.py `events_since` and gateway/session_events.py `since`/`catch_up`, the same
// on 0.23.6 and 1.0.0: events after `last_seen` in seq order, or `snapshot_required` with none; the
// resume that follows on the same socket, naming the same id, writes what was published between the
// two before live frames.

const EPOCH = "e1";
const frame = (seq: number, type: string, payload: Record<string, unknown>, epoch = EPOCH, session = "s"): GatewayEvent => ({
  type,
  session_id: session,
  payload,
  seq,
  replay_epoch: epoch,
});
const delta = (seq: number, text: string, epoch = EPOCH) => frame(seq, "message.delta", { text }, epoch);

/** The chat's event path as useChat runs it: each frame once, then onto the overlay. */
function viewer(cursor: ReplayCursor, start: LiveState = emptyLive()) {
  const view = { live: start, applied: [] as number[] };
  const apply = (e: GatewayEvent) => {
    if (!cursor.admit(e)) return;
    view.applied.push(e.seq ?? -1);
    view.live = applyEvent(view.live, e);
  };
  return { view, apply };
}

const since = (events: GatewayEvent[], extra: Record<string, unknown> = {}) => ({
  events,
  latest_seq: events.at(-1)?.seq ?? 0,
  last_sequence: events.at(-1)?.seq ?? 0,
  epoch: EPOCH,
  replay_epoch: EPOCH,
  truncated: false,
  snapshot_required: false,
  count: events.length,
  open_requests: [],
  ...extra,
});
type Call = (method: string, params: Record<string, unknown>, timeoutMs?: number) => Promise<unknown>;
const answering = (answer: unknown): Call => async () => answer;

const textOf = (state: LiveState) => state.items.filter((item) => item.kind === "assistant").map((item) => (item as any).text).join("|");

test("there is nothing to replay from until a resume of the chat says its epoch", async () => {
  const cursor = new ReplayCursor();
  assert.equal(cursor.position("s"), null);
  cursor.resumed("s", undefined, 4);
  assert.equal(cursor.position("s"), null);
  cursor.resumed("s", EPOCH, 4);
  assert.deepEqual(cursor.position("s"), { epoch: EPOCH, seq: 4 });
  // Another chat, or none: no position.
  assert.equal(cursor.position("other"), null);
  assert.equal(cursor.position(null), null);
  // A chat just opened (no position): nothing is asked.
  let asked = 0;
  assert.equal(await askReplay(async () => (asked++, since([])), new ReplayCursor(), "s"), null);
  assert.equal(asked, 0);
});

test("the missed events are applied once, though the resume's catch-up and the live frames repeat them", async () => {
  const cursor = new ReplayCursor();
  cursor.resumed("s", EPOCH, 2);
  const { view, apply } = viewer(cursor);
  apply(frame(3, "message.start", {}));
  apply(delta(4, "Hel"));
  // The socket died here. Hermes went on with 5..7; the replay answers them.
  let params: Record<string, unknown> | undefined;
  const replay = await askReplay(
    async (method, p) => {
      assert.equal(method, "session.events.since");
      params = p;
      return since([delta(5, "lo "), frame(6, "tool.start", { tool_id: "c1", name: "terminal" }), delta(7, "wor")]);
    },
    cursor,
    "s",
  );
  assert.ok(replay);
  assert.deepEqual(params, { session_id: "s", last_seen: 4, replay_epoch: EPOCH });
  replay.events.forEach(apply);
  // The resume writes what came after the answer (8), and a frame already replayed can come again.
  for (const e of [delta(7, "wor"), delta(8, "ld")]) apply(e);
  // A new socket: it was no viewer before this resume.
  cursor.resumed("s", EPOCH, 8, false);
  // Live, with one more repeat.
  for (const e of [delta(8, "ld"), delta(9, "!")]) apply(e);
  assert.deepEqual(view.applied, [3, 4, 5, 6, 7, 8, 9]);
  assert.equal(textOf(view.live), "Hello |world!");
  assert.deepEqual(keys(view.live.items.filter((item) => item.kind === "tool")), ["tc1"]);
  assert.deepEqual(cursor.position("s"), { epoch: EPOCH, seq: 9 });
});

test("frames already applied live are dropped when the replay answers them again", async () => {
  const cursor = new ReplayCursor();
  cursor.resumed("s", EPOCH, 0);
  const { view, apply } = viewer(cursor);
  apply(delta(1, "a"));
  apply(delta(2, "b"));
  (await askReplay(answering(since([delta(1, "a"), delta(2, "b"), delta(3, "c")])), cursor, "s"))!.events.forEach(apply);
  assert.equal(textOf(view.live), "abc");
  assert.deepEqual(view.applied, [1, 2, 3]);
});

test("a replay that cannot be trusted is not applied: the resume and the rows decide, as before", async () => {
  for (const answer of [
    since([], { snapshot_required: true, truncated: true }),
    since([delta(5, "x")], { truncated: true }),
    { not: "an answer" },
    null,
  ]) {
    const cursor = new ReplayCursor();
    cursor.resumed("s", EPOCH, 4);
    assert.equal(await askReplay(answering(answer), cursor, "s"), null);
  }
  // Refused in a way that will not change, or a method this Hermes does not have: the same.
  for (const failure of [new RpcError(4090, "refused", { reason: "invalid_params" }), new RpcError(-32601, "no such method")]) {
    const cursor = new ReplayCursor();
    cursor.resumed("s", EPOCH, 4);
    assert.equal(await askReplay(async () => { throw failure; }, cursor, "s"), null);
  }
  // Another chat opened while it was asked.
  const moved = new ReplayCursor();
  moved.resumed("s", EPOCH, 4);
  assert.equal(await askReplay(async () => (moved.reset(), since([delta(5, "x")])), moved, "s"), null);
  // After a snapshot_required the resume says where the chat is, in a new epoch: counting starts there.
  const cursor = new ReplayCursor();
  cursor.resumed("s", EPOCH, 40);
  cursor.resumed("s", "e2", 3);
  assert.deepEqual(cursor.position("s"), { epoch: "e2", seq: 3 });
  const { view, apply } = viewer(cursor);
  apply(delta(3, "old", "e2"));
  apply(delta(4, "new", "e2"));
  assert.deepEqual(view.applied, [4]);
});

test("another epoch starts the numbering again", () => {
  const cursor = new ReplayCursor();
  cursor.resumed("s", EPOCH, 50);
  const { view, apply } = viewer(cursor);
  apply(delta(50, "seen"));
  // Hermes's ring for the chat was evicted: a new epoch, counted from 1.
  apply(delta(1, "a", "e2"));
  apply(delta(2, "b", "e2"));
  apply(delta(2, "b", "e2"));
  assert.deepEqual(view.applied, [1, 2]);
  assert.deepEqual(cursor.position("s"), { epoch: "e2", seq: 2 });
  // The same epoch from a resume keeps the count; frames without a number always go through.
  cursor.resumed("s", "e2", 1);
  assert.deepEqual(cursor.position("s"), { epoch: "e2", seq: 2 });
  assert.equal(cursor.admit({ session_id: "s" }), true);
  // Another chat's numbering is not this one's.
  cursor.resumed("t", "e9", 7);
  assert.equal(cursor.position("s"), null);
  assert.deepEqual(cursor.position("t"), { epoch: "e9", seq: 7 });
  cursor.reset();
  assert.equal(cursor.position("t"), null);
});

test("requests still waiting come back from the replay, once", async () => {
  const secret = { id: "srq-1", method: "secret", params: { session_id: "s", prompt: "key" } };
  const sudo = { id: "srq-2", method: "sudo", params: { session_id: "s", command: "ls" } };
  const windowOnly = { id: "srq-3", method: "terminal.read", params: {} };
  const cursor = new ReplayCursor();
  cursor.resumed("s", EPOCH, 1);
  const replay = await askReplay(answering(since([], { open_requests: [secret, sudo, windowOnly, { id: 4 }] })), cursor, "s");
  assert.deepEqual(replay?.requests.map((r) => r.id), ["srq-1", "srq-2"]);
  // Already on screen (shown before the socket went): not shown twice.
  const shown = mergeRequests([secret], replay!.requests);
  assert.deepEqual(shown.map((r) => r.id), ["srq-1", "srq-2"]);
  assert.equal(mergeRequests(shown, replay!.requests), shown);
  assert.deepEqual(mergeRequests([], [secret, secret]).map((r) => r.id), ["srq-1"]);
  assert.deepEqual(readOpenRequests([sudo, windowOnly, null]).map((r) => r.id), ["srq-2"]);
});

test("a replay keeps only the open chat's events, in order", () => {
  const replay = readReplay(since([delta(5, "a"), { ...delta(6, "b"), session_id: "other" }, delta(7, "c")]), "s");
  assert.deepEqual(replay?.events.map((e) => e.seq), [5, 7]);
});

test("after a replay the overlay stays, but a bubble the rows now hold is drawn from its row", () => {
  const history = buildTranscript([row(1, "user", "earlier"), row(2, "assistant", "ok"), row(3, "user", "run it")] as MessageRow[]);
  const sent = [
    { key: "u1", text: "run it", afterRow: 2, ahead: 0 },
    { key: "u2", text: "and then this", afterRow: 2, ahead: 0 },
  ];
  const prev: LiveState = {
    ...emptyLive(),
    items: [
      { kind: "user", key: "u1", text: "run it" },
      { kind: "assistant", key: "l1", text: "Working on it", streaming: true },
      { kind: "user", key: "u2", text: "and then this", tag: "queued" },
    ] as Item[],
  };
  assert.deepEqual(keys(afterReplay(prev, history, sent).items), ["l1", "u2"]);
  // Nothing stored that the overlay shows: the same state.
  assert.equal(afterReplay(prev, history.slice(0, 2), sent), prev);
});

// A compressed chat's rows answer under its newest part (C); its live session and the replay's
// position are under its first id (L). Hermes writes the catch-up only to a resume of L.
test("after a replay the chat is resumed under the id the replay asked about, not the rows' id", async () => {
  const cursor = new ReplayCursor();
  cursor.resumed("L", EPOCH, 4);
  const replay = await askReplay(answering(since([], {})), cursor, "L");
  assert.equal(replay?.session, "L");
  assert.equal(rejoinTarget(replay, "C", "opened"), "L");
  // No replay: the stored id, as before.
  assert.equal(rejoinTarget(null, "C", "opened"), "C");
  assert.equal(rejoinTarget(null, null, "opened"), "opened");
});

// Hermes makes the socket a viewer before it answers the resume, so a reply's end can come first.
// Every chat frame is held while an attach's resume is awaited, whether the page holds the chat's id
// yet (a resync) or not (opening it, after session.reclaimed or a 4001).
test("frames that come before the resume's answer are applied after it, not lost", () => {
  const held = new HeldFrames();
  assert.equal(held.hold(delta(1, "x")), false);
  const hold = held.open();
  // The reply ended while the resume was awaited; another chat's frame came too.
  for (const e of [frame(11, "message.complete", { text: "Done." }, EPOCH, "L"), frame(3, "message.delta", { text: "?" }, EPOCH, "other"), frame(12, "session.info", { running: false }, EPOCH, "L")]) {
    assert.equal(held.hold(e), true);
  }
  // The answer: running (taken when it joined), watermark 10.
  const cursor = new ReplayCursor();
  cursor.resumed("L", EPOCH, 10);
  const { view, apply } = viewer(cursor);
  const frames = held.take(hold, "L");
  assert.deepEqual(frames.map((e) => e.seq), [11, 12]);
  frames.forEach(apply);
  assert.deepEqual(view.applied, [11, 12]);
  assert.equal(textOf(view.live), "Done.");
  // Taken: nothing more is held. A resume that failed gives nothing.
  assert.equal(held.hold(delta(13, "y")), false);
  const failed = held.open();
  held.hold(delta(14, "z"));
  assert.deepEqual(held.take(failed, null), []);
});

test("approvals a replay brought are noted only if the resume still has them waiting", () => {
  const ask = (id: string) => ({ id, method: "approval", params: { prompt_id: id } });
  // a1 was answered from another device while this page was away; a2 still waits.
  assert.deepEqual(stillAsked([ask("a1"), ask("a2"), ask("a2")], [ask("a2"), ask("a9")]).map((r) => r.id), ["a2"]);
  assert.deepEqual(stillAsked([ask("a1")], []), []);
});

// The replay crosses a reply's end into the next reply (queued, or sent from another device). The
// next reply's replayed start must survive the settle of the first, and the first's failure card
// must go to its own turn.
test("a replay that crosses a reply's end keeps the next reply's start", () => {
  const cursor = new ReplayCursor();
  cursor.resumed("s", EPOCH, 2);
  const { view, apply } = viewer(cursor, applyEvent(applyEvent(emptyLive(), frame(1, "message.start", {})), delta(2, "First rep")));
  [delta(3, "ly."), frame(4, "message.complete", { text: "First reply." }), frame(5, "message.start", {}), delta(6, "Second, so f")].forEach(apply);
  // The rows read again hold the first reply: its items go, the second's stay.
  const history = buildTranscript([row(1, "user", "one"), row(2, "assistant", "First reply."), row(3, "user", "two")] as MessageRow[]);
  const { live: next, kept } = settleLive(view.live, history, []);
  assert.equal(textOf(next), "Second, so f");
  assert.deepEqual(kept, []);
});

test("a reply that failed in a replay is settled at its own turn, below no later one", () => {
  const NOTICE = "Your request was not processed.";
  const cursor = new ReplayCursor();
  cursor.resumed("s", EPOCH, 1);
  const { view, apply } = viewer(cursor, applyEvent(emptyLive(), frame(1, "message.start", {})));
  [frame(2, "message.complete", { status: "error", text: `Key refused.\n\n${NOTICE}` }), frame(3, "message.start", {}), delta(4, "Now")].forEach(apply);
  const history = buildTranscript([
    row(1, "user", "one"),
    row(2, "assistant", NOTICE, { display_kind: "failed_turn" }),
    row(3, "user", "two"),
  ] as MessageRow[]);
  const { live: next, kept } = settleLive(view.live, history, []);
  // The card leaves the overlay (it would be drawn after every row) and goes beside its closing row.
  assert.equal(textOf(next), "Now");
  assert.equal(kept.length, 1);
  assert.deepEqual(placeKept(history, kept), [{ key: kept[0].key, after: "m2", covers: "m2" }]);
});

// A reply ended live, its settle's read failed, then the socket went and the next reply started
// while the page was away: the waiting settle became part of the resync, and the replay holds no end.
test("a reply that ended before the replay is settled by the resync, while the next one runs", () => {
  const cursor = new ReplayCursor();
  cursor.resumed("s", EPOCH, 0);
  const { view, apply } = viewer(cursor);
  [frame(1, "message.start", {}), delta(2, "Hello there."), frame(3, "message.complete", { text: "Hello there." })].forEach(apply);
  // Replayed after the reconnect: the next reply under way.
  [frame(4, "message.start", {}), delta(5, "Next")].forEach(apply);
  const history = buildTranscript([row(1, "user", "hi"), row(2, "assistant", "Hello there."), row(3, "user", "more")] as MessageRow[]);
  const { live: next } = settleLive(view.live, history, []);
  assert.equal(textOf(next), "Next");
  // Drawn once: the stored answer, then the running reply.
  assert.deepEqual(overlayLive(history, next.items, true).tail.map((item) => (item as any).text), ["Next"]);
});

// A resync applied a replay holding a reply's end, then failed (the socket dropped before the resume
// answered); the retry's replay starts after that end. What the first attempt applied still goes.
test("what a failed attempt's replay ended is still settled by the retry", () => {
  const cursor = new ReplayCursor();
  cursor.resumed("s", EPOCH, 2);
  const { view, apply } = viewer(cursor, applyEvent(applyEvent(emptyLive(), frame(1, "message.start", {})), delta(2, "Done")));
  // Attempt 1.
  [frame(3, "message.complete", { text: "Done." }), frame(4, "message.start", {}), delta(5, "Go")].forEach(apply);
  // Attempt 2, after the reconnect: only more of the second reply.
  [delta(6, "ing")].forEach(apply);
  const history = buildTranscript([row(1, "user", "a"), row(2, "assistant", "Done."), row(3, "user", "b")] as MessageRow[]);
  assert.equal(textOf(settleLive(view.live, history, []).live), "Going");
});

// A reply ended live, its settle's read failed, then the socket went: the waiting settle became part
// of the resync. A replay with nothing new must still settle, or the answer is drawn twice.
test("after a replay with nothing new, the reply that ended is settled", () => {
  const cursor = new ReplayCursor();
  cursor.resumed("s", EPOCH, 0);
  const { view, apply } = viewer(cursor);
  [frame(1, "message.start", {}), frame(2, "message.complete", { text: "Hello there." })].forEach(apply);
  const history = buildTranscript([row(1, "user", "hi"), row(2, "assistant", "Hello there.")] as MessageRow[]);
  assert.equal(overlayLive(history, view.live.items, false).tail.length, 1);
  assert.deepEqual(settleLive(view.live, history, []).live.items, []);
});

// Hermes reads a resume's answer, then makes the socket a viewer and awaits more before answering:
// frames published meanwhile come first. They are held, then applied over the answer.
test("frames held while the resume was awaited are applied after its answer and counted before its watermark", () => {
  const held = new HeldFrames();
  const hold = held.open();
  // A replay's catch-up (up to the watermark 10) and a newer live frame.
  for (const e of [delta(9, "caught "), delta(10, "up "), delta(11, "live")]) held.hold(e);
  const cursor = new ReplayCursor();
  cursor.resumed("s", EPOCH, 8);
  const { view, apply } = viewer(cursor);
  cursor.bind("s");
  held.take(hold, "s").forEach(apply);
  cursor.resumed("s", EPOCH, 10, false);
  assert.deepEqual(view.applied, [9, 10, 11]);
  assert.equal(textOf(view.live), "caught up live");
  assert.deepEqual(cursor.position("s"), { epoch: EPOCH, seq: 11 });
  // The turn counter never goes back within a chat; another chat takes the answer's.
  assert.equal(answeredGeneration(4, 3, true), 4);
  assert.equal(answeredGeneration(4, 5, true), 5);
  assert.equal(answeredGeneration(4, 1, false), 1);
  assert.equal(answeredGeneration(4, undefined, false), 0);
});

// A model change resumed the chat on a reconnected socket before the resync did: the socket is a
// viewer from that moment, and what was published before it is not coming.
test("a resume made elsewhere on a new socket leaves no position to replay from until the next attach", () => {
  const cursor = new ReplayCursor();
  cursor.resumed("s", EPOCH, 100);
  cursor.lost();
  assert.equal(cursor.position("s"), null);
  // Frames still count meanwhile.
  assert.equal(cursor.admit(delta(151, "x")), true);
  assert.equal(cursor.admit(delta(151, "x")), false);
  cursor.resumed("s", EPOCH, 160, true);
  assert.deepEqual(cursor.position("s"), { epoch: EPOCH, seq: 151 });
});

// Hermes sends a viewer's frames from a queue and answers a resume directly, so on a socket that was
// a viewer already the answer can overtake frames up to its watermark.
test("a resume on a socket that was a viewer already does not skip the frames still queued for it", () => {
  const cursor = new ReplayCursor();
  cursor.resumed("s", EPOCH, 4);
  const { view, apply } = viewer(cursor);
  apply(delta(5, "a"));
  // Watermark 8; frames 6..8 are still queued behind the answer.
  cursor.resumed("s", EPOCH, 8, true);
  for (const e of [delta(6, "b"), delta(7, "c"), delta(8, "d")]) apply(e);
  assert.deepEqual(view.applied, [5, 6, 7, 8]);
  assert.equal(textOf(view.live), "abcd");
  // A chat opened on a socket that already views it: no count yet, so its queued frames apply, but a
  // replay asks from the watermark rather than from the ring's start.
  const fresh = new ReplayCursor();
  fresh.resumed("s", EPOCH, 8, true);
  assert.deepEqual(fresh.position("s"), { epoch: EPOCH, seq: 8 });
  assert.equal(fresh.admit(delta(7, "c")), true);
  // A socket that just became a viewer: the frames up to the watermark are described already.
  const reopened = new ReplayCursor();
  reopened.resumed("s", EPOCH, 4);
  reopened.resumed("s", EPOCH, 8, false);
  assert.equal(reopened.admit(delta(7, "c")), false);
});

// The socket dropped while the replay was asked. Taking that for "no replay" would resume on the next
// socket without one, and the part of the reply it would have brought would be lost: the resync fails
// instead, and recovery runs it again from the same position.
test("a replay lost with its socket fails the resync, every time, from the same position", async () => {
  const cursor = new ReplayCursor();
  cursor.resumed("s", EPOCH, 4);
  const gone = new ConnectionLost("Chat connection closed");
  for (let i = 0; i < 3; i++) await assert.rejects(askReplay(async () => { throw gone; }, cursor, "s"), gone);
  assert.deepEqual(cursor.position("s"), { epoch: EPOCH, seq: 4 });
});

// A replay that times out, or finds Hermes busy, on a socket that stays open is tried again, but must
// not keep the chat from being attached: after REPLAY_TRIES from one position it is given up.
test("a replay that keeps failing on an open socket is given up after two tries, and the chat attached without it", async () => {
  assert.equal(REPLAY_TRIES, 2);
  for (const failure of [new ConnectionLost("session.events.since timed out"), new RpcError(4090, "busy", { reason: "storage_unavailable" })]) {
    const cursor = new ReplayCursor();
    cursor.resumed("s", EPOCH, 4);
    await assert.rejects(askReplay(async () => { throw failure; }, cursor, "s"), failure);
    assert.equal(await askReplay(async () => { throw failure; }, cursor, "s"), null);
    // No position until the next attach: the resync after it goes without a replay too.
    assert.equal(cursor.position("s"), null);
    cursor.resumed("s", EPOCH, 9);
    assert.deepEqual(cursor.position("s"), { epoch: EPOCH, seq: 9 });
  }
  // Tries from different positions are counted apart.
  const moving = new ReplayCursor();
  moving.resumed("s", EPOCH, 4);
  const busy = new RpcError(4090, "busy", { reason: "storage_unavailable" });
  await assert.rejects(askReplay(async () => { throw busy; }, moving, "s"), busy);
  moving.admit(delta(5, "x"));
  await assert.rejects(askReplay(async () => { throw busy; }, moving, "s"), busy);
});

for (const change of ["another chat", "a fresh resume", "a newer event", "a new epoch"]) {
  test(`a late replay timeout does not cost ${change} a retry`, async () => {
    const cursor = new ReplayCursor();
    cursor.resumed("s", EPOCH, 4);
    const timeout = new ConnectionLost("session.events.since timed out");
    const busy = async () => { throw timeout; };
    await assert.rejects(askReplay(busy, cursor, "s"), timeout);
    let fail!: (error: Error) => void;
    const old = askReplay(() => new Promise((_resolve, reject) => (fail = reject)), cursor, "s");

    const session = change === "another chat" ? "other" : "s";
    if (change === "a newer event") cursor.admit(delta(5, "next"));
    else if (change === "a new epoch") cursor.admit({ session_id: session, replay_epoch: "new", seq: 4 });
    else cursor.resumed(session, EPOCH, 4);

    // Fail the last allowed attempt without reading the new position first.
    fail(timeout);
    await assert.rejects(old, timeout);

    // Only failures of replays requested from the current position count toward giving up.
    await assert.rejects(askReplay(busy, cursor, session), timeout);
    assert.deepEqual(cursor.position(session), {
      epoch: change === "a new epoch" ? "new" : EPOCH,
      seq: change === "a newer event" ? 5 : 4,
    });
    assert.equal(await askReplay(busy, cursor, session), null);
    assert.equal(cursor.position(session), null);
  });
}

// ---- Trying a failed read again ----------------------------------------------------------------------

test("waits grow to 30 s and stay there", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 20].map(recoveryDelay), [1000, 2000, 4000, 8000, 15000, 30000, 30000, 30000]);
});

test("what passes is tried again, and what will not change is not", () => {
  const again = [
    new ConnectionLost("closed"),
    new TypeError("Failed to fetch"),
    new HttpError(502, "bad gateway"),
    new HttpError(503, ""),
    new HttpError(429, ""),
    new RpcError(4007, "session no longer live; retry resume"),
    new RpcError(4009, "session busy"),
    new RpcError(4000, "storage_unavailable", { reason: "storage_unavailable" }),
    new RpcError(4000, "runtime_draining"),
  ];
  for (const error of again) assert.equal(recoveryVerdict(error), "retry", error.message);
  const stop = [
    new HttpError(404, "not found"),
    new HttpError(403, "forbidden"),
    new SignedOutError(401, "{}"),
    new RpcError(4000, "not_found", { reason: "not_found" }),
    new RpcError(4000, "permission_denied"),
    new RpcError(4000, "profile_mismatch", { reason: "profile_mismatch" }),
    new RpcError(-32602, "Invalid params"),
  ];
  for (const error of stop) assert.equal(recoveryVerdict(error), "stop", error.message);
});

let open = true;
let runs: RecoveryJob[] = [];
let outcomes: (Error | null)[] = [];
let recovery: Recovery;
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

function failingThen() {
  return new Recovery(
    async (job) => {
      runs.push(job);
      const outcome = outcomes.shift() ?? null;
      if (outcome) throw outcome;
    },
    () => open,
  );
}

beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout"] });
  open = true;
  runs = [];
  outcomes = [];
  recovery = failingThen();
});
afterEach(() => mock.timers.reset());

test("a failed read is tried again after 1, 2 and 4 s, and stops once it works", async () => {
  outcomes = [new ConnectionLost("x"), new TypeError("Failed to fetch"), new HttpError(500, ""), null];
  recovery.request("resync");
  await settle();
  assert.equal(runs.length, 1);
  for (const wait of [1000, 2000, 4000]) {
    const before: number = runs.length;
    mock.timers.tick(wait - 1);
    await settle();
    assert.equal(runs.length, before, `no try before ${wait} ms`);
    mock.timers.tick(1);
    await settle();
    assert.equal(runs.length, before + 1, `a try after ${wait} ms`);
  }
  assert.equal(recovery.wanted, false);
  mock.timers.tick(60_000);
  await settle();
  assert.equal(runs.length, 4);
});

test("a chat that is gone, or a sign-out, is not tried again", async () => {
  for (const error of [new HttpError(404, ""), new SignedOutError(401, "{}"), new RpcError(4000, "not_found")]) {
    runs = [];
    outcomes = [error];
    recovery.request("resync");
    await settle();
    mock.timers.tick(60_000);
    await settle();
    assert.equal(runs.length, 1, error.message);
    assert.equal(recovery.wanted, false);
  }
});

test("coming back tries at once instead of waiting", async () => {
  outcomes = [new ConnectionLost("x"), new ConnectionLost("x")];
  recovery.request("resync");
  await settle();
  mock.timers.tick(1000);
  await settle();
  assert.equal(runs.length, 2);
  // Now waiting 2 s; the tab shows again.
  recovery.nudge();
  await settle();
  assert.equal(runs.length, 3);
  // A nudge with nothing waiting does nothing.
  recovery.nudge();
  await settle();
  assert.equal(runs.length, 3);
});

test("requests made while one runs become one run after it, a full one if any asked for it", async () => {
  let finish = () => {};
  recovery = new Recovery(
    (job) => {
      runs.push(job);
      return runs.length === 1 ? new Promise<void>((resolve) => (finish = resolve)) : Promise.resolve();
    },
    () => open,
  );
  recovery.request("settle");
  await settle();
  recovery.request("settle");
  recovery.request("resync");
  recovery.request("settle");
  finish();
  await settle();
  await settle();
  assert.deepEqual(runs, ["settle", "resync"]);
});

test("nothing runs while the socket is down; the wait is dropped and the reopening asks again", async () => {
  outcomes = [new ConnectionLost("x")];
  recovery.request("resync");
  await settle();
  open = false;
  recovery.pause();
  mock.timers.tick(60_000);
  await settle();
  assert.equal(runs.length, 1);
  assert.equal(recovery.wanted, true);
  recovery.request("resync");
  await settle();
  assert.equal(runs.length, 1, "not while down");
  open = true;
  recovery.request("resync");
  await settle();
  assert.equal(runs.length, 2);
  assert.equal(recovery.wanted, false);
});

test("another chat opened: a run under way and its waits are forgotten", async () => {
  let fail = (_e: Error) => {};
  recovery = new Recovery(
    (job) => {
      runs.push(job);
      return new Promise<void>((_resolve, reject) => (fail = reject));
    },
    () => open,
  );
  recovery.request("resync");
  await settle();
  recovery.reset();
  fail(new ConnectionLost("x"));
  await settle();
  mock.timers.tick(60_000);
  await settle();
  assert.equal(runs.length, 1);
  assert.equal(recovery.wanted, false);
});

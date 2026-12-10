import { test } from "node:test";
import assert from "node:assert/strict";
import { afterRelease, coveredFailure, interruptParams, mayRelease, newestRow, queueAction, readServerQueue, redirectOutcome, routeMessage, settleLive, storedSince, unstoredSame, type ServerQueue } from "../src/chatFlow";
import { ownChatOf } from "../src/lastChat";
import { emptyLive, type LiveState } from "../src/live";
import type { Item } from "../src/transcript";

const stored = (rowId: number, text: string): Item => ({ kind: "user", key: `m${rowId}`, text, attachments: [], rowId });
const answer = (rowId: number, text: string): Item => ({ kind: "assistant", key: `a${rowId}`, text, rowId });
const bubble = (key: string, text: string): Item => ({ kind: "user", key, text, attachments: [] });
const live = (items: Item[]): LiveState => ({ ...emptyLive(), items, todos: [{ id: "1", content: "x", status: "pending" }], todoRevision: 4 });

test("the newest stored row is found among items that have none", () => {
  assert.equal(newestRow([]), 0);
  assert.equal(newestRow([stored(3, "a"), answer(9, "b"), bubble("ux1", "c")]), 9);
});

test("a message is stored only when a row newer than the ones seen at sending carries its text", () => {
  const history = [stored(5, "ok"), answer(6, "sure"), stored(7, "next")];
  // The same words said earlier are not this message.
  assert.equal(storedSince(history, { text: "ok", afterRow: 6, ahead: 0 }), false);
  assert.equal(storedSince(history, { text: " next ", afterRow: 6, ahead: 0 }), true);
  assert.equal(storedSince(history, { text: "ok", afterRow: 4, ahead: 0 }), true);
});

test("the same words sent just before, not yet in the rows read, are not mistaken for the message", () => {
  // "ok" was on screen, unstored, when a second "ok" was sent: one new row is the first one's.
  const mark = { text: "ok", afterRow: 4, ahead: 1 };
  assert.equal(storedSince([stored(5, "ok"), answer(6, "sure")], mark), false);
  assert.equal(storedSince([stored(5, "ok"), answer(6, "sure"), stored(7, "ok")], mark), true);
  assert.equal(unstoredSame([bubble("ux1", "ok"), stored(5, "ok"), bubble("ux2", "other")], "ok "), 1);
});

test("settling with nothing sent meanwhile clears the overlay and keeps what no row holds", () => {
  const failed: Item = { kind: "assistant", key: "l1", text: "boom", failed: true };
  const agent = { kind: "subagent", key: "s1" } as Item;
  const prev = live([bubble("ux1", "hi"), { kind: "assistant", key: "l0", text: "hello" }, failed, agent]);
  const { live: next, kept } = settleLive(prev, [stored(1, "hi"), answer(2, "hello")], null);
  assert.deepEqual(next.items, []);
  assert.deepEqual(kept.map((i) => i.key), ["l1", "s1"]);
  assert.equal(next.todos.length, 1);
  assert.equal(next.todoRevision, 4);
});

test("a message sent while the rows were being read keeps its bubble and the reply that follows it", () => {
  const failed: Item = { kind: "assistant", key: "l9", text: "boom", failed: true };
  const prev = live([
    bubble("ux1", "first"),
    failed,
    bubble("ux2", "second"),
    { kind: "assistant", key: "l1", text: "work", streaming: true },
  ]);
  // The rows were read before "second" was stored.
  const history = [stored(1, "first"), answer(2, "done")];
  const { live: next, kept } = settleLive(prev, history, { key: "ux2", text: "second", afterRow: 0, ahead: 0 });
  assert.deepEqual(next.items.map((i) => i.key), ["ux2", "l1"]);
  // What came before the bubble settles as it always did.
  assert.deepEqual(kept.map((i) => i.key), ["l9"]);
  assert.equal(next.todoRevision, 4);
});

test("a kept bubble is dropped when the rows read already show its message", () => {
  const prev = live([bubble("ux1", "first"), bubble("ux2", "second"), { kind: "assistant", key: "l1", text: "work", streaming: true }]);
  const history = [stored(1, "first"), answer(2, "done"), stored(3, "second")];
  const { live: next } = settleLive(prev, history, { key: "ux2", text: "second", afterRow: 0, ahead: 0 });
  assert.deepEqual(next.items.map((i) => i.key), ["l1"]);
});

test("a later message whose bubble is gone settles as if nothing was sent", () => {
  const prev = live([bubble("ux1", "first")]);
  const { live: next } = settleLive(prev, [stored(1, "first")], { key: "ux9", text: "gone", afterRow: 1, ahead: 0 });
  assert.deepEqual(next.items, []);
});

const NOTICE = "Your request was not processed. Send it again if you still want me to carry it out.";
const closing = (rowId: number, text = NOTICE): Item => ({ kind: "assistant", key: `m${rowId}`, text, failed: true, rowId });

test("a failure card stands in for Hermes's closing row of the same failed turn", () => {
  // message.complete (status error) said the reason and then the notice; the turn's stored row is the notice alone.
  const card: Item = { kind: "assistant", key: "l3", text: `custom rejected your API key.\n\nProvider said: HTTP 401\n\n${NOTICE}`, failed: true };
  const agent = { kind: "subagent", key: "s1" } as Item;
  assert.deepEqual(coveredFailure([stored(5, "Say hi"), closing(6)], [card, agent]), { row: "m6", card: "l3" });
  // The card that failed last is the one compared.
  const older: Item = { kind: "assistant", key: "l1", text: "boom", failed: true };
  assert.deepEqual(coveredFailure([stored(5, "Say hi"), closing(6)], [older, card]), { row: "m6", card: "l3" });
});

test("a failure card leaves stored rows alone when they do not say what it says", () => {
  const card: Item = { kind: "assistant", key: "l3", text: "Connection lost", failed: true };
  // A closing row with other words, an ordinary reply, an empty failed row and an empty history all stay.
  assert.equal(coveredFailure([stored(5, "hi"), closing(6)], [card]), null);
  assert.equal(coveredFailure([stored(5, "hi"), answer(6, "Connection lost")], [card]), null);
  assert.equal(coveredFailure([stored(5, "hi"), closing(6, " ")], [card]), null);
  assert.equal(coveredFailure([], [card]), null);
  // Nothing failed among the kept items.
  assert.equal(coveredFailure([stored(5, "hi"), closing(6)], [{ kind: "subagent", key: "s1" } as Item]), null);
  // The closing row is not the newest row: a later turn already followed it.
  const full: Item = { ...card, text: `Reason\n\n${NOTICE}` };
  assert.equal(coveredFailure([closing(6), stored(7, "again")], [full]), null);
});

test("a waiting message goes only when the chat is idle, connected and not held", () => {
  const idle = { running: false, compressing: false, held: false, open: true, count: 2 };
  assert.equal(mayRelease(idle), true);
  assert.equal(mayRelease({ ...idle, running: true }), false);
  assert.equal(mayRelease({ ...idle, compressing: true }), false);
  assert.equal(mayRelease({ ...idle, held: true }), false);
  assert.equal(mayRelease({ ...idle, open: false }), false);
  assert.equal(mayRelease({ ...idle, count: 0 }), false);
});

test("only a refused message goes back to the list, and an unsure one holds the rest", () => {
  assert.deepEqual(afterRelease("sent"), { requeue: false, hold: false });
  assert.deepEqual(afterRelease("refused"), { requeue: true, hold: true });
  // Sent or not is decided from the stored rows: putting it back could send it twice.
  assert.deepEqual(afterRelease("unsure"), { requeue: false, hold: true });
  assert.deepEqual(afterRelease("moved"), { requeue: false, hold: false });
});

test("a bot's own chat is told from its other chats, and chats remembered before stay its own", () => {
  assert.equal(ownChatOf({ id: "a", bot: "kai" }), true);
  assert.equal(ownChatOf({ id: "a", bot: "kai", topic: true }), false);
  assert.equal(ownChatOf({ id: "a" }), false);
});

test("Stop includes hold_queue only after its session announces queue_held", () => {
  const empty: ServerQueue = { pending: [] };
  const older = readServerQueue(empty, { pending: [] });
  assert.deepEqual(interruptParams("s", 4, older), { session_id: "s", execution_generation: 4 });
  const supported = readServerQueue(empty, { queue_held: false, pending: [] });
  assert.deepEqual(interruptParams("s", 4, supported), { session_id: "s", execution_generation: 4, hold_queue: true });
  assert.strictEqual(readServerQueue(supported, { model: "new" }), supported);
});

test("a message during a reply queues at the gateway only with authority and an announcement of queue holding", () => {
  const running = { running: true, compressing: false, hasRuntime: true, sessionAuthority: true, queue: { pending: [] } };
  const supported: ServerQueue = { held: false, pending: [] };
  assert.equal(routeMessage({ ...running, sessionAuthority: false, queue: supported }), "local");
  assert.equal(routeMessage(running), "local");
  assert.equal(routeMessage({ ...running, queue: supported }), "gateway");
  assert.equal(routeMessage({ ...running, queue: { ...supported, held: true } }), "gateway");
  assert.equal(routeMessage({ ...running, compressing: true, queue: supported }), "local");
  assert.equal(routeMessage({ ...running, hasRuntime: false, queue: supported }), "local");
});

test("an unknown input still routes new messages to the gateway even without a queue holding announcement", () => {
  const idle = { running: false, compressing: false, hasRuntime: true, sessionAuthority: true, queue: { pending: [] } };
  const queue = readServerQueue(idle.queue, {
    pending: [{ status: "unknown", admission_id: "a", execution_generation: 2, text: "interrupted" }],
  });
  assert.equal(routeMessage(idle), "now");
  assert.equal(routeMessage({ ...idle, queue }), "gateway");
  assert.equal(routeMessage({ ...idle, running: true, queue }), "gateway");
  assert.equal(routeMessage({ ...idle, compressing: true, queue }), "local");
});

test("the gateway reports held inputs and the original generation of an unknown execution", () => {
  const queue = readServerQueue({ pending: [] }, {
    queue_held: true,
    pending: [
      { status: "unknown", admission_id: "a", execution_generation: 2, text: "interrupted" },
      { status: "queued", admission_id: "b", input_id: "submit-b", execution_generation: null, text: "next" },
      { status: "started", admission_id: "c", execution_generation: 4 },
      { status: "unknown", admission_id: "invalid" },
      null,
    ],
  });
  assert.equal(queue.held, true);
  assert.deepEqual(queue.pending.map(({ id, status, text }) => ({ id, status, text })), [
    { id: "a", status: "unknown", text: "interrupted" },
    { id: "b", status: "queued", text: "next" },
  ]);
  assert.equal(queue.pending[1].inputId, "submit-b");
  const lost = queue.pending.find((row) => row.status === "unknown");
  assert.ok(lost);
  assert.deepEqual(queueAction("s", lost), {
    method: "prompt.resolve_unknown", params: { session_id: "s", admission_id: "a", execution_generation: 2 },
  });
  assert.deepEqual(queueAction("s"), { method: "prompt.resume_queue", params: { session_id: "s" } });
  assert.deepEqual(readServerQueue(queue, { queue_held: false, pending: [] }), { held: false, pending: [] });
});

test("a redirect is sent again as an ordinary message only when no agent saw it", () => {
  assert.equal(redirectOutcome({ status: "redirected" }), "taken");
  assert.equal(redirectOutcome({ voice_stopped: true }), "taken");
  assert.equal(redirectOutcome({ status: "queued" }), "held");
  assert.equal(redirectOutcome({ status: "rejected", delivered: false }), "resend");
  // A plain rejection can follow delivery: never sent twice.
  assert.equal(redirectOutcome({ status: "rejected" }), "unsure");
  assert.equal(redirectOutcome(null), "unsure");
  // The turn ended before the redirect arrived.
  assert.equal(redirectOutcome(undefined, "stale_generation"), "resend");
  assert.equal(redirectOutcome(undefined, "permission_denied"), "refused");
});

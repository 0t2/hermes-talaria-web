import { test } from "node:test";
import assert from "node:assert/strict";
import { withResumedSteers, overlayLive, afterReplay, resumeSettingsReady, admittedSubmissions, afterRelease, interruptParams, mayRelease, newestRow, queueAction, readServerQueue, redirectOutcome, placeKept, routeMessage, settleLive, storedSince, unstoredSame, withStartedPrompt, type ServerQueue } from "../src/chatFlow";
import { ownChatOf } from "../src/lastChat";
import { addLocalUser, applyEvent, emptyLive, type LiveState } from "../src/live";
import type { Item } from "../src/transcript";

const stored = (rowId: number, text: string): Item => ({ kind: "user", key: `m${rowId}`, text, attachments: [], rowId });
const answer = (rowId: number, text: string): Item => ({ kind: "assistant", key: `a${rowId}`, text, rowId });
const bubble = (key: string, text: string): Item => ({ kind: "user", key, text, attachments: [] });
const live = (items: Item[]): LiveState => ({ ...emptyLive(), items, todos: [{ id: "1", content: "x", status: "pending" }], todoRevision: 4 });

const started = { status: "started", admission_id: "other", execution_generation: 2, text: "OK" };
const info = { running: true, execution_generation: 2, pending: [started] };

test("a prompt from another client precedes even a delta that arrived first and appears once", () => {
  const history = [stored(1, "OK"), answer(2, "done")];
  const state = live([answer(3, "working")]);
  const next = withStartedPrompt(state, info, history);
  assert.deepEqual(next.items, [bubble("admitted:other", "OK"), ...state.items]);
  assert.equal(withStartedPrompt(next, info, history), next);
  assert.deepEqual(settleLive(next, history, []).live.items, next.items);
  assert.deepEqual(settleLive(next, [...history, stored(3, "OK")], []).live.items, state.items);
  const ended = applyEvent(next, { type: "message.complete", session_id: "s" });
  assert.deepEqual(settleLive(ended, [...history, stored(3, "OK"), answer(4, "done")], []).live.items, []);
});

test("a resumed prompt can be admitted before it reaches the transcript", () => {
  const pending = ["queued", "started", "unknown", "invalid"].map(status =>
    ({ status, admission_id: "a", input_id: status }));
  assert.deepEqual(admittedSubmissions({ pending }), ["queued", "started", "unknown"]);
  assert.deepEqual(admittedSubmissions({ pending: [null, { status: "started", input_id: "missing admission" }] }), []);
  assert.deepEqual(admittedSubmissions({}), []);
});

test("the input from a running resume never duplicates a stored or local prompt", () => {
  const state = emptyLive();
  assert.equal(withStartedPrompt(state, info, [stored(1, "OK")]), state);
  const tool = { kind: "tool", key: "t1", callId: "1", name: "search" } as const;
  assert.equal(withStartedPrompt(state, info, [stored(1, "OK"), answer(2, "work"), tool]), state);
  const local = live([bubble("u1", "local preview")]);
  assert.equal(withStartedPrompt(local, info, []), local);
  const previous = { ...local, ended: ["u1"] };
  assert.equal(withStartedPrompt(previous, info, []).items.length, 2);
});

test("steers do not hide the original prompt on resume, settle or replay", () => {
  const tool = { kind: "tool", key: "t1", callId: "1", name: "search" } as const;
  const steer: Item = { kind: "user", key: "m4", rowId: 4, tag: "steered", attachments: [], text: "more detail" };
  const state = emptyLive();
  const admitted = withStartedPrompt(state, info, []);
  const history: Item[] = [stored(1, "OK"), answer(2, "work"), tool, steer, { ...steer, key: "m5", rowId: 5 }];
  for (const rows of [history, [...history, { ...tool, key: "t2" }]]) {
    assert.equal(withStartedPrompt(state, info, rows), state);
    assert.deepEqual(settleLive(admitted, rows, []).live.items, []);
    assert.deepEqual(afterReplay(admitted, rows, []).items, []);
  }
  // An actual next turn can repeat the same words. A steer alone cannot stand in for a prompt.
  assert.deepEqual(withStartedPrompt(state, info, [...history, answer(6, "done")]).items, admitted.items);
  assert.deepEqual(withStartedPrompt(state, info, [stored(1, "different"), { ...steer, text: "OK" }]).items, admitted.items);
});

test("only the running turn's visible user input belongs in the transcript", () => {
  const prev = emptyLive();
  for (const patch of [{ status: "queued" }, { status: "unknown" }, { steering: true }, { automation: true },
    { display_kind: "hidden" }, { display_kind: "auto_continue" }, { execution_generation: 1 }, { text: 1 }, { text: "  " }]) {
    assert.equal(withStartedPrompt(prev, { ...info, pending: [null, { ...started, ...patch }] }, []), prev);
  }
  assert.equal(withStartedPrompt(prev, { ...info, running: false }, []), prev);
  const input = { ...started, text: "OK\n@file: notes.txt" };
  const next = withStartedPrompt(prev, { ...info, pending: [input] }, []);
  assert.deepEqual(next.items[0], { ...bubble("admitted:other", "OK"), attachments: [{ kind: "file", ref: "notes.txt" }] });
});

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

test("settling takes away what the replies that ended left, and keeps what no row holds", () => {
  const failed: Item = { kind: "assistant", key: "l1", text: "boom", failed: true };
  const agent = { kind: "subagent", key: "s1" } as Item;
  const prev = { ...live([bubble("ux1", "hi"), { kind: "assistant", key: "l0", text: "hello" }, failed, agent]), ended: ["ux1", "l0", "l1", "s1"] };
  const { live: next, kept } = settleLive(prev, [stored(1, "hi"), answer(2, "hello")], []);
  assert.deepEqual(next.items, []);
  assert.deepEqual(next.ended, []);
  assert.deepEqual(kept.map((i) => i.key), ["l1", "s1"]);
  assert.equal(next.todos.length, 1);
  assert.equal(next.todoRevision, 4);
});

test("a message sent after the reply ended keeps its bubble and the reply that follows it", () => {
  const failed: Item = { kind: "assistant", key: "l9", text: "boom", failed: true };
  const prev = {
    ...live([bubble("ux1", "first"), failed, bubble("ux2", "second"), { kind: "assistant", key: "l1", text: "work", streaming: true }]),
    ended: ["ux1", "l9"],
  };
  // The rows were read before "second" was stored.
  const history = [stored(1, "first"), answer(2, "done")];
  const { live: next, kept } = settleLive(prev, history, [{ key: "ux2", text: "second", afterRow: 2, ahead: 0 }]);
  assert.deepEqual(next.items.map((i) => i.key), ["ux2", "l1"]);
  assert.deepEqual(kept.map((i) => i.key), ["l9"]);
  assert.equal(next.todoRevision, 4);
});

test("a bubble that stays is dropped when the rows read already show its message", () => {
  const prev = { ...live([bubble("ux1", "first"), bubble("ux2", "second"), { kind: "assistant", key: "l1", text: "work", streaming: true }]), ended: ["ux1"] };
  const history = [stored(1, "first"), answer(2, "done"), stored(3, "second")];
  const { live: next } = settleLive(prev, history, [{ key: "ux2", text: "second", afterRow: 2, ahead: 0 }]);
  assert.deepEqual(next.items.map((i) => i.key), ["l1"]);
});

// A reply ended, its settle's read failed, and the next message was sent and its reply began before
// the read was tried again. The late settle must take only the first reply away.
test("a settle that runs late, or again, keeps the reply that followed", () => {
  let state = applyEvent(addLocalUser(emptyLive(), { kind: "user", key: "ux1", text: "first", attachments: [] }), { type: "message.start", session_id: "s" });
  state = applyEvent(state, { type: "message.delta", session_id: "s", payload: { text: "done" } });
  state = applyEvent(state, { type: "message.complete", session_id: "s", payload: { text: "done" } });
  state = addLocalUser(state, { kind: "user", key: "ux2", text: "second", attachments: [] });
  state = applyEvent(state, { type: "message.start", session_id: "s" });
  state = applyEvent(state, { type: "message.delta", session_id: "s", payload: { text: "So far" } });
  const history = [stored(1, "first"), answer(2, "done")];
  const { live: next } = settleLive(state, history, [{ key: "ux2", text: "second", afterRow: 2, ahead: 0 }]);
  assert.deepEqual(next.items.map((i) => (i as any).text), ["second", "So far"]);
  // Again, with the second prompt stored: its bubble gives way to its row, the reply's text stays.
  const again = settleLive(next, [...history, stored(3, "second")], [{ key: "ux2", text: "second", afterRow: 2, ahead: 0 }]).live;
  assert.deepEqual(again.items.map((i) => (i as any).text), ["So far"]);
});

test("a bubble waiting for its own reply is not ended with the reply before it", () => {
  let state = addLocalUser(emptyLive(), { kind: "user", key: "uq", text: "later", attachments: [], tag: "queued" });
  state = applyEvent(state, { type: "message.complete", session_id: "s", payload: { text: "ok" } });
  assert.equal(state.ended.includes("uq"), false);
  assert.equal(state.ended.length, 1);
  // An error ends a reply too.
  assert.equal(applyEvent(emptyLive(), { type: "error", session_id: "s", payload: { message: "x" } }).ended.length, 1);
});

const NOTICE = "Your request was not processed. Send it again if you still want me to carry it out.";
const closing = (rowId: number, text = NOTICE): Item => ({ kind: "assistant", key: `m${rowId}`, text, failed: true, rowId });

test("a failure card stands in for Hermes's closing row of the same failed turn", () => {
  // message.complete (status error) said the reason and then the notice; the turn's stored row is the notice alone.
  const card: Item = { kind: "assistant", key: "l3", text: `custom rejected your API key.\n\nProvider said: HTTP 401\n\n${NOTICE}`, failed: true };
  const agent = { kind: "subagent", key: "s1" } as Item;
  assert.deepEqual(placeKept([stored(5, "Say hi"), closing(6)], [card, agent]), [
    { key: "l3", after: "m6", covers: "m6" },
    { key: "s1", after: "m6" },
  ]);
  // The card that failed last is matched first.
  const older: Item = { kind: "assistant", key: "l1", text: "boom", failed: true };
  assert.deepEqual(placeKept([stored(5, "Say hi"), closing(6)], [older, card]), [
    { key: "l1", after: "m6" },
    { key: "l3", after: "m6", covers: "m6" },
  ]);
});

// The reply failed while the page was away, and the next one ran (or ran and ended) before the page
// came back: the card goes to its own turn's closing row, not below the later reply.
test("a failure card goes to its own turn when later turns follow it", () => {
  const card: Item = { kind: "assistant", key: "l3", text: `Reason\n\n${NOTICE}`, failed: true };
  const history = [stored(5, "first"), closing(6), stored(7, "again"), answer(8, "fine")];
  assert.deepEqual(placeKept(history, [card]), [{ key: "l3", after: "m6", covers: "m6" }]);
  // Two failed turns: each card takes the newest row it covers that no other card took.
  const second: Item = { ...card, key: "l4" };
  const two = [stored(5, "first"), closing(6), stored(7, "again"), closing(8)];
  assert.deepEqual(placeKept(two, [card, second]), [
    { key: "l3", after: "m6", covers: "m6" },
    { key: "l4", after: "m8", covers: "m8" },
  ]);
  // A row a card already covers is not taken again.
  assert.deepEqual(placeKept(two, [second], new Set(["m8"])), [{ key: "l4", after: "m6", covers: "m6" }]);
});

test("a failure card leaves stored rows alone when they do not say what it says", () => {
  const card: Item = { kind: "assistant", key: "l3", text: "Connection lost", failed: true };
  // A closing row with other words, an ordinary reply, an empty failed row and an empty history: after the newest row.
  assert.deepEqual(placeKept([stored(5, "hi"), closing(6)], [card]), [{ key: "l3", after: "m6" }]);
  assert.deepEqual(placeKept([stored(5, "hi"), answer(6, "Connection lost")], [card]), [{ key: "l3", after: "a6" }]);
  assert.deepEqual(placeKept([stored(5, "hi"), closing(6, " ")], [card]), [{ key: "l3", after: "m6" }]);
  assert.deepEqual(placeKept([], [card]), [{ key: "l3", after: null }]);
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

test("Stop never holds the queue, and a session's queue_held is still read", () => {
  assert.deepEqual(interruptParams("s", 4), { session_id: "s", execution_generation: 4 });
  const empty: ServerQueue = { pending: [] };
  const supported = readServerQueue(empty, { queue_held: false, pending: [] });
  assert.equal(supported.held, false);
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

test("only a visible gateway prompt with the replace control can be edited", () => {
  const input = { admission_id: "a", status: "queued", controls: ["replace"], text: "original" };
  const { pending } = readServerQueue({ pending: [] }, { pending: [
    input, { ...input, admission_id: "b", controls: [] }, { ...input, admission_id: "c", controls: "replace" },
    { ...input, display_kind: "hidden" }, { ...input, automation: true }, { ...input, status: "started" },
  ] });
  assert.deepEqual(pending.map(row => [row.id, row.status === "queued" && row.editable]),
    [["a", true], ["b", false], ["c", false]]);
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

test("partial queue updates keep unresolved inputs until Hermes clears them", () => {
  const idle = { running: false, compressing: false, hasRuntime: true, sessionAuthority: true };
  const held = readServerQueue({ pending: [] }, {
    queue_held: true,
    pending: [
      { status: "unknown", admission_id: "old", execution_generation: 2 },
      { status: "queued", admission_id: "next", input_id: "submit-next" },
    ],
  });

  // Another client released the hold. The unresolved turn still owns its original generation.
  const released = readServerQueue(held, { queue_held: false, execution_generation: 9 });
  assert.equal(released.held, false);
  assert.deepEqual(released.pending.map((input) => input.id), ["old", "next"]);
  const unresolved = released.pending[0];
  assert.ok(unresolved.status === "unknown");
  assert.deepEqual(queueAction("s", unresolved), {
    method: "prompt.resolve_unknown", params: { session_id: "s", admission_id: "old", execution_generation: 2 },
  });
  assert.equal(routeMessage({ ...idle, queue: released }), "gateway");

  // A pending-only update empties the queue without withdrawing support for gateway queuing.
  const empty = readServerQueue(released, { pending: [] });
  assert.deepEqual(empty, { held: false, pending: [] });
  assert.equal(routeMessage({ ...idle, queue: empty }), "now");
  assert.equal(routeMessage({ ...idle, queue: empty, running: true }), "gateway");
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

test("lazy authority resumes take settings without waiting for the first prompt", () => {
  assert.equal(resumeSettingsReady({ authority_epoch: 5, info: { lazy: true } }), true);
  assert.equal(resumeSettingsReady({ authority_epoch: 0, info: { lazy: true } }), true);
  assert.equal(resumeSettingsReady({ info: { lazy: true } }), false);
  assert.equal(resumeSettingsReady({ info: {} }), true);
  assert.equal(resumeSettingsReady({}), false);
});

test("a running resume restores only accepted steers and counts matching stored rows once", () => {
  const row = { ...started, steering: true };
  const snapshot = { ...info, pending: [started, row, row, { ...row, admission_id: "two" },
    { ...row, admission_id: "wrong", execution_generation: 1 }, { ...row, admission_id: "queued", status: "queued" },
    { ...row, admission_id: "auto", automation: true }, { ...row, admission_id: "hidden", display_kind: "hidden" }, null] };
  const state = withResumedSteers(emptyLive(), snapshot);
  assert.deepEqual(state.items.map(item => item.key), ["steer:other", "steer:two"]);
  assert.equal(withResumedSteers(state, snapshot), state);
  assert.equal(withResumedSteers(emptyLive(), { ...snapshot, running: false }).items.length, 0);
  const first = { ...stored(2, "OK"), tag: "steered" } as Item;
  const history = [stored(1, "OK"), first, answer(3, "Done"), stored(4, "OK")];
  const previous = history.slice(0, 3);
  const next = withStartedPrompt(state, info, previous);
  assert.equal(overlayLive(previous, next.items, true).tail.length, 3);
  assert.equal(overlayLive(history, state.items, true).tail.length, 2);
  history.push({ ...first, key: "m5" });
  assert.equal(overlayLive(history, state.items, true).tail.length, 1);
  history.push({ ...first, key: "m6" });
  assert.equal(overlayLive(history, state.items, true).tail.length, 0);
});

test("direct steers are scoped to the same runtime, generation and replay epoch", () => {
  const snapshot = { ...info, session_id: "a", replay_epoch: "server" };
  const local = { runtime: "a", generation: 2, epoch: "server", texts: ["extra", "extra"] };
  assert.equal(withResumedSteers(emptyLive(), snapshot, local).items.length, 2);
  for (const change of [{ session_id: "b" }, { execution_generation: 3 }, { replay_epoch: "other" }, { running: false }]) {
    assert.equal(withResumedSteers(emptyLive(), { ...snapshot, ...change }, local).items.length, 0);
  }
  const pending = [{ ...started, steering: true, text: "extra" }];
  assert.equal(withResumedSteers(emptyLive(), { ...snapshot, pending }, local).items.length, 2);
});

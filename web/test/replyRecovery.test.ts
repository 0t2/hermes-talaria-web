import { test } from "node:test";
import assert from "node:assert/strict";
import { applyEvent, emptyLive, type LiveState } from "../src/live";
import { ReplyPrefixes, recentReply, restoreReply } from "../src/replyRecovery";
import type { GatewayEvent } from "../src/gateway";
import type { AssistantItem } from "../src/transcript";

const delta = (seq: number, offset: number, text: string, turn = "T", segment = 0): GatewayEvent => ({
  type: "message.delta", session_id: "S", seq, replay_epoch: "E", payload: { turn_id: turn, segment, offset, text },
});
const at = { epoch: "E", seq: 500 };
const before = applyEvent(emptyLive(), delta(498, 0, "Hello 🌱"));
function saved() {
  const cache = new ReplyPrefixes();
  cache.save("agent", "chat", "S", { ...at, seq: 498 }, before);
  return cache.take("agent", "chat", "S", at)!;
}
function reply(state: LiveState) {
  assert.equal(state.items.length, 1);
  return state.items[0] as AssistantItem;
}

test("returning to a chat rejoins the same segment across a UTF-16 overlap, without repeating queued frames", async () => {
  const text = await recentReply(async (method, params) => {
    assert.equal(method, "session.events.since");
    assert.deepEqual(params, { session_id: "S", last_seen: 498, replay_epoch: "E" });
    return { events: [delta(499, 6, "🌱 world"), delta(501, 14, "too new")] };
  }, "S", at, saved());
  let live = restoreReply(emptyLive(), text);
  assert.equal(reply(live).text, "Hello 🌱 world");
  live = applyEvent(live, delta(499, 6, "🌱 world"));
  live = applyEvent(live, delta(501, 14, "!"));
  assert.equal(reply(live).text, "Hello 🌱 world!");
  assert.ok(!reply(live).incomplete);
});

test("a first visit recovers only the active segment and never restores an old tool or prompt", async () => {
  const events = [delta(490, 0, "old"), { type: "tool.start", seq: 491 }, { type: "clarify.request", seq: 492 },
    delta(493, 0, "New", "T", 1), { ...delta(494, 0, "other"), session_id: "foreign" },
    { ...delta(495, 0, "old"), replay_epoch: "old" }];
  const live = restoreReply(emptyLive(), await recentReply(async () => ({ events }), "S", at));
  assert.equal(reply(live).text, "New");
  assert.ok(!reply(live).incomplete);
});

test("evicted start retries a bounded window, marks a gap once and completes in the same bubble", async () => {
  const calls: unknown[] = [];
  const text = await recentReply(async (_, params) => {
    calls.push(params.last_seen);
    return calls.length === 1 ? { snapshot_required: true } : { events: [delta(500, 6, "world")] };
  }, "S", at);
  assert.deepEqual(calls, [0, 372]);
  let live = restoreReply(emptyLive(), text);
  const key = reply(live).key;
  live = applyEvent(live, delta(501, 6, "world"));
  live = applyEvent(live, delta(502, 10, "d!"));
  assert.equal(reply(live).text, "world!");
  assert.ok(reply(live).incomplete);
  live = applyEvent(live, { type: "message.complete", session_id: "S", payload: { text: "Hello world!" } });
  assert.equal(reply(live).key, key);
  assert.equal(reply(live).text, "Hello world!");
  assert.ok(!reply(live).incomplete);
});

test("an unavailable journal leaves a prefix only for a matching live turn and segment", async () => {
  const text = await recentReply(async () => { throw new Error("offline"); }, "S", at, saved());
  const live = restoreReply(emptyLive(), text);
  assert.equal(reply(applyEvent(live, delta(501, 8, "!"))).text, "Hello 🌱!");
  for (const frame of [delta(501, 8, "other", "U"), delta(501, 8, "other", "T", 1)]) {
    const partial = applyEvent(live, frame);
    assert.equal(reply(partial).text, "other");
    assert.ok(reply(partial).incomplete);
    const full = applyEvent(partial, { type: "message.interim", session_id: "S",
      payload: { ...frame.payload, text: "A whole other", already_streamed: true } });
    assert.equal(reply(full).text, "A whole other");
    assert.ok(!reply(full).incomplete);
  }
});

test("prefixes are bounded, isolated by agent, chat, runtime and epoch, and never store partial text", () => {
  const cache = new ReplyPrefixes();
  cache.save("a", "chat", "S", at, before);
  assert.equal(cache.take("b", "chat", "S", at), undefined);
  assert.equal(cache.take("a", "other", "S", at), undefined);
  assert.equal(cache.take("a", "chat", "other", at), undefined);
  assert.equal(cache.take("a", "chat", "S", { ...at, epoch: "other" }), undefined);
  assert.equal(cache.take("a", "chat", "S", at)?.text, "Hello 🌱");
  cache.save("a", "chat", "S", at, applyEvent(emptyLive(), delta(1, 3, "partial")));
  assert.equal(cache.take("a", "chat", "S", at), undefined);
  for (let i = 0; i < 9; i++) cache.save("a", String(i), "S", at, before);
  assert.equal(cache.take("a", "0", "S", at), undefined);
});

test("a new default topic can be reopened through Recent without an explicit profile", () => {
  const cache = new ReplyPrefixes();
  cache.save("default", "chat", "S", at, before);
  assert.equal(cache.take(undefined, "chat", "S", at)?.text, "Hello 🌱");
});

test("only events after the last tool, and never events from a retired epoch, can restore text", async () => {
  const ended = { events: [delta(499, 8, "done"), { type: "tool.start", seq: 500 }] };
  for (const response of [ended, { epoch: "old", events: [delta(499, 8, "old")] }]) {
    const text = await recentReply(async () => response, "S", at, saved());
    assert.equal(restoreReply(emptyLive(), text).items.length, 0);
    assert.equal(text.prefix, undefined);
  }
});

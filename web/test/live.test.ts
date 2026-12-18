import { test } from "node:test";
import assert from "node:assert/strict";
import { replyPhase, applyEvent, applyEvents, BATCHED_EVENTS, emptyLive } from "../src/live";

import { t } from "../src/strings";

const delta = (text: string, offset?: number, segment = 0) => ({
  type: "message.delta",
  payload: { text, turn_id: "t1", segment, ...(offset === undefined ? {} : { offset }) },
});

test("deltas append to one streaming bubble", () => {
  let s = emptyLive();
  s = applyEvent(s, delta("Hel") as any);
  s = applyEvent(s, delta("lo") as any);
  assert.equal(s.items.length, 1);
  assert.equal((s.items[0] as any).text, "Hello");
});

test("a replayed delta after reconnect is not shown twice", () => {
  let s = emptyLive();
  s = applyEvent(s, delta("Hello", 0) as any);
  s = applyEvent(s, delta("Hello wor", 0) as any);
  s = applyEvent(s, delta("ld", 9) as any);
  assert.equal((s.items[0] as any).text, "Hello world");
});

test("a sealed segment ignores late deltas", () => {
  let s = emptyLive();
  s = applyEvent(s, delta("Hi") as any);
  s = applyEvent(s, { type: "message.interim", payload: { text: "Hi", turn_id: "t1", segment: 0, already_streamed: true } } as any);
  s = applyEvent(s, delta(" again") as any);
  assert.equal(s.items.length, 1);
  assert.equal((s.items[0] as any).text, "Hi");
});

test("batched events applied together equal the same events one by one", () => {
  const events = [
    { type: "message.start", payload: {} },
    { type: "reasoning.delta", payload: { text: "Let me " } },
    { type: "reasoning.delta", payload: { text: "think" } },
    { type: "thinking.delta", payload: { text: "pondering" } },
    delta("Hel", 0),
    delta("lo", 3),
    delta("lo", 3),
    { type: "tool.start", payload: { tool_id: "a", name: "read" } },
    delta(" again", 0, 1),
  ] as any[];
  const oneByOne = events.reduce((s, e) => applyEvent(s, e), emptyLive());
  const batched = applyEvents(emptyLive(), events);
  assert.deepEqual(stripKeys(batched), stripKeys(oneByOne));
  assert.equal((batched.items[0] as any).reasoning, "Let me think");
  assert.equal((batched.items[0] as any).text, "Hello");
});

test("only pure-append events are batched", () => {
  for (const type of ["message.delta", "reasoning.delta", "thinking.delta"]) assert.ok(BATCHED_EVENTS.has(type));
  for (const type of ["message.start", "message.complete", "message.interim", "error", "tool.start", "tool.complete", "reasoning.available"]) {
    assert.ok(!BATCHED_EVENTS.has(type));
  }
});

test("an unchanged item keeps its identity when a delta lands", () => {
  let s = applyEvent(emptyLive(), { type: "tool.start", payload: { tool_id: "a", name: "read" } } as any);
  s = applyEvent(s, delta("Hi") as any);
  const tool = s.items[0];
  s = applyEvents(s, [delta(" there", 2)] as any);
  assert.equal(s.items[0], tool);
});

// Keys come from a module counter, so two runs of the same events differ only there.
function stripKeys(state: any) {
  return { ...state, items: state.items.map(({ key: _key, ...rest }: any) => rest) };
}

test("a failed turn keeps how Hermes classified it", () => {
  let s = emptyLive();
  s = applyEvent(s, {
    type: "message.complete",
    payload: { status: "error", text: "", error: "429", error_surface: { layer: "provider", code: "rate_limit", retryable: true, resets_at: 1_900_000_000 } },
  } as any);
  assert.deepEqual((s.items[0] as any).surface, { layer: "provider", code: "rate_limit", resetsAt: 1_900_000_000 });
  assert.equal((s.items[0] as any).failed, true);
});

test("a session error keeps its code, and a failure without a classification has none", () => {
  let s = applyEvent(emptyLive(), { type: "error", payload: { message: "No provider", code: "provider_not_configured" } } as any);
  assert.deepEqual((s.items[0] as any).surface, { code: "provider_not_configured" });
  s = applyEvent(emptyLive(), { type: "message.complete", payload: { status: "error", text: "", error: "boom" } } as any);
  assert.equal("surface" in (s.items[0] as any), false);
});

test("a tool stopped with the reply is not drawn as having succeeded", () => {
  let s = emptyLive();
  s = applyEvent(s, { type: "tool.start", session_id: "s", payload: { tool_id: "c1", name: "terminal", args: { command: "sudo id" } } } as any);
  s = applyEvent(s, {
    type: "tool.complete",
    session_id: "s",
    payload: { tool_id: "c1", name: "terminal", is_error: true, result: '{"output": "[Command interrupted]", "exit_code": 130, "error": null}' },
  } as any);
  assert.deepEqual([(s.items[0] as any).running, (s.items[0] as any).failed], [false, true]);
  // A server that sends no is_error is judged by the result.
  s = applyEvent(s, { type: "tool.complete", session_id: "s", payload: { tool_id: "c1", name: "terminal", result: '{"output": "", "exit_code": 130}' } } as any);
  assert.equal((s.items[0] as any).failed, true);
  s = applyEvent(s, { type: "tool.complete", session_id: "s", payload: { tool_id: "c1", name: "terminal", result: '{"output": "uid=0", "exit_code": 0}' } } as any);
  assert.equal((s.items[0] as any).failed, false);
});

test("the sidebar follows concurrent tools, input requests and streamed text", () => {
  let s = emptyLive();
  const tool = (type: string, tool_id: string) => {
    s = applyEvent(s, { type, payload: { tool_id, name: "terminal" } } as any);
  };
  assert.equal(replyPhase(s.items, false), t.phaseThinking);
  tool("tool.start", "a");
  tool("tool.start", "b");
  tool("tool.complete", "b");
  assert.equal(replyPhase(s.items, true), t.phaseWaiting);
  assert.equal(replyPhase(s.items, false), t.phaseTool);
  tool("tool.complete", "a");
  assert.equal(replyPhase(s.items, false), t.phaseThinking);
  s = applyEvent(s, delta("ok") as any);
  assert.equal(replyPhase(s.items, false), t.phaseWriting);
});

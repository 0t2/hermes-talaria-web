import { test } from "node:test";
import assert from "node:assert/strict";
import { ChatSession } from "../src/chatSession";
import { resumeRequests } from "../src/useChatPrompts";
import { ConnectionLost } from "../src/gateway";

const event = (session_id: string, seq: number) => ({ session_id, seq, type: "message.delta", replay_epoch: "A" });
const snapshot = { session_id: "run", execution_generation: 5, replay_epoch: "A", last_sequence: 7 };
const unexpected = () => assert.fail("unexpected session update");

test("resume applies its snapshot before held frames and only then advances the replay cursor", async () => {
  const session = new ChatSession();
  const order: string[] = [];
  await session.resume(async (method, params) => {
    assert.equal(method, "session.resume");
    assert.deepEqual(params, { session_id: "stored", omit_messages: true });
    assert.ok(session.frames.hold(event("other", 19)));
    assert.ok(session.frames.hold(event("run", 6)));
    return snapshot;
  }, "stored", () => true, () => {
    assert.equal(session.runtimeId, "run");
    order.push("snapshot");
  }, (frame) => {
    if (session.cursor.admit(frame)) order.push(frame.session_id + frame.seq);
  });
  assert.deepEqual(order, ["snapshot", "run6"]);
  assert.equal(session.cursor.admit(event("run", 7)), false);
  assert.equal(session.frames.hold(event("run", 8)), false);
  await session.replay(async (method, params) => {
    assert.equal(method, "session.events.since");
    assert.deepEqual(params, { session_id: "run", last_seen: 7, replay_epoch: "A" });
    return { events: [] };
  });
});

test("a session already viewed on this socket can still receive frames following resume", async () => {
  const session = new ChatSession();
  session.created(snapshot);
  session.generation = 8;
  await session.resume(async () => ({ ...snapshot, last_sequence: 12 }), "stored", () => true, () => {}, unexpected);
  assert.equal(session.generation, 8);
  assert.equal(session.cursor.admit(event("run", 8)), true);
  session.sawResume(snapshot);
  assert.equal(session.cursor.position("run")?.seq, 8);
  session.viewing.clear();
  session.sawResume(snapshot);
  assert.equal(session.cursor.position("run"), null, "a mutation on a new socket can leave a gap");
});

test("a failed resume delivers only frames for the previous viewer", async () => {
  const session = new ChatSession();
  session.created(snapshot);
  const shown: string[] = [];
  await assert.rejects(session.resume(async () => {
    session.frames.hold(event("run", 8));
    session.frames.hold(event("other", 9));
    throw new ConnectionLost("closed");
  }, "stored", () => true, unexpected, (frame) => shown.push(frame.session_id)), ConnectionLost);
  assert.deepEqual(shown, ["run"]);
  assert.equal(session.frames.hold(event("run", 9)), false);
});

test("switching chats during resume discards its snapshot, held frames and turn generation", async () => {
  const session = new ChatSession();
  let current = true;
  const result = await session.resume(async () => {
    session.frames.hold(event("run", 8));
    current = false;
    session.reset();
    session.created({ ...snapshot, session_id: "new", execution_generation: 2 });
    return snapshot;
  }, "stored", () => current, unexpected, unexpected);
  assert.equal(result, false);
  assert.equal(session.runtimeId, "new");
  assert.equal(session.generation, 2);
  assert.equal(session.cursor.position("run"), null);
  assert.equal(session.viewing.has("run"), false);
});

test("resume combines direct requests with answerable turn prompts and retains their generation", () => {
  const cards = resumeRequests({
    open_requests: [{ id: "secret", method: "secret" }, { id: "skip", method: "terminal.read" }],
    prompts: [
      null,
      { kind: "approval", prompt_id: "no-generation" },
      { kind: "clarify", prompt_id: "ask", execution_generation: 9, question: "Which?", choices: ["a", 3] },
    ],
  });
  assert.deepEqual(cards.map((c) => c.id), ["secret", "ask"]);
  assert.equal(cards[1].params.generation, 9);
  assert.deepEqual(cards[1].params.questions, [{ qid: "ask", question: "Which?", choices: ["a"], multi_select: false }]);
});

test("a chat switch during prefix recovery drops the old snapshot and frees held events", async () => {
  const session = new ChatSession();
  let current = true;
  const restored = await session.resume(async () => snapshot, "stored", () => current, unexpected, unexpected,
    async reply => {
      assert.equal(reply, snapshot);
      assert.ok(session.frames.hold(event("run", 8)));
      await Promise.resolve();
      current = false;
    });
  assert.equal(restored, false);
  assert.equal(session.runtimeId, null);
  assert.equal(session.frames.hold(event("run", 9)), false);
});

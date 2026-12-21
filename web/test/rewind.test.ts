import { test } from "node:test";
import assert from "node:assert/strict";
import { RpcError } from "../src/gateway";
import { interruptedRow, editAllowed, editable, readRewindSnapshot, rewindableText, rewindMatches, rewindRefusal, turnsFrom, withRestoredTurn } from "../src/rewind";
import type { Attachment, Item } from "../src/transcript";

const resume = (messages: unknown[]) => ({ session_id: "rt1", revision: 7, execution_generation: 3, messages });

test("only the words of a message of text alone come back", () => {
  assert.equal(rewindableText("fix the bug"), "fix the bug");
  assert.equal(rewindableText([{ type: "text", text: "a " }, { type: "input_text", text: "b" }]), "a b");
  // A picture, an attached file or an inline data URL would be lost: such a turn is not replayed.
  assert.equal(rewindableText([{ type: "text", text: "look" }, { type: "image_url", image_url: { url: "data:image/png;base64,AA" } }]), null);
  assert.equal(rewindableText("see this\n@file: `notes.md`"), null);
  assert.equal(rewindableText("data:image/png;base64,AA"), null);
  assert.equal(rewindableText("   "), null);
  assert.equal(rewindableText({ text: "x" }), null);
});

test("the snapshot lists the turns a person typed, with the fences read with them", () => {
  const snapshot = readRewindSnapshot(
    resume([
      { role: "user", row_id: 10, content: "first" },
      { role: "assistant", row_id: 11, content: "ok" },
      { role: "user", row_id: 12, text: "steered", display_kind: "steer" },
      { role: "user", row_id: 13, content: "Model switched", display_kind: "model_switch" },
      { role: "user", row_id: 14, content: "summary", _compressed_summary: true },
      { role: "user", row_id: 15, content: "done", display_metadata: JSON.stringify({ completion_note: [] }) },
      { role: "user", row_id: 16, content: "gone", archived: true },
      { role: "user", content: "no row" },
      { role: "user", row_id: 17, content: [{ type: "image_url", image_url: { url: "x" } }] },
    ]),
  );
  assert.ok(snapshot);
  assert.equal(snapshot.sessionId, "rt1");
  assert.equal(snapshot.revision, 7);
  assert.equal(snapshot.generation, 3);
  assert.deepEqual(snapshot.turns.map((turn) => turn.id), [10, 12, 17]);
  assert.deepEqual(snapshot.turns[2].texts, []);
  assert.equal(readRewindSnapshot({ session_id: "x", messages: [] }), null);
});

test("a rewind goes ahead only for the message as it is shown", () => {
  const snapshot = readRewindSnapshot(resume([{ role: "user", row_id: 10, content: "hello there", text: "hello there" }]))!;
  assert.equal(rewindMatches(snapshot, 10, " hello there "), true);
  assert.equal(rewindMatches(snapshot, 10, "hello"), false);
  assert.equal(rewindMatches(snapshot, 11, "hello there"), false);
});

const user = (rowId: number | undefined, text: string, attachments: Attachment[] = []): Item => ({
  kind: "user",
  key: `m${rowId}`,
  text,
  attachments,
  rowId,
});

test("a stored message of text alone can be edited, and only while the chat is still", () => {
  assert.equal(editable(user(4, "hi")), true);
  assert.equal(editable(user(undefined, "not stored yet")), false);
  assert.equal(editable(user(4, "with a picture", [{ kind: "image", ref: "/tmp/a.png" }])), false);
  assert.equal(editable({ kind: "assistant", key: "a", text: "reply", rowId: 5 }), false);
  const still = { open: true, running: false, compressing: false, requests: 0, waiting: 0, queued: 0 };
  assert.equal(editAllowed(still), true);
  for (const change of [{ open: false }, { running: true }, { compressing: true }, { requests: 1 }, { waiting: 1 }, { queued: 1 }]) {
    assert.equal(editAllowed({ ...still, ...change }), false);
  }
});

test("the confirmation counts every message the rewind takes back", () => {
  const items: Item[] = [user(1, "a"), { kind: "assistant", key: "r", text: "b", rowId: 2 }, user(3, "c"), user(5, "d"), user(undefined, "local")];
  assert.equal(turnsFrom(items, 5), 1);
  assert.equal(turnsFrom(items, 3), 2);
  assert.equal(turnsFrom(items, 1), 3);
});

test("the words come back above what was being written", () => {
  assert.equal(withRestoredTurn("old", ""), "old");
  assert.equal(withRestoredTurn("old", "new draft"), "old\n\nnew draft");
  assert.equal(withRestoredTurn("", "draft"), "draft");
});

test("a refused rewind says why", () => {
  assert.equal(rewindRefusal(new RpcError(4000, "refused", { reason: "invalid_params", detail: "compacted: target user message was summarized" })), "editCompacted");
  assert.equal(rewindRefusal(new RpcError(4000, "refused", { reason: "invalid_params", detail: "target user message is no longer in session history" })), "historyChanged");
  assert.equal(rewindRefusal(new RpcError(4009, "session_busy")), "busyChat");
  assert.equal(rewindRefusal(new RpcError(4000, "x", { reason: "revision_conflict" })), "historyChanged");
  assert.equal(rewindRefusal(new RpcError(4000, "Something else")), null);
  assert.equal(rewindRefusal(new Error("offline")), null);
});

test("interrupt editing matches the final submission, including a multipart row, within one generation", () => {
  const row = { role: "user", content: [{ type: "image_url" }], row_id: 9, display_metadata: { submission_id: "sent" } };
  const snapshot = readRewindSnapshot(resume([row, { role: "assistant", content: "Interrupted" }]))!;
  assert.equal(interruptedRow(snapshot, "sent", 3), 9);
  assert.equal(interruptedRow(snapshot, "sent", 4), undefined);
  assert.equal(interruptedRow(snapshot, "other", 3), undefined);
  assert.equal(interruptedRow(readRewindSnapshot(resume([]))!, "sent", 3), undefined);
  const later = { ...row, row_id: 10, display_metadata: JSON.stringify({ submission_id: "later" }) };
  const changed = readRewindSnapshot(resume([row, later]))!;
  assert.equal(interruptedRow(changed, "sent", 3), undefined);
  assert.equal(interruptedRow(changed, "later", 3), 10);
});

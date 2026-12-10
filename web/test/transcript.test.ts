import { test } from "node:test";
import assert from "node:assert/strict";
import type { MessageRow } from "../src/api";
import { buildTranscript, contentText, parseUserText } from "../src/transcript";

const row = (id: number, role: MessageRow["role"], content: unknown, extra: Partial<MessageRow> = {}): MessageRow => ({
  id,
  role,
  content,
  timestamp: 1_700_000_000 + id,
  ...extra,
});

test("content text joins the text parts of a multi-part message", () => {
  assert.equal(contentText([{ type: "text", text: "a" }, { type: "image_url" }, "b"]), "a\n[image]\nb");
  assert.equal(contentText({ text: "x" }), "x");
  assert.equal(contentText(42), "");
});

test("a delivered report becomes a report item, from user or system rows", () => {
  const items = buildTranscript([
    row(2, "system", "[Cron delivery: nightly]\nAll good"),
    row(1, "user", '[Cronjob "Daily" output — today]\nBody'),
    row(3, "system", "You are a helpful assistant"),
  ]);
  assert.deepEqual(
    items.map((i) => (i.kind === "report" ? [i.kind, i.job, i.body] : [i.kind])),
    [["report", "Daily", "Body"], ["report", "nightly", "All good"]],
  );
});

test("rows are ordered by id and hidden rows are left out", () => {
  const items = buildTranscript([
    row(3, "assistant", "second"),
    row(1, "user", "first"),
    row(2, "user", "hidden", { display_kind: "hidden" }),
  ]);
  assert.deepEqual(items.map((i) => ("text" in i ? i.text : "")), ["first", "second"]);
});

test("tool results attach to the call that asked for them", () => {
  const items = buildTranscript([
    row(1, "assistant", "", { tool_calls: [{ id: "c1", function: { name: "terminal", arguments: '{"command":"ls"}' } } as any] }),
    row(2, "tool", "file.txt", { tool_call_id: "c1" }),
  ]);
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, "tool");
  assert.equal((items[0] as any).result, "file.txt");
});

test("attachment lines are split out of a user message", () => {
  const parsed = parseUserText("look at this\n@image: /tmp/a.png\n[screenshot]\n@file: notes.md");
  assert.equal(parsed.text.trim(), "look at this");
  assert.deepEqual(parsed.attachments, [
    { kind: "image", ref: "/tmp/a.png" },
    { kind: "file", ref: "notes.md" },
  ]);
});


test("a failed turn reopens as a single failure from the stored transcript", () => {
  const items = buildTranscript([
    row(21, "user", "Test prompt"),
    row(22, "assistant", "The provider could not be reached.", { display_kind: "failed_turn" }),
  ]);
  assert.equal(items.length, 2);
  const failed = items[1];
  assert.equal(failed.kind, "assistant");
  if (failed.kind === "assistant") {
    assert.equal(failed.failed, true);
    assert.equal(failed.text, "The provider could not be reached.");
  }
});

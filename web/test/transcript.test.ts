import { test } from "node:test";
import assert from "node:assert/strict";
import type { MessageRow } from "../src/api";
import { buildTranscript, contentText, parseUserText, toolFailed } from "../src/transcript";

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

test("a tool's result is a failure by Hermes's own rule", () => {
  const stopped = '{"output": "[Command interrupted]", "exit_code": 130, "error": null}';
  assert.equal(toolFailed("terminal", stopped), true);
  assert.equal(toolFailed("terminal", '{"output": "uid=0", "exit_code": 0, "error": null}'), false);
  assert.equal(toolFailed("terminal", '{"output": "x"}'), false);
  assert.equal(toolFailed("read_file", { error: "no such file" }), true);
  assert.equal(toolFailed("read_file", '{"success": false, "message": "denied"}'), true);
  assert.equal(toolFailed("read_file", '{"content": "x", "error": null}'), false);
  assert.equal(toolFailed("web_search", '{"user_summary": "You declined this command."}'), true);
  assert.equal(toolFailed("terminal", "plain text"), false);
  assert.equal(toolFailed("terminal", undefined), false);
});

test("a stored command that was stopped is drawn as failed, one that ran is not", () => {
  const call = (id: string) => ({ id, type: "function", function: { name: "terminal", arguments: '{"command":"sudo id"}' } });
  const items = buildTranscript([
    row(1, "user", "run it"),
    row(2, "assistant", "", { tool_calls: [call("a"), call("b")] } as Partial<MessageRow>),
    row(3, "tool", '{"output": "[Command interrupted]", "exit_code": 130, "error": null}', { tool_call_id: "a", tool_name: "terminal" } as Partial<MessageRow>),
    row(4, "tool", '{"output": "ok", "exit_code": 0, "error": null}', { tool_call_id: "b", tool_name: "terminal" } as Partial<MessageRow>),
  ]);
  const tools = items.filter((item) => item.kind === "tool") as { key: string; failed?: boolean }[];
  assert.deepEqual(tools.map((tool) => [tool.key, tool.failed === true]), [["ta", true], ["tb", false]]);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { groupTools } from "../src/toolRuns";
import type { Item, ToolItem } from "../src/transcript";

const user: Item = { kind: "user", key: "u", text: "go", attachments: [], time: 22 };
const tool = (key: string): ToolItem => ({ kind: "tool", key, name: "calculate", callId: key });
const answer: Item = { kind: "assistant", key: "a", text: "done", time: 29 };
const run = [tool("1"), tool("2"), tool("3")];

test("tools fold at reply completion, not at tool completion, with the same key on reload", () => {
  const items = [user, ...run, answer];
  const live = groupTools(items, true)[1];
  assert.ok(live.kind === "tools" && !live.foldable);
  const [first, done, last] = groupTools(items, false);
  assert.equal(first, user);
  assert.equal(last, answer);
  assert.ok(done.kind === "tools" && done.foldable);
  assert.equal(done.key, live.key);
  assert.deepEqual(done.steps, run);
  assert.equal(done.seconds, 7);
  assert.deepEqual(groupTools([...items, user, ...run], true)[1], done);
});

test("completed mixed runs keep their failures discoverable", () => {
  const failed = { ...tool("4"), failed: true };
  const row = groupTools([...run, failed, answer], false)[0];
  assert.ok(row.kind === "tools" && row.foldable && row.failures === 1);
  const errors = groupTools([failed, failed, answer], false)[0];
  assert.ok(errors.kind === "tools" && !errors.foldable);
});

test("single calls, failures, partial and interrupted runs stay visible", () => {
  for (const items of [[tool("1"), answer], run, [...run, { ...answer, failed: true }],
    [...run, { ...answer, streaming: true }],
    [...run, { ...tool("4"), running: true }, answer]]) {
    const row = groupTools(items, false)[0];
    assert.ok(row.kind === "tools" && !row.foldable);
  }
});

test("interleaved reasoning stays with the steps, while commentary and new user turns remain separate", () => {
  const reasoning = { ...answer, text: "", reasoning: "why" };
  const steps = [tool("1"), reasoning, tool("2")];
  const rows = groupTools([...steps, answer, user, ...run], false);
  const first = rows[0];
  assert.ok(first.kind === "tools" && first.foldable && first.count === 2);
  assert.deepEqual(first.steps, steps);
  assert.deepEqual(rows.slice(1, 3), [answer, user]);
  assert.equal(rows.length, 4);
});

test("clarification stays visible between other tools after a reply", () => {
  const ask = { ...tool("q"), name: "clarify" };
  const rows = groupTools([tool("1"), ask, ...run, answer], false);
  assert.equal(rows.length, 4);
  const card = rows[1];
  assert.ok(card.kind === "tools" && !card.foldable);
  assert.deepEqual(card.steps, [ask]);
  assert.ok(rows[2].kind === "tools" && rows[2].foldable);
});

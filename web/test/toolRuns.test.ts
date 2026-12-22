import { test } from "node:test";
import assert from "node:assert/strict";
import { noticeTask, toolReceipt } from "../src/toolReceipt";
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

test("only recognized writes break up tool runs and a successful staging is not a saved memory", () => {
  const write = (name: string, args: object, result: object) =>
    ({ ...tool("receipt"), name, args: JSON.stringify(args), result: JSON.stringify(result) });
  const memory = write("memory", { target: "user", operations: [{action: "patch", content: "private"}, {action: "patch"}] },
    { success: true, staged: true, pending_id: "xyz" });
  assert.deepEqual(toolReceipt(memory), { kind: "memory", user: true, pending: true, unchanged: false, actions: new Map([["patch", 2]]) });
  assert.equal(groupTools([tool("1"), memory, tool("2"), answer], false).length, 4);
  const saved = toolReceipt(write("memory", {action: "remove"}, {success: true, target: "memory", done: true}));
  assert.ok(saved?.kind === "memory" && !saved.pending && !saved.user);
  const job = { job_id: "daily", name: "Daily", next_run_at: "2030-02-02T00:00:00Z", deliver: ["inbox", "local"] };
  for (const action of ["create", "pause", "resume", "update"]) {
    const card = toolReceipt(write("cronjob_manage", {action}, {success: true, job, gateway_running: false}));
    assert.ok(card?.kind === "job" && card.offline);
    assert.equal(card.next, action === "pause" ? undefined : job.next_run_at);
    assert.deepEqual(card.delivery, job.deliver);
  }
  const call = {name: "cronjob_manage", arguments: {action: "create"}};
  const wrapped = write("tool_call", {calls: [call]}, {success: true, job});
  const receipt = toolReceipt(wrapped);
  assert.ok(receipt?.kind === "job" && receipt.id === "daily");
  assert.equal(toolReceipt(write("tool_call", {calls: [call, call]}, {success: true, job})), undefined);
  assert.equal(toolReceipt(write("tool_call", {calls: [call]}, {success: true, job, job_id: "other"})), undefined);
  assert.equal(toolReceipt(write("cronjob_manage", {action: "update", job_id: "other"}, {success: true, job})), undefined);
  const task = write("kanban_create", {title: "Digest", board: "ops"}, {ok: true, task_id: "t_23", gated: true, gated_by: "t_13"});
  const card = toolReceipt(task);
  assert.ok(card?.kind === "task" && card.parent === "t_13" && card.board === "ops");
  for (const bad of [{...task, failed: true}, {...memory, running: true}, {...task, result: "{"},
    write("kanban_create", {title: "Task"}, {ok: true, task_id: ".."}),
    write("memory", {action: "add", target: "user"}, {success: true}),
    write("cronjob_manage", {action: "list"}, {success: true, job})]) assert.equal(toolReceipt(bad), undefined);
});

test("Kanban notifications need an unambiguous board and task ID", () => {
  const header = "[kanban] Task t_1234 blocked; needs attention.";
  const body = header + "\r\nTitle: Review\r\nBoard: ops-2\r\n\r\nCheck result.";
  assert.deepEqual(noticeTask(body), { kind: "task", id: "t_1234", board: "ops-2", title: "t_1234" });
  for (const invalid of [header, body + "\n Board: default", body.replace("ops-2", "../ops"),
    body.replace("t_1234", "t_1/2"), "Quoted: " + body]) assert.equal(noticeTask(invalid), undefined);
});

test("a grouped local preview stays accessible between otherwise foldable steps", () => {
  const preview = { ...tool("preview"), name: "tool_call", previews: [{ path: "/work/index.html" }] };
  const groups = (item: ToolItem) => groupTools([run[0], item, run[1], answer], false);
  const rows = groups(preview);
  assert.ok(rows[1].kind === "tools" && !rows[1].foldable);
  assert.deepEqual(rows[1].steps, [preview]);
  for (const other of [{ ...preview, failed: true }, { ...preview, previews: [{ path: "/work/index.html", closed: true }] },
    { ...preview, previews: [{ path: "https://example.org/" }] }, { ...preview, name: "write_file" }]) {
    const [row] = groups(other);
    assert.ok(row.kind === "tools" && row.foldable && row.count === 3);
  }
});

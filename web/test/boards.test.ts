import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { boardAfterArchive, boardSlug, boardTaskCount, slugProblem } from "../src/boardText";
import { archiveBoard, createBoard, updateBoard } from "../src/ops";

const realFetch = globalThis.fetch;
afterEach(() => void (globalThis.fetch = realFetch));

test("a slug made from a name keeps a-z and 0-9 and joins the rest with dashes", () => {
  assert.equal(boardSlug("Launch Plan"), "launch-plan");
  assert.equal(boardSlug("  Q3 / Ops: 2026!  "), "q3-ops-2026");
  assert.equal(boardSlug("my_board"), "my-board");
  assert.equal(boardSlug("看板"), "");
  assert.equal(boardSlug("Café crème"), "caf-cr-me");
  // Cut at 48, without a dash left at the end.
  assert.equal(boardSlug(`${"a".repeat(47)} b`), "a".repeat(47));
  assert.equal(boardSlug("x".repeat(80)).length, 48);
});

test("a typed slug is checked as Hermes checks it, and against the boards listed", () => {
  const boards = [{ slug: "default" }, { slug: "ops" }];
  for (const ok of ["launch", "a", "0-day", "my_board", " Launch ", "a".repeat(64)]) assert.equal(slugProblem(ok, boards), null, ok);
  for (const bad of ["", "  ", "-x", "_x", "a b", "a.b", "über", "a".repeat(65)]) assert.equal(slugProblem(bad, boards), "invalid", bad);
  assert.equal(slugProblem("ops", boards), "taken");
  assert.equal(slugProblem(" OPS ", boards), "taken");
  // Hermes always has a default board, listed or not.
  assert.equal(slugProblem("default", []), "taken");
});

test("a board's task count includes its archived tasks", () => {
  assert.equal(boardTaskCount({ total: 3, counts: { todo: 2, done: 1, archived: 4 } }), 7);
  assert.equal(boardTaskCount({ total: 0, counts: {} }), 0);
  assert.equal(boardTaskCount({ total: 5 }), 5);
});

test("after archiving, the server's current board is shown, else the default", () => {
  assert.equal(boardAfterArchive("ops", "launch"), "launch");
  assert.equal(boardAfterArchive("ops", "default"), "default");
  assert.equal(boardAfterArchive("ops", "ops"), "default");
  assert.equal(boardAfterArchive("ops", ""), "default");
  assert.equal(boardAfterArchive("ops", undefined), "default");
});

test("boards are made, renamed and archived through the Kanban plugin's routes", async () => {
  const sent: { url: string; method?: string; body: unknown }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    sent.push({ url, method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify({ board: { slug: "launch" }, current: "default", result: { slug: "a b", action: "archived" } }));
  }) as typeof fetch;
  await createBoard("launch", { name: "Launch", description: "" });
  await updateBoard("launch", { name: "Launch plan", description: "Q3" });
  // Archive, never `?delete=true`: the tasks are kept on the host.
  await archiveBoard("a b");
  assert.deepEqual(sent, [
    { url: "/api/plugins/kanban/boards", method: "POST", body: { slug: "launch", name: "Launch", description: "" } },
    { url: "/api/plugins/kanban/boards/launch", method: "PATCH", body: { name: "Launch plan", description: "Q3" } },
    { url: "/api/plugins/kanban/boards/a%20b", method: "DELETE", body: null },
  ]);
});

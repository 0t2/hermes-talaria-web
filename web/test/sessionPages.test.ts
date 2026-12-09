import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { joinPages, listSessionPages, listSessions } from "../src/api";

const realFetch = globalThis.fetch;
afterEach(() => void (globalThis.fetch = realFetch));

/** A store of `count` chats, newest first, with one pinned chat appended to every page. */
function store(count: number) {
  const offsets: number[] = [];
  globalThis.fetch = (async (url: string) => {
    const params = new URL(url, "http://x").searchParams;
    const offset = Number(params.get("offset"));
    const limit = Number(params.get("limit"));
    offsets.push(offset);
    const rows = Array.from({ length: Math.max(0, Math.min(limit, count - offset)) }, (_, i) => ({ id: `c${offset + i}` }));
    return new Response(JSON.stringify({ sessions: rows.length === limit ? [...rows, { id: "pinned" }] : rows, total: count }));
  }) as typeof fetch;
  return offsets;
}

test("a list that was scrolled further is read again as far as it had got", async () => {
  const offsets = store(250);
  const page = await listSessionPages({ kind: "own" }, 3);
  assert.deepEqual(offsets, [0, 100, 200]);
  // Every chat once: the pinned one came with two pages.
  assert.equal(page.sessions.length, 251);
  assert.equal(new Set(page.sessions.map((row) => row.id)).size, 251);
  assert.equal(page.sessions[100].id, "pinned");
  assert.equal(page.total, 250);
});

test("a list never scrolled is one read, and reading stops at a page that is not full", async () => {
  let offsets = store(250);
  assert.equal((await listSessionPages({ kind: "own" }, 1)).sessions.length, 101);
  assert.deepEqual(offsets, [0]);
  // Chats were deleted since the list was scrolled: nothing past the short page is asked for.
  offsets = store(120);
  assert.equal((await listSessionPages({ kind: "own" }, 4)).sessions.length, 121);
  assert.deepEqual(offsets, [0, 100]);
  offsets = store(0);
  assert.deepEqual((await listSessionPages({ kind: "own" }, 0)).sessions, []);
  assert.deepEqual(offsets, [0]);
});

test("joined pages keep the first of a repeated row, in order", () => {
  assert.deepEqual(joinPages([[{ id: "a" }, { id: "b" }], [{ id: "b" }, { id: "c" }], []]).map((r) => r.id), ["a", "b", "c"]);
});

test("a chat still on its first reply is one of the reader's own, not a platform's", async () => {
  const asked: URLSearchParams[] = [];
  globalThis.fetch = (async (url: string) => {
    asked.push(new URL(url, "http://x").searchParams);
    return new Response(JSON.stringify({ sessions: [], total: 0 }));
  }) as typeof fetch;
  await listSessions({ kind: "own" });
  await listSessions({ kind: "platforms" });
  // Hermes stores a chat made in an app as `gui` until its first reply ends, then as `local`.
  assert.ok(asked[0].get("sources")!.split(",").includes("gui"));
  assert.ok(asked[1].get("exclude_sources")!.split(",").includes("gui"));
});

import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { joinPages, listSessionPages, listSessions, loadMessages, updateSession } from "../src/api";
import { probeFile } from "../src/ops";

const realFetch = globalThis.fetch;
afterEach(() => void (globalThis.fetch = realFetch));

test("history and file probes keep the original chat profile and cancellation signal", async () => {
  const { signal } = new AbortController();
  const asked: URL[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    assert.equal(init?.signal, signal);
    asked.push(new URL(url, "http://x"));
    return init?.method === "HEAD" ? new Response(null) : Response.json({ messages: [] });
  }) as typeof fetch;
  await loadMessages("chat", 120, signal, "fixed");
  await probeFile("out.txt", { sessionId: "chat", profile: "fixed", signal });
  assert.deepEqual(asked.map((url) => url.searchParams.get("profile")), ["fixed", "fixed"]);
  assert.equal(asked[0].searchParams.get("offset"), "120");
  assert.equal(asked[1].searchParams.get("session_id"), "chat");
});

test("fenced writes still retry once on a moved fence, and never on another refusal", async () => {
  const change = { pinned: true };
  for (const reason of ["revision_conflict", "stale_generation", "mutation_identity_required", "session_busy"]) {
    let snapshots = 0;
    const written: number[] = [];
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      if (init?.method !== "PATCH") return Response.json({ runtime_revision: ++snapshots, runtime_generation: null });
      written.push(JSON.parse(String(init.body)).expected_revision);
      return Response.json({ detail: reason }, { status: 409 });
    }) as typeof fetch;
    await assert.rejects(updateSession("private", change), { message: "HTTP 409 PATCH /api/sessions/…" });
    assert.deepEqual(written, reason === "session_busy" ? [1] : [1, 2]);
  }
});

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

test("a full hour of activity reads into the next page of the same agent, ignoring appended pins", async () => {
  const offsets: number[] = [];
  const now = Date.now() / 1000;
  globalThis.fetch = (async (url: string) => {
    const params = new URL(url, "http://x").searchParams;
    assert.equal(params.get("profile"), "writer");
    const offset = Number(params.get("offset"));
    offsets.push(offset);
    const sessions = Array.from({ length: 100 }, (_, i) => ({
      id: String(offset + i), last_active: offset + i < 101 ? now - 10 : now - 9000,
    }));
    return Response.json({ sessions: [...sessions, { id: "pin", last_active: 1, pinned: true }], total: 250 });
  }) as typeof fetch;
  const page = await listSessionPages({ kind: "own" }, 1, "writer");
  assert.deepEqual(offsets, [0, 100]);
  assert.equal(page.sessions.length, 201);
});

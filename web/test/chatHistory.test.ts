import { test } from "node:test";
import assert from "node:assert/strict";
import { PAGE_SIZE, type MessageRow } from "../src/api";
import { branchRows, earlierPage, mergeNewest, mergeOlder } from "../src/useChatHistory";

const row = (id: number, content = "hello"): MessageRow => ({ id, role: "user", content, timestamp: id });
const page = Array.from({ length: PAGE_SIZE }, (_, i) => row(i + 1));

test("newest pages drop withdrawn queue rows, update overlaps and preserve older pages until a gap", () => {
  const rows = new Map<number, MessageRow>();
  assert.equal(mergeNewest(rows, page), true);
  assert.equal(mergeOlder(rows, page), false);
  assert.equal(mergeNewest(rows, [row(3, "rewritten"), row(PAGE_SIZE + 1)]), undefined);
  assert.deepEqual([...rows.keys()], [1, 2, 3, PAGE_SIZE + 1]);
  assert.equal(rows.get(3)?.content, "rewritten");
  assert.equal(mergeNewest(rows, [row(PAGE_SIZE + 10)]), false);
  assert.deepEqual([...rows.keys()], [PAGE_SIZE + 10]);
  assert.equal(mergeNewest(rows, []), false);
  assert.equal(rows.size, 0);
});

test("a branch reads only its parent and stops on a repeated full page without changing the open chat", async (t) => {
  const held = new Map([[500, row(500)]]);
  const offsets: number[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    const request = new URL(url, "https://example.test");
    assert.equal(request.pathname, "/api/sessions/parent/messages");
    assert.equal(request.searchParams.get("profile"), "alice");
    offsets.push(Number(request.searchParams.get("offset")));
    assert.ok(offsets.length <= 2);
    return Response.json({ messages: page });
  });
  const all = await branchRows("parent", held, new AbortController().signal, "alice");
  assert.deepEqual(offsets, [1, 1 + PAGE_SIZE]);
  assert.equal(all.length, 1 + PAGE_SIZE);
  assert.equal(held.size, 1);
});

test("a switched chat cannot continue a branch even if a cancelled fetch returns rows", async (t) => {
  const controller = new AbortController();
  const fetch = t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    assert.equal(init.signal, controller.signal);
    controller.abort();
    return Response.json({ messages: page });
  });
  await assert.rejects(branchRows("parent", new Map(), controller.signal, "alice"), { name: "AbortError" });
  assert.equal(fetch.mock.callCount(), 1);
});

test("a repeated full page advances past overlap but a server ignoring offsets stops", async t => {
  const offsets: number[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    offsets.push(Number(new URL(url, "https://example.test").searchParams.get("offset")));
    return Response.json({ messages: page });
  });
  const result = await earlierPage("parent", PAGE_SIZE, 1, new AbortController().signal, "alice");
  assert.deepEqual(offsets, [PAGE_SIZE, 2 * PAGE_SIZE]);
  assert.equal(result.more, false);
  assert.deepEqual(result.rows, []);
});

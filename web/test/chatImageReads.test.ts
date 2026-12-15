import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { readDataUrl, readImageDataUrl } from "../src/agentFiles";
import { limitReads } from "../src/nearViewport";
import { ApiUnavailable } from "../src/sdk";

const realFetch = globalThis.fetch;
afterEach(() => void (globalThis.fetch = realFetch));

test("a rejected read and a throw while starting the next read both release the slot", async () => {
  const schedule = limitReads(1);
  const { signal } = new AbortController();
  const started: string[] = [];
  const first = schedule(signal, async () => {
    started.push("first");
    throw new Error("read failed");
  });
  const second = schedule(signal, () => {
    started.push("second");
    throw new Error("cannot start");
  });
  const last = schedule(signal, async () => started.push("last"));
  assert.deepEqual(started, ["first"]);
  await Promise.all([assert.rejects(first, /read failed/), assert.rejects(second, /cannot start/)]);
  assert.equal(await last, 3);
  assert.deepEqual(started, ["first", "second", "last"]);
});

test("a cancelled read keeps its slot until the underlying work ends and discards its late result", async () => {
  const schedule = limitReads(1);
  const controller = new AbortController();
  let finish!: (value: string) => void;
  const current = schedule(controller.signal, () => new Promise<string>((resolve) => { finish = resolve; }));
  controller.abort();
  let started = false;
  const waiting = schedule(new AbortController().signal, async () => {
    started = true;
    return "next";
  });
  assert.equal(started, false);
  finish("stale");
  await assert.rejects(current, { name: "AbortError" });
  assert.equal(await waiting, "next");
});

const photo = "data:image/png;base64,YQ==";

/** Resolve in any order, even after cancellation, like a response already on its way. */
function holdReplies() {
  const calls: { session: string | null; signal: AbortSignal; reply: (response: Response) => void }[] = [];
  globalThis.fetch = (url, init) => new Promise<Response>((reply) => {
    const params = new URL(String(url), "http://x").searchParams;
    calls.push({ session: params.get("session_id"), signal: init!.signal!, reply });
  });
  return calls;
}

test("a chat switch isolates simultaneous reads of the same path while a remaining reader gets the image", async () => {
  const calls = holdReplies();
  const path = "/workspace/chart.png";
  const first = new AbortController();
  const leaving = readImageDataUrl(path, "old", first.signal);
  const remaining = readImageDataUrl(path, "old");
  const other = readImageDataUrl(path, "new");
  assert.deepEqual(calls.map((call) => call.session), ["old", "new"]);
  first.abort();
  await assert.rejects(leaving, { name: "AbortError" });
  assert.equal(calls[0].signal.aborted, false);
  calls[1].reply(Response.json({ detail: "File not found" }, { status: 404 }));
  await assert.rejects(other, { status: 404 });
  calls[0].reply(Response.json({ dataUrl: photo }));
  assert.equal(await remaining, photo);
  assert.equal(await readImageDataUrl(path, "old"), photo);
  await assert.rejects(readImageDataUrl(path, "new"));
  assert.equal(calls.length, 2);
});

test("a late 404 from a cancelled image cannot evict or mark its replacement missing", async () => {
  const calls = holdReplies();
  const path = "attachments/reopened.png";
  const controller = new AbortController();
  const original = readImageDataUrl(path, "same", controller.signal);
  controller.abort();
  await assert.rejects(original, { name: "AbortError" });
  const replacement = readImageDataUrl(path, "same");
  calls[0].reply(Response.json({ detail: "File not found" }, { status: 404 }));
  await new Promise((resolve) => setImmediate(resolve));
  const joined = readImageDataUrl(path, "same");
  assert.equal(calls.length, 2);
  calls[1].reply(Response.json({ dataUrl: photo }));
  assert.deepEqual(await Promise.all([replacement, joined]), [photo, photo]);
  assert.equal(await readImageDataUrl(path, "same"), photo);
});

test("a fresh preview invalidates an outstanding read even if the older copy arrives last", async () => {
  const calls = holdReplies();
  const path = "report.html";
  const old = readDataUrl(path);
  const preview = readDataUrl(path, true);
  const latest = readDataUrl(path);
  assert.equal(calls.length, 3);
  calls[1].reply(Response.json({ dataUrl: "preview" }));
  calls[2].reply(Response.json({ dataUrl: "latest" }));
  assert.deepEqual(await Promise.all([preview, latest]), ["preview", "latest"]);
  calls[0].reply(Response.json({ dataUrl: "old" }));
  assert.equal(await old, "old");
  assert.equal(await readDataUrl(path), "latest");
  assert.equal(calls.length, 3);
});

test("a proxy's HTML 404 does not enter the missing picture cache", async () => {
  const path = "attachments/behind-proxy.png";
  globalThis.fetch = async () => new Response("<html>Not found</html>", { status: 404, headers: { "Content-Type": "text/html" } });
  await assert.rejects(readImageDataUrl(path, "proxy"), ApiUnavailable);
  globalThis.fetch = async () => Response.json({ dataUrl: photo });
  assert.equal(await readImageDataUrl(path, "proxy"), photo);
});

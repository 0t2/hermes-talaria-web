import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { readImageDataUrl } from "../src/agentFiles";
import { setChatProfile } from "../src/sdk";
import { copyFileTo, downloadFile, probeFile, readChatText, readDataUrl, readText } from "../src/ops";

const realFetch = globalThis.fetch;
afterEach(() => void (globalThis.fetch = realFetch));

/** Answers every request, and keeps how each read was asked for. */
function host() {
  const asked: { url: string; method: string; cache: RequestCache | undefined }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const path = new URL(url, "http://x").pathname;
    if (method === "GET" || method === "HEAD") asked.push({ url: path, method, cache: init?.cache });
    if (path === "/api/files/read") return new Response(JSON.stringify({ data_url: "data:image/png;base64," }));
    if (path === "/api/files") return new Response(JSON.stringify({ path: "/w", entries: [{ name: "b.txt", path: "/w/b.txt", size: 4 }] }));
    if (path.endsWith("/download")) return new Response(method === "HEAD" ? null : "text", { headers: { "Content-Type": "text/plain", "Content-Length": "4" } });
    return new Response(JSON.stringify({ ok: true }));
  }) as typeof fetch;
  return asked;
}

// The download routes name no Cache-Control, so a browser would answer a second read of a file
// from its own copy: the editor would show what the file held before it was saved.
test("a file's bytes are never taken from the browser's own copy", async () => {
  const asked = host();
  await readText("/w/a.txt");
  await readText("/w/long.txt", 10 * 1024 * 1024);
  await readDataUrl("/w/a.png");
  await probeFile("/w/a.txt");
  await copyFileTo({ name: "a.txt", path: "/w/a.txt", is_directory: false, size: 4, mtime: 0, mime_type: "text/plain" }, "/w/b.txt");
  const reads = asked.filter((one) => one.url !== "/api/files");
  assert.deepEqual(reads.map((one) => one.url), [
    "/api/files/download", "/api/files/download", "/api/files/read", "/api/fs/download", "/api/files/download",
  ]);
  for (const one of reads) assert.equal(one.cache, "no-store", `${one.method} ${one.url}`);
});

test("a file saved to the device is read anew as well", async () => {
  const asked = host();
  // Saving needs a page to click a link in; the read comes first, and is what is checked here.
  await downloadFile("/w/a.txt").catch(() => {});
  assert.deepEqual(asked.map((one) => [one.url, one.cache]), [["/api/fs/download", "no-store"]]);
});

const imageData = "data:image/png;base64,YQ==";

/** Hold each request until the test replies or its last reader goes away. */
function slowFiles() {
  const reads: { params: URLSearchParams; signal: AbortSignal; finish: () => void }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const signal = init!.signal!;
    return new Promise<Response>((resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      const finish = () => resolve(Response.json({ dataUrl: imageData }));
      reads.push({ params: new URL(url, "http://x").searchParams, signal, finish });
    });
  }) as typeof fetch;
  return reads;
}

test("two readers share a fetch until the last reader leaves, then reopening retries", async () => {
  const reads = slowFiles();
  const a = new AbortController();
  const b = new AbortController();
  const path = "attachments/cancel.png";
  const first = readImageDataUrl(path, "one", a.signal);
  const second = readImageDataUrl(path, "one", b.signal);
  assert.equal(reads.length, 1);
  a.abort();
  await assert.rejects(first, { name: "AbortError" });
  assert.equal(reads[0].signal.aborted, false);
  b.abort();
  assert.equal(reads[0].signal.aborted, true);
  const reopened = readImageDataUrl(path, "one");
  await assert.rejects(second, { name: "AbortError" });
  assert.equal(reads.length, 2);
  reads[1].finish();
  assert.equal(await reopened, imageData);
  assert.equal(await readImageDataUrl(path, "one"), imageData);
  assert.equal(reads.length, 2);
});

test("large chat file reads are bounded, cancel in the queue and retain their profile", async () => {
  const reads = slowFiles();
  const active = [1, 2, 3].map((n) => readImageDataUrl(`busy-${n}.png`, "queue"));
  const cancel = new AbortController();
  const waiting = readImageDataUrl("skipped.png", "queue", cancel.signal);
  setChatProfile("first");
  try {
    const next = readImageDataUrl("next.png", "queue");
    setChatProfile("second");
    assert.equal(reads.length, 3);
    cancel.abort();
    await assert.rejects(waiting, { name: "AbortError" });
    reads[0].finish();
    await active[0];
    assert.equal(reads.length, 4);
    assert.equal(reads[3].params.get("profile"), "first");
    assert.equal(reads[3].params.get("path"), "next.png");
    for (const read of reads.slice(1)) read.finish();
    await Promise.all([...active, next]);
    const other = readImageDataUrl("next.png", "queue");
    assert.equal(reads[4].params.get("profile"), "second");
    reads[4].finish();
    await other;
    setChatProfile(null);
    const again = readImageDataUrl("skipped.png", "queue");
    reads[5].finish();
    await again;
  } finally {
    setChatProfile(null);
  }
});

test("a temporary network failure cannot turn a photo into a permanent missing image", async () => {
  globalThis.fetch = async () => { throw new TypeError("offline"); };
  await assert.rejects(readImageDataUrl("retry.png", "one"));
  globalThis.fetch = async () => Response.json({ dataUrl: imageData });
  assert.equal(await readImageDataUrl("retry.png", "one"), imageData);
});

test("a missing chat image is requested once and failures do not cross chats or profiles", async () => {
  const asked: string[] = [];
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: {} });
  globalThis.fetch = (async (url: string) => {
    asked.push(url);
    return new Response("missing", { status: 404 });
  }) as typeof fetch;
  try {
    setChatProfile("review-one");
    const image = "attachments/deleted.png";
    const reads = await Promise.allSettled([readImageDataUrl(image, "one"), readImageDataUrl(image, "one")]);
    assert.ok(reads.every((result) => result.status === "rejected"));
    await assert.rejects(readImageDataUrl(image, "one"));
    assert.equal(asked.length, 1);
    await assert.rejects(readImageDataUrl(image, "two"));
    setChatProfile("review-two");
    await assert.rejects(readImageDataUrl(image, "one"));
    assert.equal(asked.length, 3);
  } finally {
    setChatProfile(null);
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("chat previews read the current bytes under the captured profile and chat, without a download", async () => {
  const abort = new AbortController();
  const answer = { text: "# Chapter", binary: false, truncated: true, byteSize: 700000 };
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const request = new URL(url, "https://example.test");
    assert.equal(request.pathname, "/api/fs/read-text");
    assert.deepEqual(Object.fromEntries(request.searchParams), { profile: "other", session_id: "id+2", path: "docs/a & b.md" });
    assert.equal(init?.cache, "no-store");
    assert.equal(init?.signal, abort.signal);
    return new Response(JSON.stringify(answer));
  }) as typeof fetch;
  assert.deepEqual(await readChatText("docs/a & b.md", { profile: "other", sessionId: "id+2" }, abort.signal), answer);
});

test("HTML beyond the editor limit is read-only, and an incomplete range never runs", async () => {
  const page = "<p>" + "a".repeat(530000) + "</p>";
  globalThis.fetch = async () => new Response(page);
  const full = await readText("/w/article.html", page.length);
  assert.equal(full.truncated, false);
  assert.equal(full.editable, false);
  assert.equal(full.text, page);
  globalThis.fetch = async () => new Response("<b>part", { status: 206 });
  const part = await readText("/w/article.html", 6 * 1024 * 1024);
  assert.equal(part.truncated, true);
  assert.equal(part.editable, false);
});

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

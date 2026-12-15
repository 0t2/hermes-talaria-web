import { test } from "node:test";
import assert from "node:assert/strict";

// The frame's page takes its colours from the Talaria page: the least of a page it needs here.
Object.assign(document, { querySelector: () => null, documentElement: {} });
Object.assign(globalThis, { getComputedStyle: () => ({ getPropertyValue: (name: string) => `var-of${name}` }) });

const { drawAgentFiles, frameDocument, readDataUrl } = await import("../src/agentFiles");

const POLICY = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/;

test("the policy comes before anything of the page's", () => {
  const pages = [
    "<script>fetch('https://evil.example')</script><p>hi</p>",
    "<!doctype html><html><head><script src=https://evil.example/x.js></script></head><body>x</body></html>",
    "  <!DOCTYPE html>\n<meta http-equiv=\"Content-Security-Policy\" content=\"default-src *\"><img src=https://evil.example/p>",
    "<!-- <!doctype html> --><base href=https://evil.example/><script>1</script>",
  ];
  for (const page of pages) {
    const html = frameDocument(page, false);
    assert.ok(html.startsWith('<!doctype html><meta http-equiv="Content-Security-Policy"'), page);
    const rest = page.replace(/^\s*<!doctype[^>]*>/i, "");
    assert.equal(html.match(POLICY)!.index, "<!doctype html>".length);
    // The whole of the page follows the policy and the theme, unchanged.
    assert.ok(html.endsWith(rest), page);
    assert.ok(html.lastIndexOf(rest) > html.indexOf("</style>"), page);
  }
});

test("the policy allows nothing from the network", () => {
  const policy = frameDocument("<p>x</p>", false).match(POLICY)![1];
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /form-action 'none'/);
  assert.doesNotMatch(policy, /https?:|\*|'self'/);
});

test("only a card that fits its height gets the measuring script, after the page", () => {
  const page = "<p>x</p>";
  assert.ok(!frameDocument(page, false).includes("talariaPreviewHeight"));
  const measured = frameDocument(page, true);
  assert.ok(measured.indexOf("talariaPreviewHeight") > measured.indexOf(page));
});

test("a file a chat names is asked for with that chat, and kept apart from the same path in another", async () => {
  const asked: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    asked.push(url);
    return new Response(JSON.stringify({ dataUrl: `data:text/plain;base64,${asked.length}` }));
  }) as typeof fetch;
  try {
    const inFirst = await readDataUrl("/workspace/chart.png", false, "chat-1");
    const inSecond = await readDataUrl("/workspace/chart.png", false, "chat-2");
    const again = await readDataUrl("/workspace/chart.png", false, "chat-1");
    const bare = await readDataUrl("/workspace/chart.png");
    assert.equal(new URL(asked[0], "http://x").searchParams.get("session_id"), "chat-1");
    assert.equal(new URL(asked[0], "http://x").searchParams.get("path"), "/workspace/chart.png");
    assert.equal(new URL(asked[1], "http://x").searchParams.get("session_id"), "chat-2");
    assert.notEqual(inFirst, inSecond);
    // Read once per chat: the third call is the first one's answer.
    assert.equal(again, inFirst);
    assert.equal(new URL(asked[2], "http://x").searchParams.has("session_id"), false);
    assert.notEqual(bare, inFirst);
    assert.equal(asked.length, 3);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("a PDF opens the resizable preview with its chat or host origin before reading any bytes", async () => {
  const { OPEN_DOCUMENT, openFileViewer } = await import("../src/agentFiles");
  const trigger = new EventTarget();
  const requests: unknown[] = [];
  trigger.addEventListener(OPEN_DOCUMENT, (event) => requests.push((event as CustomEvent).detail));
  const path = "/workspace/plan.pdf";
  const chat = { profile: "writer", sessionId: "chat-a" };
  openFileViewer(trigger as HTMLElement, path, "pdf", chat, 300);
  openFileViewer(trigger as HTMLElement, path, "pdf", { host: true }, 700);
  assert.deepEqual(requests, [
    { path, kind: "pdf", origin: chat, size: 300 },
    { path, kind: "pdf", origin: { host: true }, size: 700 },
  ]);
});

test("an image opened later still names the profile and chat where it was clicked", async () => {
  const { readImageDataUrl } = await import("../src/agentFiles");
  const realFetch = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => {
    asked.push(url);
    return Response.json({ dataUrl: "data:image/png;base64,AA==" });
  }) as typeof fetch;
  try {
    for (const profile of ["first", "second", "first"]) {
      await readImageDataUrl("diagram.png", "topic", undefined, profile);
    }
    const params = asked.map((url) => new URL(url, "http://x").searchParams);
    assert.deepEqual(params.map((q) => q.get("profile")), ["first", "second"]);
    assert.ok(params.every((q) => q.get("session_id") === "topic"));
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("previews wait for visibility, remain observed and ignore late replies after removal", async () => {
  const originalFetch = globalThis.fetch;
  const observed = new Set<Element>();
  let enter!: (target: Element, isIntersecting: boolean) => void;
  class Observer {
    constructor(callback: IntersectionObserverCallback) {
      enter = (target, isIntersecting) => callback([{ target, isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
    }
    observe(target: Element) { observed.add(target); }
    unobserve(target: Element) { observed.delete(target); }
  }
  Object.assign(globalThis, { IntersectionObserver: Observer });
  const created: string[] = [];
  Object.assign(document, { createElement: (tag: string) => { created.push(tag); return {}; } });
  const files = ["preview.html", "photo.png", "never.html"].map((path) => ({
    isConnected: true,
    dataset: { path, preview: path.endsWith(".html") ? "1" : "0" },
    closest: () => null,
  }));
  const root = { querySelectorAll: () => files } as unknown as HTMLElement;
  const reads: { url: string; signal: AbortSignal; finish: () => void }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => new Promise<Response>((resolve) => {
    const finish = () => resolve(Response.json({ dataUrl: "data:text/html;base64,SGk=" }));
    reads.push({ url, signal: init!.signal!, finish });
  })) as typeof fetch;
  try {
    const stop = drawAgentFiles(root, "chat", "original");
    assert.equal(observed.size, 3);
    const [preview, photo, unseen] = files as unknown as Element[];
    enter(preview, false);
    assert.equal(reads.length, 0);
    enter(preview, true);
    enter(preview, true);
    assert.equal(reads.length, 1);
    assert.equal(observed.size, 3);
    assert.match(reads[0].url, /profile=original&session_id=chat/);
    // A detached node can receive its reply just before React runs the cleanup.
    files[0].isConnected = false;
    reads[0].finish();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(created, []);
    enter(photo, true);
    stop();
    assert.equal(reads[1].signal.aborted, true);
    assert.equal(observed.size, 0);
    enter(unseen, true);
    assert.equal(reads.length, 2);
    reads[1].finish();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(created, []);
  } finally {
    globalThis.fetch = originalFetch;
    Reflect.deleteProperty(globalThis, "IntersectionObserver");
    Reflect.deleteProperty(document, "createElement");
  }
});

test("a preview is read afresh even where the same path was cached", async () => {
  const originalFetch = globalThis.fetch;
  let count = 0;
  globalThis.fetch = async () => Response.json({ dataUrl: String(++count) });
  try {
    assert.equal(await readDataUrl("revision.html"), "1");
    assert.equal(await readDataUrl("revision.html", true), "2");
    assert.equal(await readDataUrl("revision.html", true), "3");
    assert.equal(await readDataUrl("revision.html"), "4");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

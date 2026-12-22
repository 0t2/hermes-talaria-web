import { test } from "node:test";
import assert from "node:assert/strict";
import { historyPreview, localPreviewSite, previewMemory, toolPreview } from "../src/chatPreview";
import { buildTranscript } from "../src/transcript";
import { loadArtifacts } from "../src/chatFiles";

const call = (id: number, name: string, args: object) => ({
  id, timestamp: 1, role: "assistant" as const, content: "",
  tool_calls: [{ id: "call" + id, function: { name, arguments: JSON.stringify(args) } }],
});

test("the latest visible local preview wins and a close names only its own page", () => {
  const calls = [
    call(3, "desktop_preview", { action: "close", url: "a.html" }),
    call(1, "write_file", { path: "a.html", content: "x".repeat(70_000) }),
    call(2, "desktop_preview", { action: "open", url: "file:///tmp/b%201.HTML" }),
    call(4, "desktop_preview", { action: "read", url: "c.html" }),
    { ...call(5, "open_preview", { url: "secret.html" }), display_kind: "hidden" },
    call(6, "open_preview", { url: "https://user@example.org/d.html" }),
  ];
  assert.equal(historyPreview(buildTranscript([calls[1]]))?.path, "a.html");
  assert.equal(historyPreview(buildTranscript(calls))?.path, "/tmp/b 1.HTML");
  assert.ok(historyPreview(buildTranscript([...calls, call(7, "close_preview", {})]))?.closed);
  assert.equal(historyPreview(buildTranscript([...calls,
    { id: 8, timestamp: 1, role: "assistant" as const, content: "::preview{file='chart.html'}" },
  ]))?.path, "chart.html");
  assert.equal(toolPreview("terminal", { url: "/other.html" }), undefined);
  assert.equal(toolPreview("desktop_preview", { action: "open", url: "file://other/tmp/b.html" }), undefined);
});

test("only explicit website offers yield a normalized, credential-free tap target", () => {
  const site = call(1, "desktop_preview", { action: "open", url: "http://localhost:3010", label: "Fleet" });
  const other = call(2, "close_preview", { url: "http://localhost:3011" });
  const mark = historyPreview(buildTranscript([site, other]));
  assert.equal(mark?.path, "http://localhost:3010/");
  assert.equal(mark?.label, "Fleet");
  assert.ok(historyPreview(buildTranscript([site, call(3, "close_preview", { url: mark?.path })]))?.closed);
  for (const url of ["https://u:p@example.org", "https://@host", "http:///evil", "javascript:alert(1)", "//host", "data:text/html,x"]) {
    assert.equal(toolPreview("open_preview", { url }), undefined);
  }
  assert.equal(toolPreview("write_file", { path: "https://example.org/test.html" }), undefined);
});

test("preview file list includes older calls, but never remote URLs or close commands", async () => {
  globalThis.fetch = async () => Response.json({ messages: [
    call(1, "open_preview", { url: "./earlier.htm" }),
    call(2, "desktop_preview", { action: "open", url: "file:///tmp/main.html" }),
    call(3, "close_preview", { url: "wrong.html" }),
    call(4, "open_preview", { url: "https://host/a.html" }),
  ] });
  const list = await loadArtifacts("chat", "studio", new AbortController().signal);
  assert.deepEqual(list.items.map(i => i.path), ["/tmp/main.html", "./earlier.htm"]);
});

test("an event with no stored tool is remembered only in its own profile and chat", () => {
  const data = new Map<string, string>();
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  try {
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
      getItem: (k: string) => data.get(k), setItem: (k: string, v: string) => data.set(k, v),
    } });
    previewMemory("one", "chat", { path: "here.html" });
    assert.equal(previewMemory("one", "other"), undefined);
    assert.equal(previewMemory("two", "chat"), undefined);
    assert.equal(previewMemory("one", "chat")?.path, "here.html");
    previewMemory("one", "chat", { path: "here.html", closed: true });
    assert.ok(previewMemory("one", "chat")?.closed);
    previewMemory("one", "chat", { path: "http://localhost:3000", label: "Fleet" });
    assert.equal(previewMemory("one", "chat")?.label, "Fleet");
    previewMemory("one", "chat", { path: "http://localhost:3000/?token=test" });
    assert.equal(previewMemory("one", "chat"), undefined);
    assert.ok(!JSON.stringify([...data]).includes("token"));
  } finally {
    if (before) Object.defineProperty(globalThis, "localStorage", before);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

test("bridged preview calls restore the last open page and keep earlier files in the chat", async () => {
  const open = (url: string) => ({ name: "desktop_preview", arguments: { action: "open", url, label: "Design 三語原型" } });
  const wrapper = call(1, "tool_call", { calls: [
    null, { name: "terminal", arguments: { url: "wrong.html" } }, open("a.html"),
    { name: "desktop_preview", arguments: JSON.stringify(open("/work/review/site/index.html").arguments) },
    { name: "desktop_preview", arguments: { action: "close", url: "a.html" } },
    open("javascript:wrong.html"), open("file://other/page.html"), { name: "desktop_preview", arguments: "{" },
  ] });
  const items = buildTranscript([wrapper]);
  assert.equal(historyPreview(items)?.path, "/work/review/site/index.html");
  assert.equal(historyPreview(items)?.label, "Design 三語原型");
  globalThis.fetch = async () => Response.json({ messages: [wrapper] });
  const files = await loadArtifacts("chat", "studio", new AbortController().signal);
  assert.deepEqual(files.items.map(i => i.path), ["/work/review/site/index.html", "a.html"]);
  const closed = call(2, "tool_call", { calls: [{ name: "close_preview", arguments: {} }] });
  assert.ok(historyPreview(buildTranscript([wrapper, closed]))?.closed);
  assert.equal(historyPreview(buildTranscript([call(1, "terminal", { calls: [open("wrong.html")] })])), undefined);
  assert.equal(historyPreview(buildTranscript([call(1, "desktop_preview", { calls: [open("here.html")] })]))?.path, "here.html");
});

test("preview sites recognize loopback after URL normalization without matching similar domains", () => {
  for (const host of ["localhost", "dev.localhost.", "127.0.0.1", "127.1", "127.12.1.2", "2130706433",
    "[::1]", "[::ffff:127.0.0.1]", "0.0.0.0", "[::]"]) {
    assert.ok(localPreviewSite(new URL("http://" + host + ":3000/")), host);
  }
  for (const host of ["localhost.example", "notlocalhost", "127.0.0.1.example", "192.168.1.1", "[::ffff:192.168.1.1]"]) {
    assert.equal(localPreviewSite(new URL("https://" + host + "/localhost")), false, host);
  }
});

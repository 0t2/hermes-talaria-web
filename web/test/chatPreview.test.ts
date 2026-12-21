import { test } from "node:test";
import assert from "node:assert/strict";
import { historyPreview, previewMemory, toolPreview } from "../src/chatPreview";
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
    call(6, "open_preview", { url: "https://example.org/d.html" }),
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
  } finally {
    if (before) Object.defineProperty(globalThis, "localStorage", before);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

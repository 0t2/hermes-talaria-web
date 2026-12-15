import { test } from "node:test";
import assert from "node:assert/strict";
import { loadArtifacts } from "../src/chatFiles";
import { PAGE_SIZE } from "../src/api";
import { MAX_FILE_BYTES, MAX_HOST_BYTES, prepare } from "../src/attachments";

const fullPage = Array.from({ length: PAGE_SIZE }, (_, i) => ({
  id: i + 5, role: "assistant", content: i ? "" : "MEDIA: /new.jpg",
}));

test("the newest mention wins across pages, even over an earlier tool call", async () => {
  const { signal } = new AbortController();
  const offsets: string[] = [];
  globalThis.fetch = async (url, init) => {
    const query = new URL(String(url), "http://localhost").searchParams;
    assert.equal(query.get("profile"), "work");
    assert.equal(init?.signal, signal);
    offsets.push(query.get("offset")!);
    const messages = offsets.length === 1 ? fullPage : [
      { id: 1, role: "assistant", content: "MEDIA: /old.txt" },
      { id: 2, role: "assistant", tool_calls: [{ id: "out", function: {
        name: "write_file", arguments: JSON.stringify({ path: "/new.jpg" }),
      } }] },
      { id: 3, role: "assistant", content: "https://example.com/" },
      { id: 4, role: "tool", tool_call_id: "out", content: "MEDIA: /irrelevant.txt" },
    ];
    return Response.json({ messages });
  };
  const { items, partial } = await loadArtifacts("chat", "work", signal);
  assert.deepEqual(offsets, ["0", String(PAGE_SIZE)]);
  assert.equal(partial, false);
  assert.deepEqual(items.map(({ path, source }) => [path, source]), [
    ["/new.jpg", "delivered"], ["https://example.com/", "link"], ["/old.txt", "delivered"],
  ]);
});

test("closing the view stops the scan even when the current page still arrives", async () => {
  const controller = new AbortController();
  let reads = 0;
  globalThis.fetch = async () => {
    reads++;
    controller.abort();
    return Response.json({ messages: fullPage });
  };
  await assert.rejects(loadArtifacts("chat", undefined, controller.signal), { name: "AbortError" });
  assert.equal(reads, 1);
});

test("a scan stops at eight full pages and marks the result as partial", async () => {
  let reads = 0;
  globalThis.fetch = async () => {
    reads++;
    return Response.json({ messages: fullPage });
  };
  const result = await loadArtifacts("chat", undefined, new AbortController().signal);
  assert.equal(result.partial, true);
  assert.equal(reads, 8);
  assert.equal(result.items.length, 1);
});

test("a picked document keeps its file handle without reading a data URL", async () => {
  const file = new File(["contents"], "a.txt");
  const large = new File([], "large.txt");
  Object.defineProperty(large, "size", { value: MAX_FILE_BYTES + 1 });
  const huge = new File([], "huge.txt");
  Object.defineProperty(huge, "size", { value: MAX_HOST_BYTES + 1 });
  const { added, refused, tooLarge } = await prepare([file, large, huge], []);
  assert.deepEqual(refused, []);
  assert.deepEqual(tooLarge, ["huge.txt"]);
  assert.equal(added.length, 2);
  assert.ok(added[1].kind === "host");
  assert.equal(added[1].source, large);
  assert.ok(added[0].kind === "file");
  assert.equal(added[0].file, file);
  assert.equal("dataUrl" in added[0], false);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { overlayLive, toolIndex, withExtras } from "../src/chatFlow";
import type { Item } from "../src/transcript";

const row = (key: string): Item => ({ kind: "assistant", text: key, key });

test("live text reuses the stored array and does not reindex its tools", () => {
  const history = [row("a"), row("b")];
  const index = toolIndex(history);
  for (const text of ["a", "ab", "abc"]) {
    const live = [row(text)];
    const overlay = overlayLive(history, live, true, index);
    assert.equal(overlay.history, history);
    assert.equal(withExtras(overlay.history, []), history);
    assert.equal(overlay.tail, live);
  }
});

test("extras stay ordered around covered and missing rows", () => {
  const history = [row("a"), row("b")];
  const items = withExtras(history, [
    { item: row("before"), after: null },
    { item: row("missing1"), after: "x" },
    { item: row("cover"), after: "a", covers: "b" },
    { item: row("missing2"), after: "y" },
    { item: row("later"), after: "a" },
    { item: row("after"), after: "b" },
    { item: row("missing3"), after: "x" },
  ]);
  assert.deepEqual(items.map((item) => item.key), ["before", "a", "cover", "later", "after", "missing1", "missing2", "missing3"]);
});

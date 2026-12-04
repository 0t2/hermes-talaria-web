import { test } from "node:test";
import assert from "node:assert/strict";
import { highlightCached, Lru, renderMarkdown, setHighlighter } from "../src/markdown";

test("the LRU forgets its oldest entry past its limit", () => {
  const lru = new Lru<number>(2);
  lru.set("a", 1);
  lru.set("b", 2);
  lru.set("c", 3);
  assert.equal(lru.size, 2);
  assert.equal(lru.has("a"), false);
  assert.equal(lru.get("b"), 2);
  assert.equal(lru.get("c"), 3);
});

test("reading an entry keeps it; peeking does not", () => {
  const lru = new Lru<number>(2);
  lru.set("a", 1);
  lru.set("b", 2);
  assert.equal(lru.get("a"), 1);
  lru.set("c", 3);
  assert.equal(lru.has("a"), true);
  assert.equal(lru.has("b"), false);

  assert.equal(lru.peek("a"), 1);
  lru.set("d", 4);
  assert.equal(lru.has("a"), false);
});

test("the LRU keeps to its size budget and refuses an entry bigger than all of it", () => {
  const lru = new Lru<string>(10, 10);
  lru.set("a", "x", 4);
  lru.set("b", "x", 4);
  lru.set("c", "x", 4);
  assert.equal(lru.has("a"), false);
  assert.deepEqual([lru.has("b"), lru.has("c")], [true, true]);
  // Setting a key again replaces its size rather than adding to it.
  lru.set("c", "y", 7);
  assert.deepEqual([lru.has("b"), lru.peek("c")], [false, "y"]);
  lru.set("huge", "x", 11);
  assert.equal(lru.has("huge"), false);
  assert.equal(lru.peek("c"), "y");
  lru.delete("c");
  assert.equal(lru.size, 0);
});

function countingHighlighter() {
  const calls: string[] = [];
  return {
    calls,
    highlight(code: string, lang: string): string | null {
      calls.push(`${lang}:${code}`);
      return lang === "nope" ? null : `<span class="hl">${code.replace(/</g, "&lt;")}</span>`;
    },
  };
}

test("code is coloured once per language and text", () => {
  const h = countingHighlighter();
  assert.equal(highlightCached(h, "let a = 1", "js-test"), '<span class="hl">let a = 1</span>');
  assert.equal(highlightCached(h, "let a = 1", "js-test"), '<span class="hl">let a = 1</span>');
  highlightCached(h, "let a = 1", "ts-test");
  assert.equal(highlightCached(h, "x", "nope"), null);
  assert.equal(highlightCached(h, "x", "nope"), null);
  assert.deepEqual(h.calls, ["js-test:let a = 1", "ts-test:let a = 1", "nope:x"]);
});

test("a streaming reply does not colour its closed code blocks again on each delta", () => {
  const h = countingHighlighter();
  setHighlighter(h);
  const reply = "```stream-a\nconst done = true;\n```\n\nNow the second block:\n\n```stream-b\nlet x";
  for (let end = 40; end <= reply.length; end += 5) renderMarkdown(reply.slice(0, end));
  renderMarkdown(reply);
  const closed = h.calls.filter((c) => c === "stream-a:const done = true;\n");
  assert.equal(closed.length, 1);
  assert.match(renderMarkdown(reply), /data-lit="1"><span class="hl">const done = true;/);
});

test("a code block still open is coloured but not remembered", () => {
  const h = countingHighlighter();
  setHighlighter(h);
  const html = renderMarkdown("Look:\n\n```open-a\nlet x = 1\nlet y");
  assert.match(html, /data-lit="1"><span class="hl">let x = 1\nlet y/);
  assert.deepEqual(h.calls, ["open-a:let x = 1\nlet y"]);
  // Not in the cache: asking for the same code colours it again.
  highlightCached(h, "let x = 1\nlet y", "open-a");
  assert.equal(h.calls.length, 2);
});

test("closed blocks in lists and quotes, and ~~~ fences, are still remembered", () => {
  const h = countingHighlighter();
  setHighlighter(h);
  const reply = "- item\n\n  ```keep-a\n  one\n  ```\n\n> ```keep-b\n> two\n> ```\n\n~~~~keep-c\nthree\n~~~~~\n";
  renderMarkdown(reply);
  renderMarkdown(reply);
  assert.deepEqual(h.calls, ["keep-a:one\n", "keep-b:two\n", "keep-c:three\n"]);
});

test("a fence closed by a shorter or different marker is still open", () => {
  const h = countingHighlighter();
  setHighlighter(h);
  renderMarkdown("````open-b\ncode\n```");
  renderMarkdown("````open-b\ncode\n```");
  assert.equal(h.calls.filter((c) => c.startsWith("open-b:")).length, 2);
});

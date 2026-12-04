import { test } from "node:test";
import assert from "node:assert/strict";
import { renderMarkdown, renderRoomMarkdown } from "../src/markdown";

test("raw HTML in a reply is shown as text, not run", () => {
  const html = renderMarkdown('<img src=x onerror="alert(1)"> <script>alert(2)</script>');
  assert.doesNotMatch(html, /<img|<script/);
});

test("script links are not made clickable", () => {
  const html = renderMarkdown("[click](javascript:alert(1)) and [ok](https://example.com)");
  assert.doesNotMatch(html, /href="javascript:/i);
  assert.match(html, /href="https:\/\/example\.com"/);
});

test("fenced code keeps its text", () => {
  const html = renderMarkdown("```python\nprint('<b>')\n```");
  assert.match(html, /print/);
  assert.doesNotMatch(html, /<b>/);
});

test("group chat links keep their address out of href, so only the guarded click opens them", () => {
  const html = renderRoomMarkdown("[ok](https://example.com/a) and http://192.168.1.1/x");
  assert.doesNotMatch(html, / href="http/);
  assert.match(html, /href="#"/);
  assert.match(html, /data-href="https:\/\/example\.com\/a"/);
  assert.match(html, /data-href="http:\/\/192\.168\.1\.1\/x"/);
});

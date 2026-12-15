import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { previewPath, languageOf, MARKDOWN, tableRows } from "../src/fileText";

test("recognizes Markdown variants and source languages without using object properties", () => {
  assert.ok(MARKDOWN.test("docs/A.MKD"));
  assert.equal(languageOf("dir/a.mdX"), "markdown");
  assert.equal(languageOf("a.constructor"), "text");
  assert.equal(languageOf("a.jsonl"), "json");
  assert.equal(languageOf("a.ts"), "typescript");
});

test("a table respects quoting, line breaks and trailing empty cells, without interpreting formulae", () => {
  assert.deepEqual(tableRows("a.CSV", '\uFEFFname,comment,x\r\n"a,b","line\n""two""",\r\n', false),
    [["name", "comment", "x"], ["a,b", 'line\n"two"', ""]]);
  assert.deepEqual(tableRows("out.tsv", "one\ttwo\r=1+2\t", false), [["one", "two"], ["=1+2", ""]]);
});

test("partial, ambiguous and overly large tables fall back to source", () => {
  for (const text of ["", "one", 'a,"b', '"a"b,c', "a,b\nc", "a,".repeat(33), "a,b\n".repeat(501), "a," + "b".repeat(4097)]) {
    assert.equal(tableRows("a.csv", text, false), null);
  }
  assert.equal(tableRows("a.csv", "a,b", true), null);
  assert.equal(tableRows("a.txt", "a,b", false), null);
});

test("chat documents use a bounded dialog with an independently scrolling body", () => {
  const viewer = readFileSync("src/DocumentViewer.tsx", "utf8");
  const css = readFileSync("src/style.css", "utf8");
  assert.match(viewer, /tl-modal tl-document/);
  assert.match(css, /\.tl-modal\.tl-document\s*\{[^}]*width:\s*min\(\d+px,[^}]*max-height:\s*min\(/);
  assert.match(css, /\.tl-document-scroll\s*\{[^}]*overflow:\s*auto;[^}]*overscroll-behavior:\s*contain;/);
});

test("text and media previews share the fullscreen control, with room to grow beyond the dialog limits", () => {
  for (const file of ["DocumentViewer", "VisualViewer"]) {
    const source = readFileSync(`src/${file}.tsx`, "utf8");
    assert.match(source, /usePreviewWindow\(close(?:, docked)?\)/);
    assert.match(source, /<PreviewBar .*expanded=\{expanded\} toggle=\{toggle\}/);
  }
  const css = readFileSync("src/style.css", "utf8");
  assert.match(css, /\.tl-modal\.tl-document-expanded\s*\{[^}]*width: 100%;[^}]*height: 100%;[^}]*max-height: none;/);
  assert.match(css, /\.tl-chat\.tl-files-expanded\s*\{[^}]*position: fixed;/);
});

test("host preview targets are local HTML paths or local file URIs", () => {
  assert.equal(previewPath("file:///tmp/Test%20page.XHTML"), "/tmp/Test page.XHTML");
  assert.equal(previewPath("./story.htm"), "./story.htm");
  for (const value of [null, 123, "/dir/page.js", "//example.org/x.html", "file://elsewhere/x.html",
    "javascript:x.html", "https://example.org/r.html", "file:///invalid%00.html", "file:///bad%ZZ.html"]) {
    assert.equal(previewPath(value), null);
  }
});

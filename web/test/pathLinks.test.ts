import { test } from "node:test";
import assert from "node:assert/strict";
import { folderTarget, isPathTarget, looksLikePath, pathAction, splitPaths } from "../src/pathLinks";
import { renderMarkdown } from "../src/markdown";

test("in code a path is taken at its word; in running text it needs a folder and a file type", () => {
  for (const path of ["src/app.ts", "/etc/hosts", "~/notes", "./run", "a/b/c", "build/out/", "README.md", "file:///tmp/x"]) {
    assert.equal(looksLikePath(path, true), true, path);
  }
  for (const path of ["owner/repo", "and/or", "ab", "example.com/page", "https://example.com/a.md", "a//b.md", "a b\tc/d.md"]) {
    assert.equal(looksLikePath(path, true), false, path);
  }
  assert.equal(looksLikePath("src/app.ts", false), true);
  assert.equal(looksLikePath("/var/log/app.log", false), true);
  assert.equal(looksLikePath("a/b/c", false), false);
  assert.equal(looksLikePath("README.md", false), false);
});

test("running text keeps the punctuation after a path out of it", () => {
  assert.deepEqual(splitPaths("See src/app.ts, then /tmp/out.log."), [
    { text: "See " },
    { text: "src/app.ts", path: "src/app.ts" },
    { text: ", then " },
    { text: "/tmp/out.log", path: "/tmp/out.log" },
    { text: "." },
  ]);
  assert.deepEqual(splitPaths("either/or and owner/repo"), [{ text: "either/or and owner/repo" }]);
});

test("a link to a plain path opens the file, a link to an address stays one", () => {
  assert.equal(isPathTarget("docs/guide.md"), true);
  assert.equal(isPathTarget("https://example.com/a.md"), false);
  assert.equal(isPathTarget("#section"), false);
  assert.equal(isPathTarget("//cdn.example.com/x.js"), false);
});

test("paths become links in a finished chat reply only", () => {
  const text = "Wrote `out/report.pdf` and src/app.ts. See [the guide](docs/guide.md) and https://example.com/a.md.\n\n```\ncat src/app.ts\n```";
  const html = renderMarkdown(text, false, true);
  assert.match(html, /<a class="tl-path" href="#" data-path="out\/report.pdf"><code>out\/report.pdf<\/code><\/a>/);
  assert.match(html, /<a class="tl-path" href="#" data-path="src\/app.ts">src\/app.ts<\/a>\./);
  assert.match(html, /<a class="tl-path" href="#" data-path="docs\/guide.md">the guide<\/a>/);
  assert.match(html, /href="https:\/\/example\.com\/a\.md"/);
  // A code block is left as written.
  assert.match(html, /<pre[^>]*>[\s\S]*cat src\/app.ts/);
  assert.equal((html.match(/tl-path/g) ?? []).length, 3);
  assert.doesNotMatch(renderMarkdown(text), /tl-path/);
  assert.doesNotMatch(renderMarkdown(text, true, false), /tl-path/);
});

test("a path's name is escaped where it is written into the page", () => {
  const html = renderMarkdown('`src/"q".ts`', false, true);
  assert.doesNotMatch(html, /data-path="src\/"q"/);
});

test("what a click does follows Hermes's answer", () => {
  assert.equal(pathAction({ status: 200, size: 4 }, "out/chart.png"), "image");
  assert.equal(pathAction({ status: 200 }, "out/report.pdf"), "pdf");
  assert.equal(pathAction({ status: 200 }, "out/clip.MP4"), "media");
  assert.equal(pathAction({ status: 200 }, "out/voice.ogg"), "media");
  for (const name of ["note.md", "spec.MARKDOWN", "guide.mdx", "data.csv", "test.tsv", "notes.txt", "api.json", "a.py", "app.log", "README"]) {
    assert.equal(pathAction({ status: 200 }, `out/${name}`), "document");
  }
  assert.equal(pathAction({ status: 200 }, "out/a.md.exe"), "download");
  assert.equal(pathAction({ status: 200 }, "out/data.zip"), "download");
  assert.equal(pathAction({ status: 400 }, "src"), "folder");
  assert.equal(pathAction({ status: 404 }, "nope.md"), "missing");
  assert.equal(pathAction({ status: 403 }, "/etc/shadow"), "refused");
});

test("a folder the Files tab opens is an absolute path on the host", () => {
  assert.equal(folderTarget("/srv/app/src/"), "/srv/app/src");
  assert.equal(folderTarget("src/../lib", "/srv/app"), "/srv/app/lib");
  assert.equal(folderTarget("./build", "/srv/app"), "/srv/app/build");
  assert.equal(folderTarget("file:///tmp/x"), "/tmp/x");
  assert.equal(folderTarget("src"), null);
  assert.equal(folderTarget("~/notes", "/srv/app"), null);
});

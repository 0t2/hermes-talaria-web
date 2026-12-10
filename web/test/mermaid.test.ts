import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mermaidUrl } from "../src/lazy";
import { renderMarkdown, renderRoomMarkdown } from "../src/markdown";

// ---- The fence rule (markdown.ts) -----------------------------------------------------------

test("a closed mermaid fence is a code block marked to be drawn, holding its source as text", () => {
  const html = renderMarkdown("Here:\n\n```mermaid\ngraph TD\n  A[\"<b>x</b>\"] --> B\n```\n");
  assert.match(html, /<div class="tl-code tl-mermaid" data-mermaid="1"><div class="tl-code-head"><span>mermaid<\/span>/);
  assert.match(html, /<button type="button" class="tl-copy" data-copy>/);
  // The source as text, uncoloured: highlight.js has no grammar for it and is not loaded for it.
  assert.match(html, /<pre><code class="hljs">graph TD\n {2}A\[&quot;&lt;b&gt;x&lt;\/b&gt;&quot;\] --&gt; B\n<\/code><\/pre>/);
  assert.doesNotMatch(html, /data-lang/);
});

test("the language is read whatever its case and whatever follows it", () => {
  assert.match(renderMarkdown("```Mermaid title\ngraph TD\nA-->B\n```"), /data-mermaid="1"/);
});

test("a mermaid fence still being written is not marked: half a diagram does not parse", () => {
  const html = renderMarkdown("```mermaid\ngraph TD\nA-->", true);
  assert.doesNotMatch(html, /data-mermaid/);
  assert.match(html, /class="tl-code/);
  // The same when a finished reply ends inside the fence.
  assert.doesNotMatch(renderMarkdown("```mermaid\ngraph TD\nA-->"), /data-mermaid/);
});

test("a streaming reply writes a closed diagram as the same block it will have once complete", () => {
  const text = "```mermaid\ngraph TD\nA-->B\n```\n\nmore";
  const block = /<div class="tl-code[\s\S]*?<\/pre><\/div>/;
  assert.equal(renderMarkdown(text, true).match(block)?.[0], renderMarkdown(text).match(block)?.[0]);
});

test("other code blocks are not marked", () => {
  assert.doesNotMatch(renderMarkdown("```js\nlet a = 1\n```"), /tl-mermaid|data-mermaid/);
  assert.doesNotMatch(renderMarkdown("```\ngraph TD\n```"), /tl-mermaid|data-mermaid/);
});

test("group chat text never draws a diagram", () => {
  assert.doesNotMatch(renderRoomMarkdown("```mermaid\ngraph TD\nA-->B\n```"), /data-mermaid/);
});

// ---- Where Mermaid is fetched from (lazy.ts) --------------------------------------------------

test("mermaid.js is fetched from beside app.js, with the stamp, and from a new address on a retry", () => {
  const base = "https://hermes.example.com/talaria/app.js?v=0123456789ab";
  assert.equal(mermaidUrl(base, "abcdef012345"), "https://hermes.example.com/talaria/mermaid/mermaid.js?v=abcdef012345");
  assert.equal(mermaidUrl(base, "abcdef012345", 0), "https://hermes.example.com/talaria/mermaid/mermaid.js?v=abcdef012345");
  assert.equal(mermaidUrl(base, "abcdef012345", 2), "https://hermes.example.com/talaria/mermaid/mermaid.js?v=abcdef012345&retry=2");
  assert.equal(mermaidUrl("http://talaria.localhost:9175/talaria/app.js", "s"), "http://talaria.localhost:9175/talaria/mermaid/mermaid.js?v=s");
});

// ---- The built site (build.mjs) -------------------------------------------------------------

const dir = "../site/mermaid";
const files = readdirSync(dir).filter((f) => !f.startsWith(".")).sort();
const app = readFileSync("../site/app.js", "utf8");

test("a diagram's own directives cannot loosen security or write into its stylesheet", () => {
  // Mermaid needs a page to draw, so this reads the settings: each key a directive must not change.
  const source = readFileSync("src/extras/mermaid.ts", "utf8");
  const secure = source.match(/secure: \[([^\]]*)\]/)?.[1] ?? "";
  for (const key of ["secure", "securityLevel", "dompurifyConfig", "themeCSS", "fontFamily", "suppressErrorRendering"]) {
    assert.ok(secure.includes(`"${key}"`), `${key} is not in the secure list`);
  }
  assert.match(source, /securityLevel: "strict"/);
});

test("site/mermaid/ holds the entry and its chunks, and nothing else", () => {
  assert.ok(files.includes("mermaid.js"));
  for (const f of files) assert.match(f, /^(?:mermaid|chunk-[A-Z0-9]+)\.js$/, f);
  assert.match(readFileSync(`${dir}/mermaid.js`, "utf8"), /export\s*\{[^}]*\brenderer\b/);
});

test("every chunk a file in site/mermaid/ imports is there", () => {
  let imports = 0;
  for (const f of files) {
    const code = readFileSync(`${dir}/${f}`, "utf8");
    const named = [...code.matchAll(/(?:\bfrom|\bimport\s*\(?)\s*["'`](\.[^"'`]+)["'`]/g)].map((m) => m[1]);
    for (const path of named) {
      assert.match(path, /^\.\/[^/]+\.js$/, `${f} imports ${path}`);
      assert.ok(existsSync(`${dir}/${path.slice(2)}`), `${f} imports ${path}, which is missing`);
      imports++;
    }
  }
  // The entry alone imports several chunks, statically and on demand.
  assert.ok(imports > files.length, `only ${imports} imports found`);
});

test("nothing in site/mermaid/ names the machine it was built on", () => {
  for (const f of files) assert.doesNotMatch(readFileSync(`${dir}/${f}`, "utf8"), /\/(?:Users|home|Volumes|private)\/|[A-Z]:\\\\/, f);
});

test("app.js carries the stamp of the mermaid/ beside it, and none of Mermaid", () => {
  // Same as build.mjs: every file's name and contents, in order.
  const hash = createHash("sha256");
  for (const f of files) hash.update(f).update("\0").update(readFileSync(`${dir}/${f}`)).update("\0");
  const stamp = hash.digest("hex").slice(0, 12);
  assert.ok(app.includes(`"${stamp}"`), "site/app.js: build after changing the source");
  assert.ok(app.includes("mermaid/mermaid.js"));
  // Strings of Mermaid's own code.
  assert.doesNotMatch(app, /flowchart-v2|sequenceDiagram|securityLevel/);
});

test("the licences in app.js list Mermaid and what it bundles, with their versions", () => {
  const version = (pkg: string) => JSON.parse(readFileSync(`node_modules/${pkg}/package.json`, "utf8")).version;
  for (const pkg of ["mermaid", "dompurify", "elkjs"]) {
    assert.ok(app.includes(`name:"${pkg}",version:"${version(pkg)}"`), pkg);
  }
  // A copy nested inside Mermaid is listed as its own package and version.
  if (existsSync("node_modules/mermaid/node_modules/katex/package.json")) {
    assert.ok(app.includes(`name:"katex",version:"${version("mermaid/node_modules/katex")}"`));
  }
});

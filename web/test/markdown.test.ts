import { test } from "node:test";
import assert from "node:assert/strict";
import { renderMarkdown, renderRoomMarkdown } from "../src/markdown";

test("standalone slash commands in chat are distinct from file links", () => {
  const sample = "`/restart` `/model` `/tmp` `/restart/log.txt` [file](/model)\n\n```\n/restart\n```";
  const html = renderMarkdown(sample, false, true);
  assert.deepEqual([...html.matchAll(/data-command="([^"]+)"/g)].map(m => m[1]), ["/restart", "/model"]);
  assert.deepEqual([...html.matchAll(/data-path="([^"]+)"/g)].map(m => m[1]), ["/tmp", "/restart/log.txt", "/model"]);
  assert.doesNotMatch(renderRoomMarkdown(sample), /tl-reply-command/);
  assert.doesNotMatch(renderMarkdown(sample), /tl-reply-command/);
});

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

// ---- Text that tries to become markup ---------------------------------------------------------
// A reply is set as innerHTML, so every case below must come out as text or as one of the few tags
// the renderer writes itself, with no attribute of the attacker's.

const WRITTEN_TAGS = new Set([
  "p", "br", "a", "span", "div", "pre", "code", "button", "details", "summary", "b", "strong", "em", "input",
  "ul", "ol", "li", "blockquote", "kbd", "mark", "sub", "sup", "i", "u", "s", "del",
]);

/** Every real tag in `html` (escaped text has no `<`), as its name and its attributes. */
function tagsOf(html: string): { name: string; attrs: string }[] {
  return [...html.matchAll(/<\/?([a-zA-Z][\w-]*)([^<>]*)>/g)].map((m) => ({ name: m[1].toLowerCase(), attrs: m[2] }));
}

function assertInert(html: string, source: string) {
  // Nothing left over that the tag pattern did not account for: a stray `<` would be markup.
  assert.equal(html.replace(/<\/?[a-zA-Z][\w-]*[^<>]*>/g, "").includes("<"), false, `stray "<" for ${source}`);
  for (const tag of tagsOf(html)) {
    assert.ok(WRITTEN_TAGS.has(tag.name), `<${tag.name}> written for ${source}`);
    // Attribute values are quoted and hold no raw quote, so the attributes are exactly the ones written.
    assert.match(tag.attrs, /^(?:\s+[\w-]+(?:="[^"]*")?)*\s*\/?$/, `attributes of <${tag.name}> for ${source}`);
    for (const [, name, value = ""] of tag.attrs.matchAll(/\s+([\w-]+)(?:="([^"]*)")?/g)) {
      assert.doesNotMatch(name, /^on/i, `event handler on <${tag.name}> for ${source}`);
      if (name === "href" || name === "src") assert.doesNotMatch(value, /^\s*(?:javascript|vbscript|data):/i, `script address on <${tag.name}> for ${source}`);
    }
  }
}

const HOSTILE: Record<string, string> = {
  "a quote in a link address": '[a](https://x.example/"onmouseover="alert(1))',
  "a quote in an angle-bracket address": '[a](<https://x.example/" onmouseover="alert(1)>)',
  "a quote in a link title": '[a](https://x.example "t\\" onmouseover=\\"alert(1)")',
  "a quote in an autolink": '<https://ok.example/"><img src=x onerror=alert(1)>',
  "an image inside a fold's summary": "<details>\n<summary><img src=x onerror=alert(1)></summary>\n<script>alert(1)</script>\n</details>",
  "an open fold with attributes": '<details open onclick="alert(1)">\n<summary>s</summary>\nbody\n</details>',
  "a MEDIA path that closes its attribute": 'MEDIA:/x"><img src=x onerror=alert(1)>',
  "a preview file that closes its attribute": "::preview{file=\"/a/b'><img src=x onerror=alert(1)>.html\"}",
  "a fence language with a quote": '```js" onmouseover="alert(1)\ncode\n```',
  "a fence language with a tag": '```"><img src=x onerror=alert(1)>\ncode\n```',
  "code that is markup": "```html\n</code></pre><script>alert(1)</script>\n```",
  "a diagram that is markup": "```mermaid\ngraph TD\n</code></pre><script>alert(1)</script>\n```",
  "script links": "[x](javascript:alert(1)) [z](JaVaScRiPt:alert(1)) [v](vbscript:alert(1)) <javascript:alert(1)>",
  "data links": "[y](data:text/html,<script>alert(1)</script>) [w](data:text/html;base64,PHNjcmlwdD4=)",
  "an allowed tag with an attribute": '<b onclick="alert(1)">x</b> <i style="x">y</i>',
  "a line break with an attribute": 'a<br onload="alert(1)">b',
  "an image's alt and address": '![alt"><img src=x onerror=alert(1)>](https://x.example/a.png"onerror="alert(1))',
  "a formula that closes its attribute": '$x"><img src=x onerror=alert(1)>y$',
  "a task item with markup": '- [x] <img src=x onerror=alert(1)>',
};

for (const [name, source] of Object.entries(HOSTILE)) {
  test(`stays inert: ${name}`, () => {
    assertInert(renderMarkdown(source), source);
    assertInert(renderRoomMarkdown(source), source);
  });
}

test("a quote cannot leave the attribute it was written into", () => {
  assert.match(renderMarkdown('[a](https://x.example "t\\" onmouseover=\\"alert(1)")'), /title="t&quot; onmouseover=&quot;alert\(1\)"/);
  assert.match(renderMarkdown('MEDIA:/x"><img src=x onerror=alert(1)>'), /data-path="\/x&quot;&gt;&lt;img"/);
  assert.match(renderMarkdown('```js" onmouseover="alert(1)\ncode\n```'), /data-lang="js&quot;"/);
  assert.match(renderMarkdown('$x"><img>y$'), /data-tex="x&quot;&gt;&lt;img&gt;y"/);
});

test("a fold's summary and body are rendered as Markdown, never as HTML", () => {
  const html = renderMarkdown("<details>\n<summary><img src=x onerror=alert(1)></summary>\n<script>alert(1)</script>\n</details>");
  assert.match(html, /<summary>&lt;img src=x onerror=alert\(1\)&gt;<\/summary>/);
  assert.match(html, /&lt;script&gt;/);
});

test("script and data links stay text", () => {
  const html = renderMarkdown("[x](javascript:alert(1)) [y](data:text/html,<script>alert(1)</script>) [z](JaVaScRiPt:alert(1))");
  assert.doesNotMatch(html, /<a /);
});

test("the small inline tags pass only without attributes", () => {
  const html = renderMarkdown('<b onclick="alert(1)">x</b> <b>ok</b> a<br onload="alert(1)">b<br/>c');
  assert.match(html, /&lt;b onclick=&quot;alert\(1\)&quot;&gt;/);
  assert.match(html, /<b>ok<\/b>/);
  assert.match(html, /&lt;br onload=&quot;alert\(1\)&quot;&gt;/);
  assert.match(html, /b<br>c/);
});

test("an image is shown as its alt text and address, both escaped, and never loaded", () => {
  const html = renderMarkdown('![alt"><img src=x onerror=alert(1)>](https://x.example/a.png)');
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /\[alt&quot;&gt;&lt;img src=x onerror=alert\(1\)&gt;\] https:\/\/x\.example\/a\.png/);
});

test("folds nested past a limit are shown as text instead of being rendered ever deeper", () => {
  const deep = 3000;
  const source = `${"<details>\n".repeat(deep)}inside\n${"</details>\n".repeat(deep)}`;
  const html = renderMarkdown(source);
  const folds = html.split("<details").length - 1;
  assert.ok(folds >= 2 && folds <= 32, `rendered ${folds} folds`);
  // What was not rendered is still there to read, escaped.
  assert.ok(html.includes("&lt;details&gt;"));
  assert.ok(html.includes("inside"));
  // Ordinary nesting is untouched.
  assert.equal(renderMarkdown("<details>\n<summary>a</summary>\n<details>\nb\n</details>\n</details>").split("<details").length - 1, 2);
});


test("a long open fence is plain during streaming and uses the normal renderer at completion", () => {
  const open = "```javascript\n" + "let a = '<tag>';\n".repeat(300);
  const live = renderMarkdown(open, true);
  assert.doesNotMatch(live, /data-lang|data-lit|<tag>/);
  assert.match(live, /&lt;tag&gt;/);
  assert.match(renderMarkdown(open), /data-lang="javascript"/);
  const closed = open + "```";
  assert.equal(renderMarkdown(closed, true), renderMarkdown(closed));
});

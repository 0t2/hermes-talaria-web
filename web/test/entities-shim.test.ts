// The browser build swaps the `entities` package for src/entities-shim.ts, which asks a <textarea>
// to decode. Node has no DOM, so here the "browser" is the real package's legacy decoder,
// decodeHTML, which follows the HTML spec's character reference rules for text.
//
// Covered: the shim's own logic (which strings it hands on, how its strict decoder rejects a
// reference decoded only in part, its cache and the cache's limit) gives the same answers as the
// real decodeHTML and decodeHTMLStrict that markdown-it is written against.
// Not covered: that a real browser's <textarea> decodes exactly as entities' decodeHTML does.
// That is what the HTML spec asks of both, but only a test in a browser would show it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeHTML, decodeHTMLStrict } from "entities";
import { CACHE_LIMIT, createDecoders } from "../src/entities-shim";

// Shapes markdown-it hands over: named and numeric, known and not, legacy prefixes without a `;`.
const INPUTS = [
  "&amp;",
  "&AMP;",
  "&lt;",
  "&gt;",
  "&quot;",
  "&nbsp;",
  "&copy;",
  "&notit;",
  "&not;",
  "&notin;",
  "&semi;",
  "&foo;",
  "&ampx;",
  "&ltx;",
  "&copyx;",
  "&NotEqualTilde;",
  "&Aacute;",
  "&aacute;",
  "&AAcute;",
  "&#65;",
  "&#x41;",
  "&#X41;",
  "&#12a;",
  "&#59;",
  "&#59x;",
  "&#0;",
  "&#x110000;",
  "&#128;",
  "&#;",
  "&#x;",
  "&x;",
  // Not one reference: handed back untouched by both.
  "&amp",
  "amp;",
  "&amp; &lt;",
  "plain",
  "",
];

test("the shim decodes as the real entities package does", () => {
  const shim = createDecoders(decodeHTML);
  for (const input of INPUTS) {
    // Strings that are not a single reference never reach markdown-it's decoders in this shape,
    // and the shim leaves them alone; the real package would decode inside them.
    const single = /^&[a-z0-9#]{1,32};$/i.test(input);
    assert.equal(shim.decodeHTML(input), single ? decodeHTML(input) : input, `decodeHTML(${JSON.stringify(input)})`);
    assert.equal(
      shim.decodeHTMLStrict(input),
      single ? decodeHTMLStrict(input) : input,
      `decodeHTMLStrict(${JSON.stringify(input)})`,
    );
  }
});

test("each reference is asked of the browser once, and the cache starts over when full", () => {
  const asked: string[] = [];
  const shim = createDecoders((ref) => {
    asked.push(ref);
    return decodeHTML(ref);
  });
  shim.decodeHTML("&amp;");
  shim.decodeHTMLStrict("&amp;");
  assert.deepEqual(asked, ["&amp;"]);

  for (let i = 1; i < CACHE_LIMIT; i++) shim.decodeHTML(`&made${i};`);
  assert.equal(shim.cacheSize(), CACHE_LIMIT);
  shim.decodeHTML("&onemore;");
  assert.equal(shim.cacheSize(), 1);
  // Still right after starting over.
  assert.equal(shim.decodeHTML("&amp;"), "&");
});

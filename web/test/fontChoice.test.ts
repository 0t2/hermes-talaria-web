import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  cssString,
  DEFAULT_FONT,
  FONT_KEY,
  fontChoice,
  fontFamilyValue,
  fontName,
  fontStyle,
  googleFamilyOf,
  googleFontsUrl,
  onFontChoice,
  readFontChoice,
  setFontChoice,
} from "../src/fontChoice";
import { googleFontLink } from "../src/googleFont";

const css = readFileSync("src/style.css", "utf8");

test("a font name is letters of any script, digits, spaces, hyphens, apostrophes and periods", () => {
  assert.equal(fontName("Inter"), "Inter");
  assert.equal(fontName("  LXGW WenKai TC  "), "LXGW WenKai TC");
  assert.equal(fontName("Noto  Serif   TC"), "Noto Serif TC");
  assert.equal(fontName("Source Han Sans-VF"), "Source Han Sans-VF");
  assert.equal(fontName("Hoefler's Text No. 2"), "Hoefler's Text No. 2");
  assert.equal(fontName("霞鶩文楷"), "霞鶩文楷");
  assert.equal(fontName("ヒラギノ明朝 ProN"), "ヒラギノ明朝 ProN");
  assert.equal(fontName("Café Über"), "Café Über");
  assert.equal(fontName("a".repeat(64)), "a".repeat(64));
});

test("anything that could end a CSS string or an address is refused", () => {
  for (const bad of [
    "",
    "   ",
    "a".repeat(65),
    'Inter"; color: red',
    'Inter", serif',
    "Inter; }",
    "Inter, Arial",
    "Inter\\",
    "Inter\nArial",
    "Inter\tArial",
    "url(https://example.com/a.woff2)",
    "https://example.com",
    "Inter:wght@900",
    "Inter&family=Roboto",
    "Inter?x=1",
    "Inter#x",
    "Inter/Arial",
    "Inter+Tight",
    "Inter%20Tight",
    "<style>",
    "{Inter}",
    "Inter(1)",
    "Inter`",
    "Inter’s",
    "...",
    "- -",
  ]) {
    assert.equal(fontName(bad), null, JSON.stringify(bad));
  }
  for (const notText of [null, undefined, 3, true, {}, ["Inter"]]) assert.equal(fontName(notText), null);
});

test("a name is always written to CSS as a quoted string", () => {
  assert.equal(cssString("Inter"), '"Inter"');
  assert.equal(cssString("Hoefler's Text"), '"Hoefler\'s Text"');
  // Names are checked before they get here; a quote or backslash would still be escaped.
  assert.equal(cssString('a"b\\c'), '"a\\"b\\\\c"');
});

test("the family list always ends in the system's fonts", () => {
  assert.equal(fontFamilyValue(DEFAULT_FONT), "var(--tl-font-system)");
  assert.equal(fontFamilyValue({ ...DEFAULT_FONT, face: "serif" }), "var(--tl-font-serif), var(--tl-font-system)");
  assert.equal(fontFamilyValue({ ...DEFAULT_FONT, face: "mono" }), "var(--tl-font-mono), var(--tl-font-system)");
  assert.equal(fontFamilyValue({ ...DEFAULT_FONT, face: "custom", custom: "LXGW WenKai" }), '"LXGW WenKai", var(--tl-font-system)');
  // "Custom" before a name is given is the system's fonts.
  assert.equal(fontFamilyValue({ ...DEFAULT_FONT, face: "custom" }), "var(--tl-font-system)");
  // A name kept from before does not apply while another face is picked.
  assert.equal(fontFamilyValue({ ...DEFAULT_FONT, face: "system", custom: "Inter" }), "var(--tl-font-system)");
  assert.deepEqual(fontStyle({ ...DEFAULT_FONT, face: "serif" }), { "--tl-font": "var(--tl-font-serif), var(--tl-font-system)" });
});

test("a Google family comes first, and only while the switch is on", () => {
  const picked = { ...DEFAULT_FONT, face: "serif" as const, googleFamily: "Noto Serif TC" };
  assert.equal(googleFamilyOf(picked), null);
  assert.equal(fontFamilyValue(picked), "var(--tl-font-serif), var(--tl-font-system)");
  assert.equal(googleFamilyOf({ ...picked, google: true }), "Noto Serif TC");
  assert.equal(fontFamilyValue({ ...picked, google: true }), '"Noto Serif TC", var(--tl-font-serif), var(--tl-font-system)');
  // On, with no family named: nothing is asked of Google.
  assert.equal(googleFamilyOf({ ...DEFAULT_FONT, google: true }), null);
});

test("the one address asked of Google is the family's stylesheet, with the name encoded", () => {
  assert.equal(googleFontsUrl("Inter"), "https://fonts.googleapis.com/css2?family=Inter:wght@400;500&display=swap");
  assert.equal(googleFontsUrl("Noto Serif TC"), "https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@400;500&display=swap");
  assert.equal(googleFontsUrl("LXGW WenKai TC"), "https://fonts.googleapis.com/css2?family=LXGW+WenKai+TC:wght@400;500&display=swap");
  assert.equal(googleFontsUrl("霞鶩"), "https://fonts.googleapis.com/css2?family=%E9%9C%9E%E9%B6%A9:wght@400;500&display=swap");
  // Whatever name passes the check, the address stays on Google's host with one family in it.
  for (const name of ["Hoefler's Text No. 2", "Source Han Sans-VF", "Café Über"]) {
    const url = new URL(googleFontsUrl(fontName(name)!));
    assert.equal(url.origin, "https://fonts.googleapis.com");
    assert.equal(url.pathname, "/css2");
    assert.deepEqual([...url.searchParams.keys()], ["family", "display"]);
    assert.equal(url.searchParams.get("family"), `${name}:wght@400;500`);
  }
});

test("the link sends no referrer and no credentials", () => {
  assert.deepEqual(googleFontLink("Noto Serif TC"), {
    id: "tl-google-font",
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@400;500&display=swap",
    referrerPolicy: "no-referrer",
    crossOrigin: "anonymous",
  });
});

test("a stored choice is read back, and a bad part of it is ignored", () => {
  assert.deepEqual(readFontChoice(null), DEFAULT_FONT);
  assert.deepEqual(readFontChoice(""), DEFAULT_FONT);
  assert.deepEqual(readFontChoice("serif"), DEFAULT_FONT);
  assert.deepEqual(readFontChoice("[1]"), DEFAULT_FONT);
  assert.deepEqual(readFontChoice("null"), DEFAULT_FONT);
  assert.deepEqual(readFontChoice('{"face":"serif"}'), { ...DEFAULT_FONT, face: "serif" });
  assert.deepEqual(readFontChoice('{"face":"rounded"}'), DEFAULT_FONT);
  assert.deepEqual(readFontChoice('{"face":"custom","custom":" Inter "}'), { ...DEFAULT_FONT, face: "custom", custom: "Inter" });
  // A name that is not allowed is dropped, and the page draws in the system's fonts.
  const broken = readFontChoice(JSON.stringify({ face: "custom", custom: 'x"; } body { display: none', google: true, googleFamily: "Inter&family=Roboto" }));
  assert.deepEqual(broken, { face: "custom", custom: "", google: true, googleFamily: "" });
  assert.equal(fontFamilyValue(broken), "var(--tl-font-system)");
  assert.equal(googleFamilyOf(broken), null);
  // Google is on only for `true` itself.
  for (const on of ['"true"', "1", '"yes"', "{}"]) assert.equal(readFontChoice(`{"google":${on},"googleFamily":"Inter"}`).google, false);
  assert.deepEqual(readFontChoice('{"google":true,"googleFamily":"Inter"}'), { ...DEFAULT_FONT, google: true, googleFamily: "Inter" });
});

test("the choice is kept in this browser, the default leaves nothing stored, and a bad name is never written", () => {
  window.localStorage.removeItem(FONT_KEY);
  assert.deepEqual(fontChoice(), DEFAULT_FONT);
  let told = 0;
  const off = onFontChoice(() => told++);
  setFontChoice({ ...DEFAULT_FONT, face: "serif" });
  assert.equal(told, 1);
  assert.deepEqual(fontChoice(), { ...DEFAULT_FONT, face: "serif" });
  setFontChoice({ face: "custom", custom: "Inter, Arial", google: true, googleFamily: "Noto Serif TC" });
  assert.deepEqual(JSON.parse(window.localStorage.getItem(FONT_KEY)!), { face: "custom", custom: "", google: true, googleFamily: "Noto Serif TC" });
  setFontChoice(DEFAULT_FONT);
  assert.equal(window.localStorage.getItem(FONT_KEY), null);
  off();
  setFontChoice({ ...DEFAULT_FONT, face: "mono" });
  assert.equal(told, 3);
  // What another tab, or an older version, may have left there.
  window.localStorage.setItem(FONT_KEY, "{not json");
  assert.deepEqual(fontChoice(), DEFAULT_FONT);
  window.localStorage.removeItem(FONT_KEY);
});

test("the style sheet sets no family of its own: text is --tl-font, code is --tl-font-mono", () => {
  for (const name of ["--tl-font-system", "--tl-font-serif", "--tl-font-mono", "--tl-font"]) {
    assert.ok(new RegExp(`^\\s*${name}: `, "m").test(css), `${name} is defined`);
  }
  assert.ok(/^\s*--tl-font: var\(--tl-font-system\);$/m.test(css), "the default font is the system's");
  for (const [, value] of css.matchAll(/^\s*font-family: ([^;]+);$/gm)) {
    assert.ok(["var(--tl-font)", "var(--tl-font-mono)", "inherit"].includes(value), `font-family: ${value}`);
  }
  for (const [, value] of css.matchAll(/^\s*font: ([^;]+);$/gm)) {
    assert.ok(value === "inherit" || value.endsWith(" var(--tl-font-mono)"), `font: ${value}`);
  }
  // Nothing in the style sheet reaches another site.
  assert.equal(/url\(\s*["']?(https?:)?\/\//.test(css), false);
  assert.equal(/@import/.test(css), false);
});

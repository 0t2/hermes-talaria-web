import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_FONT, fontFamilyValue, fontName, googleFamilyOf, readFontChoice, type FontChoice } from "../src/fontChoice";
import {
  applyFontPick,
  cleanFontNames,
  DEVICE_CANDIDATES,
  deviceFontsFor,
  devicePick,
  fontPickOf,
  GOOGLE_FAMILIES,
  googleGroups,
  googlePick,
  isGooglePick,
  ownScriptFirst,
  PICK_GOOGLE_OTHER,
  PICK_OTHER,
  presentFonts,
  scriptOf,
} from "../src/fontList";

const choice = (parts: Partial<FontChoice>): FontChoice => ({ ...DEFAULT_FONT, ...parts });

test("every listed name is one the page would take as typed, and is listed once", () => {
  for (const list of [DEVICE_CANDIDATES, GOOGLE_FAMILIES]) {
    const names = list.map((f) => f.name);
    for (const name of names) assert.equal(fontName(name), name, name);
    assert.equal(new Set(names).size, names.length);
  }
});

test("the lists cover Chinese, Japanese and Korean beside Latin", () => {
  for (const list of [DEVICE_CANDIDATES, GOOGLE_FAMILIES]) {
    for (const script of ["latin", "zh-Hant", "zh-Hans", "ja", "ko"]) assert.ok(list.some((f) => f.script === script), script);
  }
  for (const name of ["PingFang TC", "Microsoft JhengHei", "Noto Sans CJK TC", "Hiragino Sans"]) assert.ok(DEVICE_CANDIDATES.some((f) => f.name === name), name);
  for (const name of ["Noto Sans TC", "Noto Sans SC", "Noto Sans JP", "Noto Sans KR", "Noto Serif TC", "LXGW WenKai TC"]) assert.ok(GOOGLE_FAMILIES.some((f) => f.name === name), name);
});

test("showing the menu asks no other site for anything", () => {
  const source = readFileSync("src/fontList.ts", "utf8");
  assert.doesNotMatch(source, /fetch\(|XMLHttpRequest|https?:\/\/|import\(/);
});

// A device with Georgia, and with Menlo as its monospace. Widths are made up: one per first family.
const widths: Record<string, number> = { monospace: 900, "sans-serif": 700, serif: 720, '"Georgia"': 760, '"Menlo"': 900 };
const measure = (families: string) => {
  const [first, generic] = families.split(", ");
  return widths[first] ?? widths[generic ?? first];
};

test("a font is found when it changes the width of a line, and only then", () => {
  assert.deepEqual(presentFonts(["Georgia", "Calibri", "Menlo", "Segoe UI"], measure), ["Georgia", "Menlo"]);
  assert.deepEqual(presentFonts([], measure), []);
});

test("a font that is the device's own monospace is still found", () => {
  // In front of monospace Menlo changes nothing; in front of serif it does.
  assert.equal(measure('"Menlo", monospace'), measure("monospace"));
  assert.deepEqual(presentFonts(["Menlo"], measure), ["Menlo"]);
});

test("when a browser blurs its measurements nothing is reported, not everything", () => {
  let n = 0;
  const blurred = () => 700 + (n++ % 7);
  assert.deepEqual(presentFonts(["Georgia", "Calibri"], blurred), []);
});

test("the reader's own script comes first, then its sibling, then the rest as written", () => {
  assert.equal(scriptOf("zh-TW"), "zh-Hant");
  assert.equal(scriptOf("zh-CN"), "zh-Hans");
  assert.equal(scriptOf("ja"), "ja");
  assert.equal(scriptOf("ko"), "ko");
  assert.equal(scriptOf("pt-BR"), "latin");
  const list = [
    { name: "a", script: "latin" as const },
    { name: "b", script: "zh-Hans" as const },
    { name: "c", script: "ja" as const },
    { name: "d", script: "zh-Hant" as const },
  ];
  assert.deepEqual(ownScriptFirst(list, "zh-Hant").map((f) => f.name), ["d", "b", "a", "c"]);
  assert.deepEqual(ownScriptFirst(list, "latin").map((f) => f.name), ["a", "b", "c", "d"]);
  assert.deepEqual(deviceFontsFor("ja", ["Arial", "PingFang TC", "Hiragino Sans"]), ["Hiragino Sans", "Arial", "PingFang TC"]);
});

test("the Google families are grouped by language, every family in exactly one group", () => {
  const english = googleGroups("latin");
  assert.deepEqual(english.map((g) => g.label), ["", "中文", "日本語", "한국어"]);
  assert.deepEqual(googleGroups("ja").map((g) => g.label), ["日本語", "", "中文", "한국어"]);
  const taiwan = googleGroups("zh-Hant");
  assert.equal(taiwan[0].label, "中文");
  assert.equal(taiwan[0].families[0], "Noto Sans TC");
  assert.equal(googleGroups("zh-Hans")[0].families[0], "Noto Sans SC");
  assert.deepEqual(english.flatMap((g) => g.families).sort(), GOOGLE_FAMILIES.map((f) => f.name).sort());
});

test("a list from the browser is cleaned before it is offered", () => {
  assert.deepEqual(cleanFontNames(["Zapfino", "Arial", "Arial", ".SF NS", 'Bad"; name', "", 7, "  Avenir  Next "]), ["Arial", "Avenir Next", "Zapfino"]);
});

test("a stored choice shows as the right entry, including one made before the menu", () => {
  const device = ["Georgia", "PingFang TC"];
  assert.equal(fontPickOf(DEFAULT_FONT, device), "system");
  assert.equal(fontPickOf(choice({ face: "serif" }), device), "serif");
  assert.equal(fontPickOf(choice({ face: "mono" }), device), "mono");
  assert.equal(fontPickOf(choice({ face: "custom", custom: "Georgia" }), device), devicePick("Georgia"));
  // A typed name the menu does not list, or "Custom" with no name yet: the field.
  assert.equal(fontPickOf(choice({ face: "custom", custom: "Marker Felt" }), device), PICK_OTHER);
  assert.equal(fontPickOf(choice({ face: "custom" }), device), PICK_OTHER);
  // A Google family in front of any face, while the switch is on.
  assert.equal(fontPickOf(choice({ face: "serif", google: true, googleFamily: "Noto Serif TC" }), device), googlePick("Noto Serif TC"));
  assert.equal(fontPickOf(choice({ google: true, googleFamily: "Some Other Family" }), device), PICK_GOOGLE_OTHER);
  // Switch off: the family is remembered but not used, so the face is what shows.
  assert.equal(fontPickOf(choice({ face: "serif", google: false, googleFamily: "Noto Serif TC" }), device), "serif");
  assert.equal(fontPickOf(readFontChoice('{"face":"custom","custom":"Marker Felt","google":false,"googleFamily":""}'), []), PICK_OTHER);
});

test("picking an entry that is not from Google lets go of the Google family", () => {
  const on = choice({ face: "serif", custom: "Georgia", google: true, googleFamily: "Inter" });
  for (const face of ["system", "serif", "mono"] as const) {
    const next = applyFontPick(on, face)!;
    assert.deepEqual(next, { face, custom: "Georgia", google: true, googleFamily: "" });
    assert.equal(googleFamilyOf(next), null);
  }
  assert.deepEqual(applyFontPick(on, devicePick("PingFang TC")), { face: "custom", custom: "PingFang TC", google: true, googleFamily: "" });
  assert.deepEqual(applyFontPick(on, PICK_OTHER), { face: "custom", custom: "Georgia", google: true, googleFamily: "" });
  assert.equal(fontFamilyValue(applyFontPick(on, devicePick("PingFang TC"))!), '"PingFang TC", var(--tl-font-system)');
});

test("a Google entry is taken only while the switch is on, and never turns it on", () => {
  const off = choice({ face: "serif" });
  assert.equal(applyFontPick(off, googlePick("Inter")), null);
  assert.equal(applyFontPick(off, PICK_GOOGLE_OTHER), null);
  const on = choice({ face: "serif", google: true });
  assert.deepEqual(applyFontPick(on, googlePick("Noto Sans TC")), { face: "serif", custom: "", google: true, googleFamily: "Noto Sans TC" });
  // The field for another family changes nothing until a name is typed.
  assert.equal(applyFontPick(on, PICK_GOOGLE_OTHER), on);
  // No pick changes the switch.
  for (const pick of ["system", "serif", "mono", PICK_OTHER, PICK_GOOGLE_OTHER, devicePick("Arial"), googlePick("Inter"), "nonsense"]) {
    assert.equal(applyFontPick(off, pick)?.google ?? false, false, pick);
    assert.equal(applyFontPick(on, pick)!.google, true, pick);
  }
  assert.ok(isGooglePick(googlePick("Inter")) && isGooglePick(PICK_GOOGLE_OTHER) && !isGooglePick(devicePick("Inter")) && !isGooglePick(PICK_OTHER));
});

test("a pick that is not an entry, or carries a name that is not allowed, changes nothing", () => {
  const now = choice({ face: "mono", google: true });
  assert.equal(applyFontPick(now, "nonsense"), now);
  assert.equal(applyFontPick(now, 'device:Inter"; color: red'), now);
  assert.equal(applyFontPick(now, "google:Inter&family=Evil"), now);
  assert.equal(applyFontPick(now, "all-local"), now);
});

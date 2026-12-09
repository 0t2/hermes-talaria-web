import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BODY_PX, readTextSize, setTextSize, TEXT_SIZE_KEY, TEXT_SIZES, textScale, textSize, textSizeStyle } from "../src/textSize";

const css = readFileSync("src/style.css", "utf8");

test("a stored text size is read back, and anything else is the default", () => {
  assert.equal(readTextSize("small"), "small");
  assert.equal(readTextSize("large"), "large");
  assert.equal(readTextSize("default"), "default");
  assert.equal(readTextSize(null), "default");
  assert.equal(readTextSize(undefined), "default");
  assert.equal(readTextSize("huge"), "default");
  assert.equal(readTextSize(""), "default");
});

test("the choice is kept in this browser, and the default leaves nothing stored", () => {
  window.localStorage.removeItem(TEXT_SIZE_KEY);
  assert.equal(textSize(), "default");
  setTextSize("large");
  assert.equal(window.localStorage.getItem(TEXT_SIZE_KEY), "large");
  assert.equal(textSize(), "large");
  setTextSize("small");
  assert.equal(textSize(), "small");
  setTextSize("default");
  assert.equal(window.localStorage.getItem(TEXT_SIZE_KEY), null);
  assert.equal(textSize(), "default");
  // What another tab, or an older version, may have left there.
  window.localStorage.setItem(TEXT_SIZE_KEY, "enormous");
  assert.equal(textSize(), "default");
  window.localStorage.removeItem(TEXT_SIZE_KEY);
});

test("body text is 13, 14 and 15px, and large is the style sheet as written", () => {
  assert.deepEqual(TEXT_SIZES, ["small", "default", "large"]);
  assert.deepEqual(BODY_PX, { small: 13, default: 14, large: 15 });
  assert.equal(textScale("large"), 1);
  assert.equal(Math.round(15 * textScale("default") * 1000) / 1000, 14);
  assert.equal(Math.round(15 * textScale("small") * 1000) / 1000, 13);
  // Nothing offered is larger than the sizes the fixed heights in the style sheet were drawn for.
  for (const size of TEXT_SIZES) assert.ok(textScale(size) <= 1);
  assert.deepEqual(textSizeStyle("large"), { "--tl-text-scale": "1" });
  assert.equal(Number(textSizeStyle("small")["--tl-text-scale"]), 13 / 15);
});

test("the style sheet's own scale is the default choice", () => {
  const written = /--tl-text-scale: calc\((\d+) \/ (\d+)\);/.exec(css);
  assert.ok(written, "style.css sets --tl-text-scale on .tl-root");
  assert.equal(Number(written[1]) / Number(written[2]), textScale("default"));
});

test("every font size in the style sheet is a step of the scale, and no step goes under 11px", () => {
  // The steps themselves: each multiplies its size by the scale, with the 11px floor.
  const steps = [...css.matchAll(/^\s*--tl-text-([0-9-]+): (.*);$/gm)];
  assert.ok(steps.length >= 10);
  for (const [, name, value] of steps) {
    const px = name.replace("-", ".");
    assert.equal(value, `max(11px, calc(${px}px * var(--tl-text-scale)))`, `--tl-text-${name}`);
  }
  const known = new Set(steps.map(([, name]) => name));
  // Sizes in use: a step, a size relative to the parent (em, %, inherit), or the one drawn letter.
  const fixed = new Set(["8px !important"]); // .tl-discs .tl-avatar
  for (const [, value] of css.matchAll(/font-size: ([^;]+);/g)) {
    const step = /^var\(--tl-text-([0-9-]+)\)( !important)?$/.exec(value);
    if (step) assert.ok(known.has(step[1]), `font-size: ${value} names a step that is not defined`);
    else assert.ok(/^([0-9.]+em|[0-9.]+%|inherit)$/.test(value) || fixed.has(value), `font-size: ${value} does not follow the text scale`);
  }
  for (const [, value] of css.matchAll(/^\s*font: ([^;]+);$/gm)) {
    assert.ok(/^(inherit|var\(--tl-text-[0-9-]+\)[ /])/.test(value), `font: ${value} does not follow the text scale`);
  }
});

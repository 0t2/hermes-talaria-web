import { test } from "node:test";
import assert from "node:assert/strict";
import { avatarInk, botColor, contrast, initialSize } from "../src/bots";

test("contrast matches the WCAG formula", () => {
  assert.equal(contrast("#ffffff", "#000000").toFixed(1), "21.0");
  assert.equal(contrast("#777777", "#ffffff").toFixed(2), "4.48");
});

test("a generated avatar colour carries a white initial at 4.5:1", () => {
  for (let i = 0; i < 400; i++) {
    const colour = botColor({ name: `bot-${i}` });
    assert.match(colour, /^#[0-9a-f]{6}$/);
    assert.equal(avatarInk(colour), "#ffffff");
    assert.ok(contrast(colour, "#ffffff") >= 4.5, `${colour} is too light`);
  }
});

test("a light chosen colour gets a dark initial", () => {
  assert.equal(avatarInk("#f5d76e"), "#15161a");
  assert.equal(avatarInk("#1d4ed8"), "#ffffff");
});

test("an avatar's initial is 42% of the disc and never under 12px", () => {
  assert.equal(initialSize(20), 12);
  assert.equal(initialSize(24), 12);
  assert.equal(initialSize(28), 12);
  assert.equal(initialSize(32), 13);
  assert.equal(initialSize(64), 27);
});

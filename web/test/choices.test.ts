import { test } from "node:test";
import assert from "node:assert/strict";
import { choiceAnswer, choiceLabel, pickChoice } from "../src/choices";

test("recommendation suffixes only change presentation, including when long choices share a prefix", () => {
  const prefix = "A long description ".repeat(10);
  const one = prefix + "one (Recommended)";
  const two = prefix + "two（推薦）";
  assert.equal(choiceLabel(one), prefix + "one");
  assert.equal(choiceLabel(two), prefix + "two");
  assert.equal(choiceLabel("A (recommended) or B"), "A (recommended) or B");
  assert.equal(choiceAnswer(pickChoice([one], two)), two);
  assert.equal(choiceAnswer(pickChoice([one], one)), null);
});

test("a custom answer replaces a single choice and supplements a multiple choice", () => {
  const picks = pickChoice(["one"], "two", true);
  assert.equal(choiceAnswer(["one"], "  custom "), "custom");
  assert.equal(choiceAnswer(picks, "custom", true), '["one","two","custom"]');
  assert.equal(choiceAnswer(picks, "two", true), '["one","two"]');
  assert.equal(choiceAnswer(pickChoice(picks, "one", true), "", true), '["two"]');
  assert.equal(choiceAnswer([], " ", true), null);
});

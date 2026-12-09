import { test } from "node:test";
import assert from "node:assert/strict";
import { reasoningChoices } from "../src/reasoning";

const levels = (...values: string[]) => values.map((level) => ({ level, available: true }));
const defaults = ["none", "minimal", "low", "medium", "high", "xhigh"];

test("reasoning choices follow the model's declared levels and whether it can switch off reasoning", () => {
  const reasoning_efforts = ["none", "low", "high", "max"];
  assert.deepEqual(reasoningChoices({ reasoning_efforts }), levels(...reasoning_efforts));
  assert.deepEqual(reasoningChoices({ reasoning_efforts, can_disable_reasoning: false }), levels("low", "high", "max"));
  assert.deepEqual(reasoningChoices({ reasoning_efforts: ["high", "max"] }), levels("high", "max"));
});

test("reasoning choices use the existing list when Hermes does not declare levels", () => {
  assert.deepEqual(reasoningChoices(), levels(...defaults));
  assert.deepEqual(reasoningChoices({ can_disable_reasoning: false }), levels(...defaults.slice(1)));
});

test("an empty declaration uses the existing reasoning choices", () => {
  assert.deepEqual(reasoningChoices({ reasoning_efforts: [] }), levels(...defaults));
});

test("an unlisted current reasoning level stays visible without being offered", () => {
  const capabilities = { reasoning_efforts: ["none", "high"], can_disable_reasoning: false };
  assert.deepEqual(reasoningChoices(capabilities, "low"), [...levels("high"), { level: "low", available: false }]);
  assert.deepEqual(reasoningChoices(capabilities, "none"), [...levels("high"), { level: "none", available: false }]);
  assert.deepEqual(reasoningChoices(capabilities, "high"), levels("high"));
});

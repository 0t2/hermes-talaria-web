import assert from "node:assert/strict";
import { test } from "node:test";
import { jobIsRunning } from "../src/ops";

test("the job list keeps polling for a live execution after Run now answers", () => {
  assert.equal(jobIsRunning({ state: "running" }), true);
  assert.equal(jobIsRunning({ state: "scheduled", live_execution: { id: "fire", status: "running" } }), true);
  assert.equal(jobIsRunning({ state: "scheduled", live_execution: null }), false);
  assert.equal(jobIsRunning({ state: "completed" }), false);
});

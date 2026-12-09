import assert from "node:assert/strict";
import { test } from "node:test";
import { runOutcomeLabel } from "../src/boardText";
import en from "../src/locales/en";

test("runOutcomeLabel names every outcome and status Hermes writes for a run", () => {
  const said: Record<string, string> = {
    completed: "Completed",
    blocked: "Blocked",
    crashed: "Crashed",
    timed_out: "Timed out",
    spawn_failed: "Could not start",
    gave_up: "Gave up",
    reclaimed: "Taken back",
    running: "Running",
    done: "Done",
    failed: "Failed",
    released: "Released",
  };
  for (const [value, label] of Object.entries(said)) assert.equal(runOutcomeLabel(value, en), label, value);
});

test("runOutcomeLabel leaves a value it does not know as written", () => {
  assert.equal(runOutcomeLabel("handed_off", en), "handed_off");
  assert.equal(runOutcomeLabel(null, en), "");
  assert.equal(runOutcomeLabel(undefined, en), "");
});

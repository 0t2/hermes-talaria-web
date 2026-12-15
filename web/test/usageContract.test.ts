import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mergeUsage, type Usage } from "../src/chatUsage";

test("usage events follow the same counters as the Android client", () => {
  const events = JSON.parse(readFileSync("test/fixtures/session-usage.json", "utf8"));
  let usage: Usage | null = null;
  for (const { type, payload, expected } of events) {
    if (payload.usage) usage = mergeUsage(usage, payload.usage);
    assert.deepEqual(usage, expected, type);
  }
});

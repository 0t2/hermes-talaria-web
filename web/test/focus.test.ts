import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeTarget, encodeTarget, readFocusTarget, saveFocusTarget } from "../src/focus";

test("targets round-trip through their stored form", () => {
  for (const target of [
    { kind: "bot", profile: "alice" },
    { kind: "room", id: "r1", name: "Team | ops" },
    { kind: "room", id: "r2", name: "" },
  ] as const) {
    assert.deepEqual(decodeTarget(encodeTarget(target)), target);
  }
});

test("malformed stored values are ignored", () => {
  for (const value of [null, "", "bot:", "room:", "room:|name", "chat:abc"]) assert.equal(decodeTarget(value), null, String(value));
  assert.deepEqual(decodeTarget("room:abc"), { kind: "room", id: "abc", name: "" });
});

test("the target is kept per dashboard profile", () => {
  saveFocusTarget({ kind: "bot", profile: "bob" });
  assert.deepEqual(readFocusTarget(), { kind: "bot", profile: "bob" });
  (globalThis as any).location = { search: "?profile=work", pathname: "/talaria" };
  assert.equal(readFocusTarget(), null);
  (globalThis as any).location = { search: "", pathname: "/talaria" };
});

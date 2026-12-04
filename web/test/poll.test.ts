import { test } from "node:test";
import assert from "node:assert/strict";
import { Backoff, sameJson, sameMap, sameSet } from "../src/poll";

test("change checks compare contents, not objects", () => {
  assert.ok(sameJson({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }));
  assert.ok(!sameJson({ a: 1 }, { a: 2 }));
  assert.ok(sameJson(null, null));
  assert.ok(!sameJson(null, { a: 1 }));
  assert.ok(sameSet(new Set(["a", "b"]), new Set(["b", "a"])));
  assert.ok(!sameSet(new Set(["a"]), new Set(["a", "b"])));
  assert.ok(!sameSet(new Set(["a", "c"]), new Set(["a", "b"])));
  assert.ok(sameMap(new Map([["x", "running"]]), new Map([["x", "running"]])));
  assert.ok(!sameMap(new Map([["x", "running"]]), new Map([["x", "waiting"]])));
  assert.ok(!sameMap(new Map([["x", "running"]]), new Map([["y", "running"]])));
  assert.ok(!sameMap(new Map(), new Map([["y", "running"]])));
});

test("the backoff doubles to its cap while nothing changes, and drops back on a change", () => {
  const backoff = new Backoff(5000, 30_000);
  assert.equal(backoff.delay, 5000);
  assert.deepEqual([false, false, false, false].map((c) => backoff.next(c)), [10_000, 20_000, 30_000, 30_000]);
  assert.equal(backoff.next(true), 5000);
  backoff.next(false);
  assert.equal(backoff.reset(), 5000);
  assert.equal(backoff.delay, 5000);
});

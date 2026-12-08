import { test } from "node:test";
import assert from "node:assert/strict";
import { Flight } from "../src/flight";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test("callers that ask while a session is being made share the one being made", async () => {
  const flight = new Flight<string>();
  const create = deferred<string>();
  let started = 0;
  const start = () => (started++, create.promise);
  const first = flight.run(1, start);
  const second = flight.run(1, start);
  assert.equal(started, 1);
  assert.equal(second, first);
  assert.equal(flight.pending(1), first);
  create.resolve("sid");
  assert.deepEqual(await Promise.all([first, second]), ["sid", "sid"]);
  assert.equal(flight.pending(1), null);
});

test("once it has ended, the next caller starts again", async () => {
  const flight = new Flight<string>();
  let started = 0;
  assert.equal(await flight.run(1, async () => `sid${++started}`), "sid1");
  assert.equal(await flight.run(1, async () => `sid${++started}`), "sid2");
});

test("a failure reaches everyone who shared it, and is not kept", async () => {
  const flight = new Flight<string>();
  const create = deferred<string>();
  const first = flight.run(1, () => create.promise);
  const second = flight.run(1, () => Promise.resolve("never"));
  create.reject(new Error("refused"));
  await assert.rejects(first, /refused/);
  await assert.rejects(second, /refused/);
  assert.equal(flight.pending(1), null);
  assert.equal(await flight.run(1, async () => "sid"), "sid");
});

test("another chat does not get the session being made for the one before it", async () => {
  const flight = new Flight<string>();
  const old = deferred<string>();
  const first = flight.run(1, () => old.promise);
  const next = flight.run(2, async () => "new");
  assert.notEqual(next, first);
  assert.equal(flight.pending(1), null);
  assert.equal(await next, "new");
  // The old one ending late does not clear or replace what came after it.
  const later = deferred<string>();
  const third = flight.run(2, () => later.promise);
  old.resolve("old");
  assert.equal(await first, "old");
  assert.equal(flight.pending(2), third);
  later.resolve("x");
  await third;
});

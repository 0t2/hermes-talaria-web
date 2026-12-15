import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTIVE_TTL_MS, readActiveList } from "../src/activeList";

function fakeGateway(replies: (() => Promise<unknown>)[]) {
  const gateway = {
    calls: 0,
    call(method: string) {
      assert.equal(method, "session.active_list");
      return replies[gateway.calls++]();
    },
  };
  return gateway;
}

test("callers share a read on its way and a fresh reply", async () => {
  let clock = 1000;
  const now = () => clock;
  let release!: (v: unknown) => void;
  const gateway = fakeGateway([
    () => new Promise((resolve) => (release = resolve)),
    () => Promise.resolve({ sessions: [{ session_key: "b", status: "idle" }] }),
  ]);
  const a = readActiveList(gateway, { now });
  const b = readActiveList(gateway, { now });
  assert.equal(gateway.calls, 1);
  release({ sessions: [{ session_key: "a", status: "working" }, null] });
  assert.deepEqual(await a, [{ session_key: "a", status: "working" }]);
  assert.equal(await b, await a);
  clock += ACTIVE_TTL_MS - 1;
  assert.deepEqual(await readActiveList(gateway, { now }), [{ session_key: "a", status: "working" }]);
  assert.equal(gateway.calls, 1);
  clock += 1;
  assert.deepEqual(await readActiveList(gateway, { now }), [{ session_key: "b", status: "idle" }]);
  assert.equal(gateway.calls, 2);
});

test("a failure is not kept, and each gateway has its own", async () => {
  const now = () => 0;
  const gateway = fakeGateway([() => Promise.reject(new Error("down")), () => Promise.resolve({ sessions: [] })]);
  await assert.rejects(readActiveList(gateway, { now }), /down/);
  assert.deepEqual(await readActiveList(gateway, { now }), []);
  assert.equal(gateway.calls, 2);
  const other = fakeGateway([() => Promise.resolve({})]);
  assert.deepEqual(await readActiveList(other, { now }), []);
  assert.equal(other.calls, 1);
});

test("a fresh read skips the cached reply and a call already on its way", async () => {
  let clock = 1000;
  const now = () => clock;
  let releaseOld!: (v: unknown) => void;
  let releaseNew!: (v: unknown) => void;
  const gateway = fakeGateway([
    () => Promise.resolve({ sessions: [{ session_key: "a", status: "working" }] }),
    () => new Promise((resolve) => (releaseOld = resolve)),
    () => new Promise((resolve) => (releaseNew = resolve)),
  ]);
  await readActiveList(gateway, { now });
  // Cached and young, but a fresh read asks again.
  const old = readActiveList(gateway, { now, fresh: true });
  assert.equal(gateway.calls, 2);
  // And again while that one is on its way: it may have been asked before the change.
  const fresh = readActiveList(gateway, { now, fresh: true });
  assert.equal(gateway.calls, 3);
  // A plain caller shares the newest call.
  const shared = readActiveList(gateway, { now });
  assert.equal(gateway.calls, 3);
  releaseNew({ sessions: [{ session_key: "a", status: "idle" }] });
  assert.deepEqual(await fresh, [{ session_key: "a", status: "idle" }]);
  assert.equal(await shared, await fresh);
  // The older call answering last does not replace the newer reply in the cache.
  releaseOld({ sessions: [{ session_key: "a", status: "working" }] });
  assert.deepEqual(await old, [{ session_key: "a", status: "working" }]);
  assert.deepEqual(await readActiveList(gateway, { now }), [{ session_key: "a", status: "idle" }]);
  assert.equal(gateway.calls, 3);
});

test("a bot's live list is scoped and never shared with another profile or the roster", async () => {
  const gateway = {
    async call(_method: string, params: Record<string, unknown>) {
      return { sessions: [{ session_key: params.profile ?? "launch" }] };
    },
  };
  assert.equal((await readActiveList(gateway, { profile: "alice" }))[0].session_key, "alice");
  assert.equal((await readActiveList(gateway, { profile: "bob" }))[0].session_key, "bob");
  assert.equal((await readActiveList(gateway))[0].session_key, "launch");
});

test("an older failed poll leaves the refresh in flight and its cache lifetime starts on arrival", async () => {
  let clock = 1000;
  const now = () => clock;
  let failOld!: (error: Error) => void;
  let finishFresh!: (reply: unknown) => void;
  const gateway = fakeGateway([
    () => new Promise((_resolve, reject) => (failOld = reject)),
    () => new Promise((resolve) => (finishFresh = resolve)),
    () => Promise.resolve({ sessions: [] }),
  ]);
  const old = readActiveList(gateway, { now });
  const fresh = readActiveList(gateway, { now, fresh: true });
  failOld(new Error("old poll timed out"));
  await assert.rejects(old, /old poll timed out/);

  clock += ACTIVE_TTL_MS + 1;
  const shared = readActiveList(gateway, { now });
  assert.equal(gateway.calls, 2);
  const sessions = [{ session_key: "a", status: "streaming" }];
  finishFresh({ sessions });
  assert.deepEqual(await shared, sessions);
  assert.equal(await shared, await fresh);
  clock += ACTIVE_TTL_MS - 1;
  assert.deepEqual(await readActiveList(gateway, { now }), sessions);
  assert.equal(gateway.calls, 2);
  clock++;
  assert.deepEqual(await readActiveList(gateway, { now }), []);
  assert.equal(gateway.calls, 3);
});

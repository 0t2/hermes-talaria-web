import { test } from "node:test";
import assert from "node:assert/strict";
import { NEWS_SEEN_MAX, inboxNews, type NewsItem, type NewsState } from "../src/inboxNews";

const item = (sessionId: string, deliveredAt: number, more: Partial<NewsItem> = {}): NewsItem => ({
  sessionId,
  deliveredAt,
  running: false,
  unread: true,
  ...more,
});
const ids = (list: NewsItem[]) => list.map((i) => i.sessionId);

/** Reads `items` after a first read of `first`, on the gateway path. */
function after(first: NewsItem[], items: NewsItem[], fallback = false) {
  const base = inboxNews(null, "p", first, fallback);
  return inboxNews(base.state, "p", items, fallback);
}

test("the first read announces nothing, unread or not", () => {
  const { state, fresh } = inboxNews(null, "p", [item("a", 20), item("b", 10)], false);
  assert.deepEqual(fresh, []);
  assert.deepEqual(state, { profile: "p", seen: ["a", "b"], pending: [], oldest: 10 });
});

test("a new unread report is announced once", () => {
  const first = inboxNews(null, "p", [item("a", 10)], false);
  const second = inboxNews(first.state, "p", [item("b", 20), item("a", 10)], false);
  assert.deepEqual(ids(second.fresh), ["b"]);
  const third = inboxNews(second.state, "p", [item("b", 20), item("a", 10)], false);
  assert.deepEqual(third.fresh, []);
});

test("a report already read elsewhere is not announced, now or later", () => {
  const second = after([item("a", 10)], [item("b", 20, { unread: false }), item("a", 10)]);
  assert.deepEqual(second.fresh, []);
  const third = inboxNews(second.state, "p", [item("b", 20), item("a", 10)], false);
  assert.deepEqual(third.fresh, []);
});

test("a running report waits until it shows finished", () => {
  const second = after([item("a", 10)], [item("b", 20, { running: true }), item("a", 10)]);
  assert.deepEqual(second.fresh, []);
  assert.deepEqual(second.state.pending, ["b"]);
  const still = inboxNews(second.state, "p", [item("b", 20, { running: true }), item("a", 10)], false);
  assert.deepEqual(still.fresh, []);
  const done = inboxNews(still.state, "p", [item("b", 20), item("a", 10)], false);
  assert.deepEqual(ids(done.fresh), ["b"]);
  assert.deepEqual(done.state.pending, []);
  assert.deepEqual(inboxNews(done.state, "p", [item("b", 20), item("a", 10)], false).fresh, []);
});

test("a report running at the first read is announced when it finishes", () => {
  const first = inboxNews(null, "p", [item("b", 20, { running: true }), item("a", 10)], false);
  assert.deepEqual(first.state.pending, ["b"]);
  assert.deepEqual(ids(inboxNews(first.state, "p", [item("b", 20), item("a", 10)], false).fresh), ["b"]);
});

test("a pending report that leaves the list is forgotten", () => {
  const second = after([item("a", 10)], [item("b", 20, { running: true }), item("a", 10)]);
  const third = inboxNews(second.state, "p", [item("a", 10)], false);
  assert.deepEqual(third.state.pending, []);
  assert.deepEqual(third.fresh, []);
});

test("another profile sets a new baseline", () => {
  const first = inboxNews(null, "p", [item("a", 10)], false);
  const other = inboxNews(first.state, "q", [item("x", 30), item("y", 20)], false);
  assert.deepEqual(other.fresh, []);
  assert.deepEqual(other.state, { profile: "q", seen: ["x", "y"], pending: [], oldest: 20 });
  // Back again: the first profile's reports are not news either.
  assert.deepEqual(inboxNews(other.state, "p", [item("b", 40), item("a", 10)], false).fresh, []);
});

test("older items brought up by loading more are not announced", () => {
  const second = after([item("b", 20), item("a", 10)], [item("c", 30), item("b", 20), item("a", 10), item("old", 5)]);
  assert.deepEqual(ids(second.fresh), ["c"]);
  assert.equal(second.state.oldest, 5);
  assert.deepEqual(inboxNews(second.state, "p", [item("b", 20), item("a", 10), item("old", 5)], false).fresh, []);
});

test("a first report into an empty inbox is announced", () => {
  assert.deepEqual(ids(after([], [item("a", 10)]).fresh), ["a"]);
});

test("stored cron sessions announce a newly finished run whatever its unread mark", () => {
  const first = [item("a", 10, { running: null, active: false, unread: false })];
  const going = after(first, [item("b", 20, { running: null, active: true, unread: false }), ...first], true);
  assert.deepEqual(going.fresh, []);
  assert.deepEqual(going.state.pending, ["b"]);
  const done = inboxNews(going.state, "p", [item("b", 25, { running: null, active: false, unread: false }), ...first], true);
  assert.deepEqual(ids(done.fresh), ["b"]);
  // A run that is listed only once it has ended is announced at once.
  const next = inboxNews(done.state, "p", [item("c", 30, { running: null, active: false, unread: false }), item("b", 25), ...first], true);
  assert.deepEqual(ids(next.fresh), ["c"]);
});

test("the gateway's running flag is the one read on the gateway, the session's on stored cron sessions", () => {
  assert.deepEqual(ids(after([], [item("a", 10, { active: true })]).fresh), ["a"]);
  assert.deepEqual(after([], [item("a", 10, { running: true, active: false })], true).fresh.length, 1);
});

test("a duplicated id in one read counts once", () => {
  assert.deepEqual(ids(after([], [item("a", 10), item("a", 10)]).fresh), ["a"]);
});

test("remembered ids are capped, keeping those still listed", () => {
  let state: NewsState | null = null;
  for (let n = 0; n < NEWS_SEEN_MAX + 50; n++) state = inboxNews(state, "p", [item(`s${n}`, n), item("keep", 0)], false).state;
  assert.equal(state!.seen.length, NEWS_SEEN_MAX);
  assert.ok(state!.seen.includes("keep"));
  assert.ok(!state!.seen.includes("s0"));
});

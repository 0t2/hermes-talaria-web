import { test } from "node:test";
import assert from "node:assert/strict";
import { NEWS_SEEN_MAX, inboxNews, isSilence, type NewsItem, type NewsState } from "../src/inboxNews";

const item = (sessionId: string, deliveredAt: number, more: Partial<NewsItem> = {}): NewsItem => ({
  sessionId,
  deliveredAt,
  running: false,
  unread: true,
  ...more,
});
const ids = (list: NewsItem[]) => list.map((i) => i.sessionId);

/** Reads `items` after a first read of `first`. */
function after(first: NewsItem[], items: NewsItem[]) {
  const base = inboxNews(null, "p", first);
  return inboxNews(base.state, "p", items);
}

test("the first read announces nothing, unread or not", () => {
  const { state, fresh } = inboxNews(null, "p", [item("a", 20), item("b", 10)]);
  assert.deepEqual(fresh, []);
  assert.deepEqual(state, { profile: "p", seen: ["a", "b"], pending: [], oldest: 10 });
});

test("a new unread report is announced once", () => {
  const first = inboxNews(null, "p", [item("a", 10)]);
  const second = inboxNews(first.state, "p", [item("b", 20), item("a", 10)]);
  assert.deepEqual(ids(second.fresh), ["b"]);
  const third = inboxNews(second.state, "p", [item("b", 20), item("a", 10)]);
  assert.deepEqual(third.fresh, []);
});

test("a report already read elsewhere is not announced, now or later", () => {
  const second = after([item("a", 10)], [item("b", 20, { unread: false }), item("a", 10)]);
  assert.deepEqual(second.fresh, []);
  const third = inboxNews(second.state, "p", [item("b", 20), item("a", 10)]);
  assert.deepEqual(third.fresh, []);
});

test("a running report waits until it shows finished", () => {
  const second = after([item("a", 10)], [item("b", 20, { running: true }), item("a", 10)]);
  assert.deepEqual(second.fresh, []);
  assert.deepEqual(second.state.pending, ["b"]);
  const still = inboxNews(second.state, "p", [item("b", 20, { running: true }), item("a", 10)]);
  assert.deepEqual(still.fresh, []);
  const done = inboxNews(still.state, "p", [item("b", 20), item("a", 10)]);
  assert.deepEqual(ids(done.fresh), ["b"]);
  assert.deepEqual(done.state.pending, []);
  assert.deepEqual(inboxNews(done.state, "p", [item("b", 20), item("a", 10)]).fresh, []);
});

test("a report running at the first read is announced when it finishes", () => {
  const first = inboxNews(null, "p", [item("b", 20, { running: true }), item("a", 10)]);
  assert.deepEqual(first.state.pending, ["b"]);
  assert.deepEqual(ids(inboxNews(first.state, "p", [item("b", 20), item("a", 10)]).fresh), ["b"]);
});

test("a pending report that leaves the list is forgotten", () => {
  const second = after([item("a", 10)], [item("b", 20, { running: true }), item("a", 10)]);
  const third = inboxNews(second.state, "p", [item("a", 10)]);
  assert.deepEqual(third.state.pending, []);
  assert.deepEqual(third.fresh, []);
});

test("another profile sets a new baseline", () => {
  const first = inboxNews(null, "p", [item("a", 10)]);
  const other = inboxNews(first.state, "q", [item("x", 30), item("y", 20)]);
  assert.deepEqual(other.fresh, []);
  assert.deepEqual(other.state, { profile: "q", seen: ["x", "y"], pending: [], oldest: 20 });
  // Back again: the first profile's reports are not news either.
  assert.deepEqual(inboxNews(other.state, "p", [item("b", 40), item("a", 10)]).fresh, []);
});

test("older items brought up by loading more are not announced", () => {
  const second = after([item("b", 20), item("a", 10)], [item("c", 30), item("b", 20), item("a", 10), item("old", 5)]);
  assert.deepEqual(ids(second.fresh), ["c"]);
  assert.equal(second.state.oldest, 5);
  assert.deepEqual(inboxNews(second.state, "p", [item("b", 20), item("a", 10), item("old", 5)]).fresh, []);
});

test("a first report into an empty inbox is announced", () => {
  assert.deepEqual(ids(after([], [item("a", 10)]).fresh), ["a"]);
});

test("a duplicated id in one read counts once", () => {
  assert.deepEqual(ids(after([], [item("a", 10), item("a", 10)]).fresh), ["a"]);
});

test("remembered ids are capped, keeping those still listed", () => {
  let state: NewsState | null = null;
  for (let n = 0; n < NEWS_SEEN_MAX + 50; n++) state = inboxNews(state, "p", [item(`s${n}`, n), item("keep", 0)]).state;
  assert.equal(state!.seen.length, NEWS_SEEN_MAX);
  assert.ok(state!.seen.includes("keep"));
  assert.ok(!state!.seen.includes("s0"));
});

// ---- Runs that had nothing to say ----------------------------------------------------------------

test("the marks of silence open the answer or are the whole of it, in any case", () => {
  for (const said of ["[SILENT]", "  [silent] nothing new today", "[Silent]\nno mail", "SILENT", " silent ", "NO_REPLY", "no reply", "No Reply\n"]) {
    assert.equal(isSilence(said), true, JSON.stringify(said));
  }
  // A report that only mentions silence is still a report.
  for (const said of ["", "Stayed [SILENT] all night", "SILENT NIGHT", "NO_REPLY needed", "NOREPLY", "Nothing to report, so [SILENT]"]) {
    assert.equal(isSilence(said), false, JSON.stringify(said));
  }
});

test("a silent run is remembered as seen and never announced, now or later", () => {
  const silent = item("b", 20, { preview: "[SILENT]" });
  const second = after([item("a", 10)], [silent, item("c", 15, { preview: "NO_REPLY" }), item("d", 16, { preview: "Two new invoices" }), item("a", 10)]);
  assert.deepEqual(ids(second.fresh), ["d"]);
  assert.deepEqual(second.state.seen.slice(0, 3), ["b", "c", "d"]);
  // Marked unread again, or still unread on the next read: still not news.
  const third = inboxNews(second.state, "p", [silent, item("a", 10)]);
  assert.deepEqual(third.fresh, []);
});

test("a silent run that was still going is not announced when it finishes", () => {
  const second = after([item("a", 10)], [item("b", 20, { running: true }), item("a", 10)]);
  const done = inboxNews(second.state, "p", [item("b", 20, { preview: "silent" }), item("a", 10)]);
  assert.deepEqual(done.fresh, []);
  assert.deepEqual(done.state.pending, []);
  assert.ok(done.state.seen.includes("b"));
});

test("an item without a preview is still news: the caller reads the report to decide", () => {
  const second = after([item("a", 10)], [item("b", 20, { preview: null }), item("a", 10)]);
  assert.deepEqual(ids(second.fresh), ["b"]);
});

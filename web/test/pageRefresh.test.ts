import { test, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { watchPageRefresh } from "../src/pageRefresh";

const page = new EventTarget();
const tab = new EventTarget();
for (const [target, events] of [[window, page], [document, tab]] as const) {
  Object.assign(target, {
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  });
}

function hide(hidden: boolean) {
  Object.assign(document, { hidden });
  tab.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  hide(false);
});
afterEach(() => mock.timers.reset());

test("a pending sidebar read and all changes while hidden cost one refresh on return", (t) => {
  let reads = 0;
  const list = watchPageRefresh(() => reads++, { afterHiddenMs: 30_000 });
  t.after(list.stop);
  list.soon(1000);
  hide(true);
  for (let i = 0; i < 40; i++) {
    list.soon(1000);
    list.now();
    mock.timers.tick(1000);
  }
  assert.equal(reads, 0);
  hide(false);
  page.dispatchEvent(new Event("pageshow"));
  mock.timers.tick(2000);
  assert.equal(reads, 1);
  hide(true);
  mock.timers.tick(500);
  hide(false);
  assert.equal(reads, 1, "a short visit to another tab made no changes");
  hide(true);
  mock.timers.tick(30_001);
  hide(false);
  assert.equal(reads, 2, "a frozen page may have missed a broadcast");
});

test("only the selected inbox can keep reading in the background for notifications", (t) => {
  hide(true);
  let enabled = true;
  let reports = 0;
  let others = 0;
  const inbox = watchPageRefresh(() => reports++, { background: () => enabled });
  const bots = watchPageRefresh(() => others++, { afterHiddenMs: 0 });
  t.after(inbox.stop);
  t.after(bots.stop);
  for (let i = 0; i < 6; i++) {
    inbox.after(1500);
    bots.after(2500);
    mock.timers.tick(1000);
  }
  assert.equal(reports, 0);
  mock.timers.tick(500);
  assert.equal(reports, 1);
  inbox.soon(5000);
  enabled = false;
  mock.timers.tick(60_000);
  assert.equal(reports, 1);
  assert.equal(others, 0);
  hide(false);
  assert.equal(reports, 2);
  assert.equal(others, 1);
});

test("pagehide suspends even an allowed read, pageshow flushes once, cleanup cancels pending work", () => {
  let reads = 0;
  const view = watchPageRefresh(() => reads++, { background: () => true });
  view.soon(1000);
  page.dispatchEvent(new Event("pagehide"));
  hide(true);
  view.now();
  mock.timers.tick(1000);
  hide(false);
  assert.equal(reads, 0);
  page.dispatchEvent(new Event("pageshow"));
  hide(false);
  assert.equal(reads, 1);
  view.soon(1000);
  view.stop();
  view.now();
  hide(true);
  hide(false);
  mock.timers.tick(2000);
  assert.equal(reads, 1);
});

test("a visible chat throttles bursts and completing the reply replaces a pending refresh", (t) => {
  let reads = 0;
  const list = watchPageRefresh(() => reads++);
  t.after(list.stop);
  list.soon(1000);
  mock.timers.tick(800);
  list.soon(1000);
  mock.timers.tick(200);
  assert.equal(reads, 1);
  list.soon(1000);
  list.now();
  mock.timers.tick(1000);
  assert.equal(reads, 2);
});

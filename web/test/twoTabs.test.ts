import { test } from "node:test";
import assert from "node:assert/strict";
import { markSeen, marksWrittenElsewhere, onMarks, parseMarks, readMarks } from "../src/seenMarks";
import { noticesWrittenElsewhere, onNotices, readNotices, recordNotice } from "../src/noticeLog";

const stored = (key: string) => window.localStorage.getItem(key);
/** What another tab's write looks like from here: the value is in storage, and the event says so. */
function otherTabWrites(key: string, value: unknown) {
  const raw = JSON.stringify(value);
  window.localStorage.setItem(key, raw);
  marksWrittenElsewhere(key, raw);
  noticesWrittenElsewhere(key, raw);
}

test("what another tab marked as seen is not put back as unseen by a write from this one", () => {
  assert.deepEqual(readMarks(), {});
  let told = 0;
  const off = onMarks(() => told++);
  otherTabWrites("talaria:seen", { "bot:kai": 50, "room:r1:1": 7 });
  assert.equal(told, 1);
  assert.deepEqual(readMarks(), { "bot:kai": 50, "room:r1:1": 7 });

  // This tab had its copy from before that write. Seeing something else must keep the other tab's marks.
  markSeen("bot:mia", 3);
  assert.deepEqual(parseMarks(stored("talaria:seen")), { "bot:kai": 50, "room:r1:1": 7, "bot:mia": 3 });
  // And a mark from over there is not moved back by an older sight here.
  markSeen("bot:kai", 40);
  assert.equal(parseMarks(stored("talaria:seen"))["bot:kai"], 50);
  off();
});

test("another key's change, or a value that cannot be read, does no harm", () => {
  markSeen("bot:zed", 1);
  const before = readMarks();
  marksWrittenElsewhere("talaria:other", "{}");
  assert.equal(readMarks(), before);
  marksWrittenElsewhere("talaria:seen", "not json");
  assert.deepEqual(readMarks(), {});
  // Storage cleared as a whole in another tab.
  markSeen("bot:zed", 1);
  marksWrittenElsewhere(null, null);
  assert.deepEqual(readMarks(), {});
});

test("what another tab noted stays in the log when this one notes something", () => {
  assert.deepEqual(readNotices(), []);
  const seen: number[] = [];
  const off = onNotices((log) => seen.push(log.length));
  const there = { kind: "reply", where: "chat", title: "Over there", at: Date.now() - 1000, profile: "kai", id: "c1" };
  otherTabWrites("talaria:notices", [there]);
  assert.deepEqual(seen, [1]);

  recordNotice({ kind: "ask", where: "chat", title: "Here", profile: "kai", id: "c2" });
  const log = JSON.parse(stored("talaria:notices") ?? "[]") as { id: string }[];
  assert.deepEqual(log.map((entry) => entry.id), ["c2", "c1"]);
  assert.deepEqual(readNotices().map((entry) => entry.id), ["c2", "c1"]);
  off();
});

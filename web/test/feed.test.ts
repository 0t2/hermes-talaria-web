import { test } from "node:test";
import assert from "node:assert/strict";
import { menuPosition } from "../src/menuPlace";
import { agentActivityTime, hiddenReplies, nextTopicOffset, topicPreviewSize, topicTarget, sideChats, matchTopic, recentTopics, type Topic } from "../src/feed";
import type { SessionRow } from "../src/api";

const bot = { name: "alice", canonical_session: { id: "a", resolved_id: "b", last_active: 10 } };
const row = (id: string, title = "Design") => ({ id, title, last_active: 20 } as SessionRow);
const fixed: Topic = { bot, name: "Alice", unread: true, pinned: false };
test("only replies beyond the preview count, and appended pins never advance the next page", () => {
  const entries = [true, false, true, true].map((unread, i) => ({ ...fixed, row: row(String(i)), unread }));
  assert.equal(hiddenReplies(entries, 0), 3);
  assert.equal(hiddenReplies(entries, 2), 2);
  assert.equal(hiddenReplies(entries, 4), 0);
  assert.equal(nextTopicOffset([row("1"), row("2"), { ...row("pin"), pinned: true }], 2), 2);
  assert.equal(nextTopicOffset(entries.map(topic => topic.row), 2), 4);
});

test("canonical chats do not appear twice, even after compaction and pagination", () => {
  const rows = [row("a"), row("b"), row("c", "Bot Chat"), row("d"), row("d"), { ...row("e"), archived: true }];
  assert.deepEqual(sideChats(bot, rows), [row("d")]);
  assert.deepEqual(sideChats({ name: "bob" }, [row("b")]), [row("b")]);
});
test("agent time includes fixed chats and pins before filtering, excluding empty and archived chats", () => {
  const latest = { ...row("pin"), pinned: true, last_active: 40 };
  const archived = { ...row("old"), archived: true, last_active: 50 };
  assert.equal(agentActivityTime(bot, sideChats(bot, [row("x"), latest, archived])), 40);
  assert.equal(agentActivityTime(bot, [{ ...row("x"), last_active: 5 }]), 10);
  assert.equal(agentActivityTime({ ...bot, canonical_session: { ...bot.canonical_session, message_count: 0 } }, []), 0);
  assert.equal(agentActivityTime({ name: "other" }, []), 0);
});
test("filter by activity and search by agent or topic together", () => {
  assert.ok(matchTopic({ ...fixed, state: "approval", row: row("x") }, "waiting", "alice design"));
  assert.ok(matchTopic(fixed, "unread", "Alice"));
  assert.ok(!matchTopic(fixed, "running", ""));
  assert.ok(!matchTopic(fixed, "unread", "unrelated"));
});
test("recent chats include agent conversations and preserve same ids in separate profiles", () => {
  const a = { ...fixed, row: row("x") };
  const b = { ...a, bot: { name: "bob" } };
  const pinned = { ...fixed, pinned: true };
  assert.deepEqual(recentTopics([fixed, b, a]), [b, a, fixed]);
  assert.deepEqual(recentTopics([a, pinned]), [pinned, a]);
});

test("pins use creation time across profiles, even when replies reverse the server order", () => {
  const old = { ...fixed, pinned: true, row: { ...row("a"), started_at: 1, last_active: 9 } };
  const newer = { ...fixed, pinned: true, row: { ...row("b"), started_at: 2, last_active: 6 } };
  const plain = { ...fixed, row: { ...row("c"), started_at: 3, last_active: 10 } };
  const other = { ...fixed, row: { ...row("d"), started_at: 4, last_active: 8 } };
  const expected = [newer, old, plain, other];
  assert.deepEqual(recentTopics([plain, old, other, newer]), expected);
  assert.deepEqual(recentTopics([newer, old, other, plain]), expected);
  const sameTime = { ...newer, row: { ...newer.row, started_at: 1 } };
  const sameId = { ...old, bot: { name: "bob" } };
  assert.deepEqual(recentTopics([sameId, sameTime, old]), [old, sameId, sameTime]);
  const botPin = { ...fixed, pinned: true, bot: { ...bot, canonical_session: { ...bot.canonical_session, started_at: 3 } } };
  assert.deepEqual(recentTopics([old, botPin, newer]), [botPin, newer, old]);
});

test("row actions stay on the exact profile and use the resolved fixed chat", () => {
  assert.deepEqual(topicTarget(fixed), { profile: "alice", id: "b" });
  assert.deepEqual(topicTarget({ ...fixed, row: row("x") }), { profile: "alice", id: "x" });
  assert.deepEqual(topicTarget({ ...fixed, bot: { name: "bob" }, row: row("x") }), { profile: "bob", id: "x" });
  assert.equal(topicTarget({ ...fixed, bot: { name: "bob" } }).id, undefined);
});
test("a context menu stays at the pointer unless it would be clipped", () => {
  assert.deepEqual(menuPosition(100, 110, 200, 260, 500, 600), { left: 100, top: 110 });
  assert.deepEqual(menuPosition(490, 590, 200, 260, 500, 600), { left: 292, top: 332 });
  assert.deepEqual(menuPosition(0, 0, 200, 260, 190, 200), { left: 8, top: 8 });
});

test("agent previews include the last hour, falling back to at most three when empty", () => {
  const rows = [4100, 3900, 3500, 1000, 800].map(started_at => ({
    ...fixed, row: { ...row(String(started_at)), last_active: null, started_at },
  }));
  assert.equal(topicPreviewSize(rows, 4600), 4);
  assert.equal(topicPreviewSize(rows, 7200), 2);
  assert.equal(topicPreviewSize(rows, 7600), 1);
  assert.equal(topicPreviewSize(rows, 7800), 3);
  assert.equal(topicPreviewSize(rows.slice(0, 2), 7800), 2);
  assert.equal(topicPreviewSize([], 7800), 0);
  const updated = { ...fixed, row: { ...row("old"), last_active: 7799, started_at: 5 } };
  assert.equal(topicPreviewSize([updated, ...rows], 7800), 1);
  assert.equal(topicPreviewSize(rows, 4200), rows.length);
});

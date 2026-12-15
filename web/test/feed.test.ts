import { test } from "node:test";
import assert from "node:assert/strict";
import { menuPosition } from "../src/menuPlace";
import { topicTarget, sideChats, matchTopic, recentTopics, type Topic } from "../src/feed";
import type { SessionRow } from "../src/api";

const bot = { name: "alice", canonical_session: { id: "a", resolved_id: "b", last_active: 10 } };
const row = (id: string, title = "Design") => ({ id, title, last_active: 20 } as SessionRow);
const fixed: Topic = { bot, name: "Alice", unread: true, pinned: false };
test("canonical chats do not appear twice, even after compaction and pagination", () => {
  const rows = [row("a"), row("b"), row("c", "Bot Chat"), row("d"), row("d"), { ...row("e"), archived: true }];
  assert.deepEqual(sideChats(bot, rows), [row("d")]);
  assert.deepEqual(sideChats({ name: "bob" }, [row("b")]), [row("b")]);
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

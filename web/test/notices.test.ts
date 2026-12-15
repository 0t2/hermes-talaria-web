import { test } from "node:test";
import assert from "node:assert/strict";
import { addNotice, LOG_MAX, LOG_MAX_AGE_MS, parseLog, pruneLog, targetKey, type NoticeEntry } from "../src/noticeLog";
import { browserTitle, unreadChats, newKeys, orderUnread, recentOf, type NoticeItem } from "../src/noticeList";
import { botKey, roomKey, unseen } from "../src/seenMarks";

test("the tab title distinguishes working from waiting and keeps the unread count independent", () => {
  const idle = { unread: 0, needsInput: false, working: false };
  assert.equal(browserTitle(idle), "Talaria");
  assert.equal(browserTitle({ ...idle, unread: 3, profile: "alice" }), "(3) Talaria");
  const chat = { ...idle, caption: "  Build\n notes ", profile: "default" };
  assert.equal(browserTitle(chat), "Build notes · Talaria");
  const busy = { ...chat, unread: 2, working: true, profile: "work" };
  assert.equal(browserTitle(busy), "(2) ● Build notes — work · Talaria");
  assert.equal(browserTitle({ ...busy, needsInput: true }), "(2) ⚠ Build notes — work · Talaria");
  assert.equal(browserTitle({ ...idle, caption: "Room", needsInput: true }), "⚠ Room · Talaria");
});

const chat = { id: "same", source: "local", unread: true, last_active: 15 };
const base = {
  picked: "default", current: [], others: null, live: new Map(), otherActive: new Map(),
  open: { profile: "default", id: null },
};

test("the title counts a chat once per profile, including messaging but excluding four reports", () => {
  const sidebar = [chat, chat, ...[1, 2, 3, 4].map((id) => ({ ...chat, id: String(id), source: "cron" }))];
  assert.equal(unreadChats({ ...base, sidebar }), 1);
  const platform = { ...chat, source: "telegram", profile: "work" };
  assert.equal(unreadChats({ ...base, sidebar: [...sidebar, platform, platform] }), 2);
  assert.equal(unreadChats({ ...base, sidebar: [...sidebar, platform], open: { profile: "work", id: "same" } }), 1);
});

test("archived, working and waiting chats do not add to the title", () => {
  const sidebar = [
    { ...chat, id: "old", archived: true }, { ...chat, _lineage_ids: ["runtime"] },
    { ...chat, profile: "other" }, { ...chat, id: "ask" },
  ];
  assert.equal(unreadChats({ ...base, sidebar, live: new Map([["runtime", "running"], ["ask", "approval"]]),
    otherActive: new Map([["other", [{ session_key: "same", status: "waiting" }]]]) }), 0);
});

test("use loaded chats on fallback and reconcile a cached sidebar with newer read marks", () => {
  const read = { ...chat, unread: false, last_read_at: 18 };
  assert.equal(unreadChats({ ...base, sidebar: null, current: [chat] }), 1);
  assert.equal(unreadChats({ ...base, sidebar: [chat], current: [read] }), 0);
  assert.equal(unreadChats({ ...base, sidebar: [{ ...chat, last_active: 20 }], current: [read] }), 1);
  assert.equal(unreadChats({ ...base, sidebar: [read], current: [chat] }), 0);
});

const NOW = 1_800_000_000_000;
const entry = (over: Partial<NoticeEntry> = {}): NoticeEntry => ({ kind: "reply", where: "chat", title: "Trip", at: NOW, profile: "default", id: "c1", ...over });

test("a second notice about the same chat moves its entry to the top", () => {
  let log = addNotice([], entry({ at: NOW - 5000 }), NOW);
  log = addNotice(log, entry({ id: "c2", at: NOW - 3000 }), NOW);
  log = addNotice(log, entry({ at: NOW }), NOW);
  assert.deepEqual(log.map((e) => e.id), ["c1", "c2"]);
  assert.equal(log[0].at, NOW);
});

test("a reply and a request in one chat are two entries", () => {
  const log = addNotice(addNotice([], entry(), NOW), entry({ kind: "ask" }), NOW);
  assert.equal(log.length, 2);
});

test("the same id under another bot, or as a report, is another target", () => {
  assert.notEqual(targetKey(entry()), targetKey(entry({ profile: "researcher" })));
  assert.notEqual(targetKey(entry()), targetKey(entry({ where: "report" })));
});

test("the log keeps two hundred entries and thirty days", () => {
  const many = Array.from({ length: LOG_MAX + 20 }, (_, i) => entry({ id: `c${i}`, at: NOW - i }));
  const kept = pruneLog(many, NOW);
  assert.equal(kept.length, LOG_MAX);
  assert.equal(kept[0].id, "c0");
  const aged = pruneLog([entry({ id: "old", at: NOW - LOG_MAX_AGE_MS - 1 }), entry({ id: "new" })], NOW);
  assert.deepEqual(aged.map((e) => e.id), ["new"]);
});

test("a title is kept on one line and short", () => {
  const [kept] = addNotice([], entry({ title: `  Daily\n news  ${"x".repeat(300)}` }), NOW);
  assert.ok(kept.title.startsWith("Daily news x"));
  assert.equal(kept.title.length, 120);
});

test("what storage holds is believed only when it is a notice", () => {
  assert.deepEqual(parseLog(null), []);
  assert.deepEqual(parseLog("{not json"), []);
  assert.deepEqual(parseLog('{"kind":"reply"}'), []);
  const raw = JSON.stringify([
    entry(),
    { ...entry(), kind: "other" },
    { ...entry(), id: "" },
    { ...entry(), at: "now" },
    // Words of a reply that some other writer put there are not carried along.
    { ...entry({ id: "c9" }), body: "secret words" },
  ]);
  const parsed = parseLog(raw);
  assert.deepEqual(parsed.map((e) => e.id), ["c1", "c9"]);
  assert.deepEqual(Object.keys(parsed[1]).sort(), ["at", "id", "kind", "profile", "title", "where"]);
});

const item = (over: Partial<NoticeItem>): NoticeItem => ({ kind: "reply", where: "chat", title: "t", profile: "default", id: "x", ...over });

test("what waits for an answer comes first, then reports, replies and group chats", () => {
  const ordered = orderUnread([
    item({ kind: "room", where: "room", id: "r", at: 900 }),
    item({ kind: "reply", id: "old", at: 100 }),
    item({ kind: "report", where: "report", id: "rep", at: 50 }),
    item({ kind: "reply", id: "new", at: 200 }),
    item({ kind: "ask", id: "ask", at: 1 }),
  ]);
  assert.deepEqual(ordered.map((i) => i.id), ["ask", "rep", "new", "old", "r"]);
});

test("one row per kind and target", () => {
  const ordered = orderUnread([item({ id: "a", title: "first" }), item({ id: "a", title: "second" }), item({ id: "a", kind: "ask" })]);
  assert.deepEqual(ordered.map((i) => `${i.kind}:${i.title}`), ["ask:t", "reply:first"]);
});

test("recent leaves out what is still unread", () => {
  const log = [entry({ id: "c1" }), entry({ id: "c2" }), entry({ id: "c1", profile: "researcher" })];
  const recent = recentOf(log, [item({ id: "c1" })]);
  assert.deepEqual(recent.map((e) => `${e.profile}/${e.id}`), ["default/c2", "researcher/c1"]);
});

test("the first look at a source is not news", () => {
  assert.deepEqual(newKeys(null, ["a", "b"]), []);
  assert.deepEqual(newKeys(new Set(["a"]), ["a", "b"]), ["b"]);
});

test("a chat seen for the first time is remembered where it stands", () => {
  const { fresh, next, changed } = unseen({}, "bot:", [{ key: botKey("researcher"), mark: 100 }]);
  assert.deepEqual(fresh, []);
  assert.deepEqual(next, { "bot:researcher": 100 });
  assert.ok(changed);
});

test("a chat that moved past its mark is news until it is seen", () => {
  const marks = { "bot:researcher": 100, "bot:writer": 50 };
  const now = [
    { key: botKey("researcher"), mark: 160 },
    { key: botKey("writer"), mark: 50 },
  ];
  const { fresh, next, changed } = unseen(marks, "bot:", now);
  assert.deepEqual(fresh, ["bot:researcher"]);
  assert.deepEqual(next, marks);
  assert.equal(changed, false);
  assert.deepEqual(unseen({ ...marks, "bot:researcher": 160 }, "bot:", now).fresh, []);
});

test("marks of what is gone are forgotten, other kinds are left alone", () => {
  const marks = { "bot:gone": 1, "bot:here": 2, [roomKey("r1", 3)]: 9 };
  const { next, changed } = unseen(marks, "bot:", [{ key: botKey("here"), mark: 2 }]);
  assert.deepEqual(next, { "bot:here": 2, "room:r1:3": 9 });
  assert.ok(changed);
});

test("a room whose authority changed hands starts from where it stands", () => {
  const marks = { [roomKey("r1", 1)]: 40 };
  const { fresh, next } = unseen(marks, "room:", [{ key: roomKey("r1", 2), mark: 3 }]);
  assert.deepEqual(fresh, []);
  assert.deepEqual(next, { "room:r1:2": 3 });
});

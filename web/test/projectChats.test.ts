import { test } from "node:test";
import assert from "node:assert/strict";
import type { SessionRow } from "../src/api";
import { expandedChats } from "../src/projectChats";

const chat = (id: string, last_active: number, extra: Partial<SessionRow> = {}) => ({ id, last_active, ...extra }) as SessionRow;

test("a project's whole list follows the chats list after it was read", () => {
  const full = [chat("a", 30, { title: "old title" }), chat("b", 20), chat("c", 10)];
  // Since "Show all": a was renamed and answered, d was made, c was pinned (shown elsewhere).
  const fresh = chat("a", 50, { title: "new title", unread: true });
  const made = chat("d", 40);
  const byId = new Map([fresh, made].map((row) => [row.id, row]));
  const shown = expandedChats(full, [fresh, made], byId, new Set(["c"]));
  assert.deepEqual(shown.map((row) => row.id), ["a", "d", "b"]);
  assert.equal(shown[0].title, "new title");
  assert.equal(shown[0].unread, true);
});

test("each chat is listed once, newest first, whatever the two lists hold", () => {
  const shown = expandedChats([chat("a", 1), chat("b", 5)], [chat("b", 5), chat("a", 1)], new Map(), new Set());
  assert.deepEqual(shown.map((row) => row.id), ["b", "a"]);
  assert.deepEqual(expandedChats([], [], new Map(), new Set()), []);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import type { SessionRow } from "../src/api";
import { expandedChats, moveTargets } from "../src/projectChats";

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

test("a chat moves to any project with a folder but its own, each folder once", () => {
  const tree = [
    { id: "p1", label: "App", path: "/srv/app", sessionIds: ["c1"] },
    { id: "p2", label: "Site", path: "/srv/site", sessionIds: [] },
    { id: "auto", label: "lib", isAuto: true, repos: [{ path: "/srv/lib" }] },
    { id: "dup", label: "Site again", path: "/srv/site" },
    { id: "none", label: "No project", isNoProject: true, sessionIds: ["c2"] },
    { id: "empty", label: "Folderless", path: " " },
  ];
  assert.deepEqual(moveTargets(tree, "c1").map((p) => p.id), ["p2", "auto"]);
  assert.deepEqual(moveTargets(tree, "c2").map((p) => p.path), ["/srv/app", "/srv/site", "/srv/lib"]);
});

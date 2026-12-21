import { test } from "node:test";
import assert from "node:assert/strict";
import { homeTabs, move, readMenu, tabsFor } from "../src/menu";

test("menu order survives hiding, restoring and a malformed preference", () => {
  assert.deepEqual(readMenu("{").order, homeTabs);
  const menu = readMenu('{"order":["files","other","files","chats","settings"],"hidden":["files","chats","settings"]}');
  assert.deepEqual(menu.order, ["files", "chats", "inbox", "jobs", "boards"]);
  assert.deepEqual(menu.hidden, ["files"]);
  assert.deepEqual(tabsFor(menu, "files").shown, [...menu.order, "settings"]);
  assert.deepEqual(tabsFor(menu, "chats").shown, ["chats", "inbox", "jobs", "boards", "more", "settings"]);
  const moved = move(menu, "boards", 0);
  assert.deepEqual(readMenu(JSON.stringify(moved)), moved);
  assert.equal(move(moved, "boards", -1), moved);
});

test("the current hidden destination stays visible and has only one badge owner", () => {
  const menu = readMenu('{"hidden":["boards","inbox","jobs","files"]}');
  assert.deepEqual(tabsFor(menu, "inbox"), {
    shown: ["chats", "inbox", "more", "settings"], overflow: ["files", "jobs", "boards"],
  });
  assert.deepEqual(tabsFor(menu, "chats").overflow, ["inbox", "files", "jobs", "boards"]);
});

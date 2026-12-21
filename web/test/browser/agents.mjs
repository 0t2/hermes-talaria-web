import { test } from "node:test";
import assert from "node:assert/strict";
import { openSite, deferred, openHistory } from "./site.mjs";

test("opening the fixed chat clears only its dot, leaving hidden replies on Show more and the fold control", async t => {
  const patches = [];
  const { page } = await openSite(t, {
    intercept(method, path) {
      if (path === "/api/sessions") {
        const sessions = ["fixed", "recent", "older", "other", "last"].map((id, i) => ({
          id, title: id, source: "gui", last_active: 100 - i, message_count: 1,
          unread: id === "fixed" ? !patches.length : id === "last" || id === "recent",
        }));
        return { json: { sessions, total: sessions.length } };
      }
      if (path.endsWith("/mutation-snapshot")) return { json: { runtime_revision: 2, runtime_generation: null } };
      if (path.endsWith("/messages")) return { json: { session_id: "fixed", messages: [{ role: "assistant", content: "Fixed reply" }] } };
      if (method === "PATCH") { patches.push(path); return { json: {} }; }
    },
    rpc(method, params) {
      if (method === "profiles.list") return { result: { profiles: [
        { name: "default", is_default: true, canonical_session: { id: "fixed", message_count: 1 } },
      ] } };
      if (method === "session.list") return { result: { sessions: [{ title: "Bot Chat", id: "fixed" }] } };
      if (method === "session.resume") return { result: { session_id: params.session_id, stored_session_id: params.session_id } };
    },
  });
  const group = page.locator(".tl-agent-block").first();
  const dot = group.locator(".tl-bot-row .tl-dot");
  const more = group.locator(".tl-feed-more");
  const toggle = group.locator(".tl-agent [aria-expanded]").last();
  await dot.waitFor();
  await more.getByText("1", { exact: true }).waitFor();
  await Promise.all([page.waitForRequest(r => r.method() === "PATCH"), group.locator(".tl-bot-row").click()]);
  await dot.waitFor({ state: "detached" });
  assert.equal(await group.locator(".tl-nested .tl-dot").count(), 1);
  await toggle.click();
  await toggle.getByText("2", { exact: true }).waitFor();
  assert.equal(await dot.count(), 0);
  await toggle.click();
  await more.click();
  await group.getByText("last", { exact: true }).waitFor();
  assert.equal(await group.locator(".tl-nested .tl-dot").count(), 2);
  assert.equal(await more.count(), 0);
  assert.deepEqual(patches, ["/api/sessions/fixed"]);
});

test("older pages count unread topics once, skipping pins, running chats and pending requests", async t => {
  const { page } = await openSite(t, {
    intercept(method, path, params) {
      if (path !== "/api/sessions") return;
      const offset = Number(params.get("offset"));
      const sessions = Array.from({ length: Math.min(100, 207 - offset) }, (_, i) => ({
        id: String(offset + i), title: "Chat " + (offset + i), source: "gui", last_active: 999 - offset - i,
        unread: [60, 80, 100, 204].includes(offset + i),
      }));
      sessions.push({ id: "pin", title: "Pin", unread: true, pinned: true, last_active: 10 });
      return { json: { sessions, total: 208 } };
    },
    rpc(method) {
      if (method === "profiles.list") return { result: { profiles: [{ name: "default", is_default: true }] } };
      if (method === "session.active_list") return { result: { sessions: [
        { session_key: "60", status: "waiting" }, { session_key: "80", status: "working" },
      ] } };
    },
  });
  const group = page.locator(".tl-agent-block").first();
  await group.locator(".tl-feed-more .tl-topic-count").filter({ hasText: /^2$/ }).waitFor();
  await group.locator(".tl-bot-row .tl-dot-waiting").waitFor();
  assert.equal(await group.locator(".tl-bot-row .tl-dot:not(.tl-dot-waiting)").count(), 0);
});

test("each agent shows its active hour or latest three, regardless of height, and keeps its own tags and folds", async t => {
  const { page } = await openSite(t, {
    intercept(method, path, params) {
      if (path === "/api/sessions/search") {
        return { json: { results: [{ session_id: "same", title: "Distant chat" }] } };
      }
      if (path !== "/api/sessions") return;
      const name = params.get("profile") || "default";
      const active = name === "writer" ? 6 : name === "reader" ? 1 : 0;
      const sessions = Array.from({ length: 20 }, (_, i) => ({
        id: String(i), title: name + " item " + i, source: "gui", last_active: i < active ? Date.now() / 1000 - 60 * (i + 1) : 100 - i, message_count: 1,
      }));
      return { json: { sessions, total: sessions.length } };
    },
    rpc(method, params) {
      if (method === "profiles.list") return { result: { profiles: [
        { name: "default", is_default: true }, { name: "writer" }, { name: "reader" },
      ] } };
      if (method === "projects.tree") return { result: { projects: params.profile === "writer"
        ? [{ id: "book", label: "Book", sessionIds: ["0", "3", "4"] }]
        : params.profile === "reader" ? [{ id: "book", label: "All filed", sessionIds: Array.from({ length: 20 }, (_, i) => String(i)) }] : [] } };
    },
  });
  await page.setViewportSize({ width: 1240, height: 720 });
  const groups = page.locator(".tl-agent-block");
  const writer = groups.nth(1);
  const toggle = writer.locator(".tl-agent [aria-expanded]").last();
  await writer.getByText("Book").first().waitFor();
  assert.equal(await groups.first().getByText("Book").count(), 0);
  await groups.last().getByText("All filed").first().waitFor();
  await groups.last().getByText("reader item 0", { exact: true }).waitFor();
  assert.equal(await groups.last().getByText("reader item 19", { exact: true }).count(), 0);
  const counts = () => groups.evaluateAll(blocks => blocks.map(block => block.querySelectorAll(".tl-nested").length));
  assert.deepEqual(await counts(), [3, 6, 1]);
  await page.setViewportSize({ width: 1240, height: 1200 });
  assert.deepEqual(await counts(), [3, 6, 1]);
  assert.deepEqual((await writer.locator(".tl-nested .tl-bot-name").allTextContents()).slice(0, 4),
    ["writer item 0", "writer item 1", "writer item 2", "writer item 3"]);
  assert.equal(await writer.locator(".tl-nested").first().locator(".tl-project-tag").textContent(), "Book");
  assert.equal(await writer.locator(".tl-nested[aria-expanded]").count(), 0);
  await toggle.click();
  await page.reload();
  await groups.last().locator(".tl-nested").first().waitFor();
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  await page.locator(".tl-command-search").click();
  const search = page.getByRole("combobox");
  await page.getByRole("option", { name: /Projects and history/ }).waitFor();
  await search.fill("Book");
  await page.getByText("writer item 3", { exact: true }).waitFor();
  await search.fill("writer item 19");
  await page.getByText("writer item 19", { exact: true }).waitFor();
  await search.fill("Distant");
  await page.locator(".tl-jump-row").filter({ hasText: "Distant chat" }).nth(2).waitFor();
  assert.equal(await page.locator(".tl-jump-row").filter({ hasText: "Distant chat" }).count(), 3);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  await search.fill("New bot");
  await search.press("Enter");
  await page.getByRole("dialog", { name: "New bot" }).waitFor();
  await page.keyboard.press("Escape");
  await toggle.click();
  await writer.locator(".tl-feed-more").click();
  assert.ok(await writer.locator(".tl-nested").count() > 10);
  await page.locator(".tl-mode-choice").click();
  await page.getByRole("menuitemradio", { name: "Recent" }).click();
  await groups.first().waitFor({ state: "detached" });
  await page.locator(".tl-topic").first().waitFor();
});

test("on a narrow screen search opens history over a chat and can open the new project form again", async t => {
  const { page } = await openSite(t, { lastChat: true, locale: "zh-TW" });
  await page.setViewportSize({ width: 375, height: 760 });
  await page.locator(".tl-composer textarea").waitFor();
  const search = page.getByRole("combobox");
  await page.keyboard.press("Control+k");
  await search.fill("資料夾");
  await page.getByRole("option", { name: /專案與歷史紀錄/ }).click();
  await page.locator(".tl-history-return").waitFor();
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press("Control+k");
    await page.locator(".tl-jump input").fill("新增");
    await page.getByRole("option", { name: "新專案", exact: true }).click();
    await page.getByRole("dialog", { name: "新專案" }).waitFor();
    await page.keyboard.press("Escape");
  }
});

test("Search and agent shortcuts greet the correct profile without sending a message", async t => {
  const calls = [];
  const { page } = await openSite(t, {
    // The initial render can draw a greeting before the saved chat opens.
    // Start outside the dawn period so 07:00 always begins a fresh round.
    initialHour: 14,
    lastChat: true, profile: "writer",
    rpc(method) {
      calls.push(method);
      if (method === "profiles.list") return { result: { profiles: [
        { name: "default", is_default: true }, { name: "writer", display_name: "My writer" },
      ] } };
    },
  });
  await page.locator(".tl-composer textarea").waitFor();
  const setHour = async hour => page.clock.setFixedTime(new Date(await page.evaluate(h => new Date().setHours(h, 0, 0, 0), hour)));
  await setHour(7);
  const header = page.locator(".tl-feed-view");
  await header.waitFor();
  assert.equal(await header.getByRole("button", { name: "New chat", exact: true }).count(), 0);
  await page.locator(".tl-command-search").click();
  await page.getByRole("option", { name: "New chat", exact: true }).click();
  await page.locator(".tl-start-folder").waitFor();
  await page.waitForFunction(() => document.activeElement?.matches(".tl-composer textarea"));
  assert.equal(await page.getByRole("menu").count(), 0);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("talaria:profile")).name), "writer");
  const profile = page.locator(".tl-welcome-profile");
  await profile.getByText("My writer", { exact: true }).waitFor();
  assert.equal(await profile.textContent(), "My writer · @writer");
  const greeting = page.locator(".tl-welcome h2");
  const initial = await greeting.innerText();
  assert.match(initial, /morning|small step|plan the day/i);
  await setHour(23);
  await page.locator(".tl-composer textarea").fill("A draft");
  assert.equal(await greeting.innerText(), initial);
  const other = page.locator(".tl-agent-block").filter({ hasText: "default" });
  await other.hover();
  await other.locator(".tl-agent-add").click();
  await profile.getByText("default", { exact: true }).waitFor();
  assert.equal(await profile.textContent(), "default");
  const night = await greeting.innerText();
  assert.match(night, /late|jot down|this hour/i);
  await page.keyboard.press("Control+Shift+o");
  await profile.getByText("@writer").waitFor();
  assert.notEqual(await greeting.innerText(), night);
  assert.ok(!calls.includes("session.create") && !calls.includes("prompt.submit"));
  await page.setViewportSize({ width: 375, height: 760 });
  await greeting.waitFor();
  assert.ok(await greeting.evaluate(el => el.scrollWidth <= el.clientWidth));
});

test("a new chat follows the gateway launch profile when the switcher has no selection", async t => {
  const { page } = await openSite(t, {
    lastChat: true,
    rpc(method) {
      if (method === "profiles.list") return { result: { profiles: [
        { name: "default" }, { name: "studio", display_name: "Design", is_default: true },
      ] } };
    },
  });
  await page.locator(".tl-composer textarea").waitFor();
  await page.keyboard.press("Control+Shift+o");
  const identity = page.locator(".tl-welcome-profile");
  await identity.getByText("@studio", { exact: true }).waitFor();
  assert.equal(await identity.textContent(), "Design · @studio");
  const first = await page.locator(".tl-welcome h2").innerText();
  await page.keyboard.press("Control+Shift+o");
  await page.waitForFunction(previous => document.querySelector(".tl-welcome h2")?.textContent !== previous, first);
  assert.equal(await identity.textContent(), "Design · @studio");
});

async function delayedDeletion(t) {
  const finish = deferred();
  const calls = [];
  const deleted = new Set();
  const { page } = await openSite(t, {
    messages: [{ id: 1, role: "user", content: "Original" }],
    async intercept(method, path, params) {
      const profile = params.get("profile") || "default";
      if (path === "/api/sessions") {
        const sessions = deleted.has(profile) ? [] : [{ id: "example", title: profile + " topic",
          source: "gui", last_active: Date.now() / 1000, message_count: 1 }];
        return { json: { sessions, total: sessions.length } };
      }
      if (path.endsWith("/mutation-snapshot")) return { json: { runtime_revision: 1, runtime_generation: 1 } };
      if (method === "DELETE") {
        calls.push(profile);
        const status = await finish.promise;
        if (status === 200) deleted.add(profile);
        return { status, json: {} };
      }
    },
    rpc(method, params) {
      if (method === "profiles.list") return { result: { profiles: [{ name: "default", is_default: true }, { name: "writer" }] } };
      if (method === "session.resume") return { result: { session_id: params.session_id, stored_session_id: params.session_id } };
    },
  });
  const row = profile => page.locator(".tl-nested").filter({ hasText: profile + " topic" });
  const ask = async target => {
    await target.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  };
  const confirm = () => page.getByRole("button", { name: "Confirm", exact: true }).click();
  return { page, calls, finish, row, ask, confirm };
}

test("deleting the open topic switches immediately to its agent and keeps the new draft", async t => {
  const { page, calls, finish, row, ask, confirm } = await delayedDeletion(t);
  const writer = row("writer");
  await writer.click();
  await page.getByText("Original", { exact: true }).waitFor();
  await ask(writer);
  await page.keyboard.press("Escape");
  assert.equal(await writer.getAttribute("aria-current"), "true");
  assert.deepEqual(calls, []);
  await ask(writer);
  await confirm();
  await writer.locator(".tl-deleting .tl-spinner").waitFor();
  assert.ok(await writer.isDisabled());
  assert.ok(await row("default").isEnabled());
  await page.locator(".tl-welcome-profile").getByText("writer", { exact: true }).waitFor();
  const draft = page.locator(".tl-composer textarea");
  await draft.fill("next");
  finish.resolve(200);
  await writer.waitFor({ state: "detached" });
  assert.deepEqual(calls, ["writer"]);
  assert.equal(await draft.inputValue(), "next");
  assert.equal(await row("default").count(), 1);
});

test("a failed history deletion unlocks the row without replacing an unrelated conversation", async t => {
  const { page, calls, finish, row, ask, confirm } = await delayedDeletion(t);
  await row("writer").click();
  await page.getByText("Original", { exact: true }).waitFor();
  const draft = page.locator(".tl-composer textarea");
  await draft.fill("do not lose");
  await openHistory(page);
  const target = page.locator(".tl-row-wrap").filter({ hasText: "default topic" }).locator(".tl-row");
  await ask(target);
  await confirm();
  await target.getByText("Deleting…").waitFor();
  assert.ok(await target.isDisabled());
  assert.equal(await draft.inputValue(), "do not lose");
  finish.resolve(409);
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  assert.ok(await target.isEnabled());
  assert.equal(await draft.inputValue(), "do not lose");
  assert.deepEqual(calls, ["default"]);
});

test("pins stay in creation order in Agents, Recent and history after an older pin gets a reply", async t => {
  let reply = false;
  const { page } = await openSite(t, {
    intercept(method, path) {
      if (path !== "/api/sessions") return;
      const sessions = ["Old pin", "New pin", "Old chat", "New chat"].map((title, index) => ({
        id: String(index), title, source: "gui", message_count: 2, pinned: index < 2,
        started_at: 10 + index, last_active: (reply ? [60, 20, 50, 30] : [10, 20, 25, 30])[index],
      })).sort((a, b) => b.last_active - a.last_active);
      return { json: { sessions, total: sessions.length } };
    },
    rpc(method) {
      if (method === "profiles.list") return { result: { profiles: [{ name: "default", is_default: true }] } };
    },
  });
  const topics = page.locator(".tl-topic .tl-bot-name");
  await topics.nth(3).waitFor();
  assert.deepEqual(await topics.allTextContents(), ["New pin", "Old pin", "New chat", "Old chat"]);
  reply = true;
  await page.reload();
  await topics.nth(3).waitFor();
  const expected = ["New pin", "Old pin", "Old chat", "New chat"];
  assert.deepEqual(await topics.allTextContents(), expected);
  await page.locator(".tl-mode-choice").click();
  await page.getByRole("menuitemradio", { name: "Recent" }).click();
  assert.deepEqual(await topics.allTextContents(), expected);
  await openHistory(page);
  const history = page.locator(".tl-row-wrap .tl-row-title");
  await history.nth(1).waitFor();
  assert.deepEqual((await history.allTextContents()).slice(0, 2), expected.slice(0, 2));
});

test("chat has no footer and tool pickers leave the default and draft alone", async t => {
  const files = deferred(), jobs = deferred(), inbox = deferred();
  const { page } = await openSite(t, {
    rpc(method, params) {
      if (method === "profiles.list") return { result: { profiles: [{ name: "default", is_default: true }, { name: "writer" }] } };
      if (method === "inbox.list" && params.profile === "writer") inbox.resolve();
    },
    intercept(method, path, params) {
      if (path === "/api/fs/default-cwd") {
        if (params.get("profile") === "writer") files.resolve();
        return { json: { cwd: "/tmp" } };
      }
      if (path === "/api/cron/jobs" && params.get("profile") === "writer") jobs.resolve();
    },
  });
  const tab = title => page.locator('.tl-mode button[title="' + title + '"]').click();
  const picker = page.locator(".tl-list > .tl-profile-picker select:visible");
  const draft = page.locator(".tl-composer textarea");
  assert.equal(await page.locator(".tl-list-foot, .tl-profile-button").count(), 0);
  await draft.fill("My draft");
  await tab("Files");
  await picker.selectOption("writer");
  await files.promise;
  await tab("Routines");
  await page.locator(".tl-tool-jobs").waitFor();
  assert.equal(await picker.inputValue(), "default");
  await picker.selectOption("writer");
  await Promise.all([inbox.promise, jobs.promise]);
  await tab("Files");
  await page.locator(".tl-tool-files").waitFor();
  assert.equal(await picker.inputValue(), "writer");
  await tab("Chats");
  assert.equal(await draft.inputValue(), "My draft");
  await tab("Settings");
  const agent = page.getByRole("combobox", { name: "Default agent" });
  assert.equal(await agent.inputValue(), "default");
  assert.equal(await page.getByRole("link", { name: "Hermes Webapp" }).getAttribute("href"), "/");
  await agent.selectOption("writer");
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("talaria:profile"))?.name === "writer");
  assert.equal(await draft.inputValue(), "");
  await agent.selectOption("default");
  await page.waitForFunction(() => document.querySelector(".tl-composer textarea")?.value === "My draft");
  await page.locator(".tl-mgmt-close").click();
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox").fill("Hermes Webapp");
  await page.getByRole("option", { name: /Hermes Webapp/ }).waitFor();
});

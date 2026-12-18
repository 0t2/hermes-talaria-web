import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { button, openHistory, deferred, noProxyBody, openSite, origin, proxyPage } from "./site.mjs";

const tab = (page, name) => page.getByRole("tab", { name, exact: true }).click();

const setVisible = (page, value) => page.evaluate((shown) => {
  // Headless Chrome keeps every test page visible, including background tabs.
  Object.defineProperty(document, "hidden", { configurable: true, value: !shown });
  Object.defineProperty(document, "visibilityState", { configurable: true, value: shown ? "visible" : "hidden" });
  document.dispatchEvent(new Event("visibilitychange"));
}, value);

test("a static server's HTML 404 gives one recovery action on every tab without forgetting the chat", async (t) => {
  const { page, banner } = await openSite(t, { down: true, lastChat: true });
  assert.match(await banner.innerText(), /Not connected to Hermes/);
  assert.match(await banner.locator("a").getAttribute("href"), /README\.md#hermes-connection$/);
  for (const [name, action] of [
    ["Chats", null], ["Files", "Upload"], ["Routines", "New job"], ["Boards", "New task"],
  ]) {
    await tab(page, name);
    if (action) {
      await button(page, action).waitFor();
      assert.equal(await button(page, action).isDisabled(), true, name);
    } else {
      assert.equal(await page.locator(".tl-feed-view").getByRole("button", { name: "New chat" }).count(), 0);
    }
    assert.equal(await page.locator(".tl-new-entry:enabled").count(), 0, name);
    assert.equal(await page.getByRole("alert").count(), 1, name);
    assert.equal(await page.locator(".tl-note.tl-error:visible").count(), 0, name);
    await noProxyBody(page);
  }
  await button(page, "Settings").click();
  await tab(page, "Bots");
  assert.equal(await button(page, "New bot").isDisabled(), true);
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("talaria:last-chat:"))?.id), "example");
  await page.setViewportSize({ width: 375, height: 750 });
  assert.ok(await banner.evaluate((node) => node.scrollWidth <= node.clientWidth && node.offsetHeight < 180));
  await button(banner, "Retry").waitFor();
});

test("a proxy fallback returning HTML with status 200 gives the localized setup link", async (t) => {
  const { page, banner } = await openSite(t, { down: true, proxyStatus: 200, locale: "zh-TW" });
  assert.match(await banner.innerText(), /無法連線至 Hermes/);
  const link = banner.getByRole("link", { name: "安裝步驟 3" });
  assert.match(await link.getAttribute("href"), /docs\/README\.zh-TW\.md#hermes-connection$/);
  await noProxyBody(page);
});

test("a socket outage leaves the draft in place and Enter cannot bypass the disabled Send button", async (t) => {
  let blocked = false;
  const { page, state, banner } = await openSite(t, {
    intercept(method, path) {
      if (blocked && path === "/api/auth/ws-ticket") return proxyPage;
    },
  });
  const box = page.locator(".tl-composer textarea");
  const draft = "draft while reconnecting";
  await box.fill(draft);
  blocked = true;
  await state.socket.close();
  await banner.getByText(/Automatically reconnecting/).waitFor();
  assert.equal(await banner.locator("a").count(), 0);
  assert.equal(await button(page, "Send").isDisabled(), true);
  await box.press("Enter");
  assert.equal(await box.inputValue(), draft);
  blocked = false;
  await button(banner, "Retry").click();
  await banner.waitFor({ state: "hidden" });
  assert.equal(await box.inputValue(), draft);
  assert.equal(await button(page, "Send").isEnabled(), true);
});

test("HTTP recovers on its own even if the socket came back first", async (t) => {
  let blocked = false;
  let probes = 0;
  const { page, state, banner } = await openSite(t, {
    intercept(method, path) {
      if (blocked && path === "/api/auth/me") {
        probes++;
        return proxyPage;
      }
    },
  });
  const input = page.locator(".tl-composer textarea");
  await input.fill("keep my draft");
  const socket = state.socket;
  state.down = true;
  socket.send(JSON.stringify({ jsonrpc: "2.0", method: "event", params: { type: "sessions.changed", payload: {} } }));
  await banner.waitFor();
  blocked = true;
  state.down = false;
  const firstProbe = page.waitForResponse("**/api/auth/me");
  await socket.close();
  await firstProbe;
  assert.ok(probes > 0);
  await banner.getByText(/Automatically reconnecting/).waitFor();
  blocked = false;
  await banner.waitFor({ state: "hidden" });
  assert.notEqual(state.socket, socket);
  assert.equal(await input.inputValue(), "keep my draft");
  assert.equal(await button(page, "Send").isEnabled(), true);
});

test("Retry recovers the open tab, and a second outage keeps a job draft without submitting it", async (t) => {
  let writes = 0;
  const { page, state, banner } = await openSite(t, {
    down: true,
    intercept(method, path) {
      if (method === "POST" && path === "/api/cron/jobs") {
        writes++;
        return proxyPage;
      }
    },
  });
  await tab(page, "Routines");
  await button(page, "New job").waitFor();
  state.down = false;
  await button(banner, "Retry").click();
  await banner.waitFor({ state: "hidden" });
  await button(page, "New job").click();
  const form = page.locator(".tl-form");
  const draft = form.locator("textarea");
  await form.getByPlaceholder("0 9 * * *").fill("0 9 * * *");
  await draft.fill("my unsent schedule");
  state.down = true;
  await state.socket.close();
  await banner.waitFor();
  assert.equal(await button(form, "Create").isDisabled(), true);
  state.down = false;
  await button(banner, "Retry").click();
  await banner.waitFor({ state: "hidden" });
  assert.equal(await draft.inputValue(), "my unsent schedule");
  assert.equal(writes, 0);
  await button(form, "Create").click();
  await form.locator(".tl-error").filter({ hasText: /POST \/api\/cron\/jobs.*404/ }).waitFor();
  assert.equal(writes, 1);
  assert.equal(await draft.inputValue(), "my unsent schedule");
  await noProxyBody(page);
});

test("failed template and bot requests show their operation and status without the proxy page", async (t) => {
  const { page } = await openSite(t, {
    intercept(method, path) {
      if (path === "/api/cron/blueprints" || (path === "/api/profiles" && method === "POST")) return proxyPage;
    },
  });
  await tab(page, "Routines");
  await button(page, "From a template").click();
  await page.locator(".tl-error").filter({ hasText: /GET \/api\/cron\/blueprints.*404/ }).waitFor();
  await noProxyBody(page);
  await button(page, "Settings").click();
  await tab(page, "Bots");
  await button(page, "New bot").click();
  const form = page.getByRole("dialog", { name: "New bot" });
  await form.getByPlaceholder("Research Bot").fill("Research Bot");
  await form.locator("input").nth(1).fill("research");
  await button(form, "Create").click();
  await form.locator(".tl-error").filter({ hasText: /POST \/api\/profiles.*404/ }).waitFor();
  assert.equal(await form.getByPlaceholder("Research Bot").inputValue(), "Research Bot");
  await noProxyBody(page);
});

test("an expired sign-in keeps the editor and offers a local sign-in instead of Retry", async (t) => {
  const { page, state, banner } = await openSite(t);
  await tab(page, "Routines");
  await button(page, "New job").click();
  const form = page.locator(".tl-form");
  await form.getByPlaceholder("0 9 * * *").fill("0 9 * * *");
  await form.locator("textarea").fill("keep this");
  state.signedOut = true;
  await button(form, "Create").click();
  const link = page.getByRole("link", { name: "Sign in", exact: true });
  await link.waitFor();
  assert.equal(new URL(await link.getAttribute("href")).origin, origin);
  assert.equal(await link.getAttribute("target"), "_blank");
  assert.equal(await banner.count(), 0);
  assert.equal(await form.locator("textarea").inputValue(), "keep this");
  assert.equal(await button(form, "Create").isDisabled(), true);
});

test("Settings can open a versioned bug report even when the gateway is unreachable", async (t) => {
  const { page } = await openSite(t, { down: true });
  await button(page, "Settings").click();
  const report = page.getByRole("link", { name: /Report a bug on GitHub/ });
  await report.waitFor();
  const url = new URL(await report.getAttribute("href"));
  assert.equal(url.origin + url.pathname, "https://github.com/0t2/hermes-talaria-web/issues/new");
  const { version } = JSON.parse(readFileSync("package.json", "utf8"));
  assert.deepEqual(Object.fromEntries(url.searchParams), { template: "bug_report.yml", talaria: version });
});

test("a late RPC error after switching chats leaves both replay attempts available", { timeout: 20_000 }, async (t) => {
  const sessions = ["first", "second"].map((id) => ({ id, title: id, source: "gui", started_at: 1_720_000_000 }));
  const opened = deferred();
  const switched = deferred();
  const previous = deferred();
  const recovered = deferred();
  const busy = { error: { code: 4009, message: "session busy" } };
  const replays = [];
  const { page, state } = await openSite(t, {
    intercept(method, path) {
      if (path === "/api/sessions") return { json: { sessions, total: sessions.length } };
      if (/^\/api\/sessions\/(first|second)\/messages$/.test(path)) return { json: { messages: [] } };
    },
    rpc(method, params, respond) {
      if (method === "session.resume") {
        const id = params.session_id;
        respond({ result: { session_id: id, stored_session_id: id, replay_epoch: "e", last_sequence: 4 } });
        if (id === "first") opened.resolve();
        else if (replays.length === 1) switched.resolve();
        else recovered.resolve();
        return null;
      }
      if (method !== "session.events.since") return;
      replays.push([params.session_id, params.last_seen]);
      if (params.session_id === "first") {
        previous.resolve(respond);
        return null;
      }
      return replays.length === 2 ? busy : { result: { events: [], epoch: "e", latest_seq: 4 } };
    },
  });
  const gap = (id) => state.socket.send(JSON.stringify({ jsonrpc: "2.0", method: "event", params: {
    type: "session.replay_gap", session_id: id, payload: {},
  } }));
  await openHistory(page);
  await page.getByText("first", { exact: true }).click();
  await opened.promise;
  gap("first");
  const refuse = await previous.promise;
  await page.getByText("second", { exact: true }).click();
  await switched.promise;
  refuse(busy);
  gap("second");
  await recovered.promise;
  assert.deepEqual(replays, [["first", 4], ["second", 4], ["second", 4]]);
});

test("a hidden Jobs tab folds a burst of changes into one read per list when it returns", async (t) => {
  const reads = [];
  const profiles = ["default", "work", "alice", "bob"];
  const shared = ["commands.catalog", "groups.list", "/api/cron/jobs"];
  const perProfile = ["/api/sessions", "inbox.list"];
  const record = (kind, profile) => {
    if (shared.includes(kind)) reads.push(kind);
    if (perProfile.includes(kind)) reads.push(kind + "/" + (profile || "default"));
  };
  const { page, state } = await openSite(t, {
    intercept(method, path, params) {
      record(path, params.get("profile"));
    },
    rpc(method, params) {
      record(method, params?.profile);
      if (method === "profiles.list") return { result: { profiles: profiles.map((name) => ({ name })) } };
      if (method === "inbox.list") return { result: { items: [] } };
    },
  });
  await tab(page, "Routines");
  await button(page, "New job").waitFor();
  await page.waitForLoadState("networkidle");
  const socket = state.socket;
  await setVisible(page, false);
  reads.length = 0;
  for (let i = 0; i < 12; i++) {
    for (const type of ["skills.changed", "cron.changed", "groups.changed", "sessions.changed"]) {
      socket.send(JSON.stringify({ jsonrpc: "2.0", method: "event", params: { type, payload: {} } }));
    }
  }
  // Wait past the longest debounce (1.5 s) on both sides of the visibility change.
  await page.waitForTimeout(1800);
  assert.deepEqual(reads, []);
  await setVisible(page, true);
  await page.waitForTimeout(1800);
  assert.equal(state.socket, socket);
  const expected = [...shared, ...perProfile.flatMap((kind) => profiles.map((name) => kind + "/" + name))];
  assert.deepEqual(reads.sort(), expected.sort());
});

test("falling back from a deleted bot does not retry its pending chat under the default profile", { timeout: 15_000 }, async (t) => {
  const started = deferred();
  const fallback = deferred();
  const blocked = deferred();
  const reads = [], resumes = [];
  const { page } = await openSite(t, {
    lastChat: true, profile: "gone",
    async intercept(method, path, params) {
      if (path === "/api/sessions" && params.get("profile") === "default") fallback.resolve();
      if (path !== "/api/sessions/example/messages") return;
      reads.push(params.get("profile"));
      if (reads.length === 1) {
        started.resolve();
        await blocked.promise;
      }
      return { json: { session_id: "example", messages: [] } };
    },
    rpc(method, params, respond) {
      if (method === "profiles.list") {
        started.promise.then(() => respond({ result: { profiles: [{ name: "default", is_default: true }] } }));
        return null;
      }
      if (method === "session.resume") {
        resumes.push([params.session_id, params.profile]);
        return { result: { session_id: params.session_id, stored_session_id: params.session_id } };
      }
    },
  });
  try {
    await fallback.promise;
  } finally {
    blocked.resolve();
  }
  await page.waitForLoadState("networkidle");
  assert.deepEqual(reads, ["gone"]);
  assert.deepEqual(resumes, []);
});

for (const hidden of [true, false]) {
  const mode = hidden ? "after returning to the tab" : "in the foreground";
  test("a reconnect refreshes each list once " + mode, { timeout: 15_000 }, async (t) => {
    const reads = [];
    const { page, state, banner } = await openSite(t, {
      intercept(method, path) {
        if (path === "/api/sessions" || path === "/api/cron/jobs") reads.push(path);
      },
      rpc(method) {
        if (method === "groups.list") reads.push(method);
      },
    });
    await tab(page, "Routines");
    await button(page, "New job").waitFor();
    await page.waitForLoadState("networkidle");
    const socket = state.socket;
    if (hidden) await setVisible(page, false);
    reads.length = 0;
    if (hidden) {
      for (const type of ["groups.changed", "sessions.changed", "cron.changed"]) {
        socket.send(JSON.stringify({ jsonrpc: "2.0", method: "event", params: { type, payload: {} } }));
      }
    }
    await socket.close();
    await banner.waitFor();
    await banner.waitFor({ state: "hidden" });
    assert.notEqual(state.socket, socket);
    if (hidden) {
      await page.waitForTimeout(400);
      assert.deepEqual(reads, []);
      await setVisible(page, true);
    }
    // Include the extra round a competing recovery handler would queue behind the first.
    await page.waitForTimeout(500);
    assert.deepEqual(reads.sort(), ["/api/cron/jobs", "/api/sessions", "groups.list"]);
  });
}

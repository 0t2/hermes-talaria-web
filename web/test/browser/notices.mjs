import { test } from "node:test";
import assert from "node:assert/strict";
import { deferred, openSite } from "./site.mjs";

async function fixtures(t, history) {
  const patches = [];
  const { page } = await openSite(t, {
    async intercept(method, path, params) {
      if (path === "/api/sessions" && params.get("profile") === "writer") {
        const sessions = ["draft", "approval"].map((id) => ({
          id, title: id, unread: true, source: "gui", started_at: 100, last_active: 200,
        }));
        return { json: { sessions, total: sessions.length } };
      }
      if (path.endsWith("/mutation-snapshot")) return { json: { runtime_revision: 2, runtime_generation: null } };
      if (path.endsWith("/messages")) {
        if (history) return history();
        return { json: { messages: [] } };
      }
      if (method === "PATCH") return { json: {} };
    },
    rpc(method, params) {
      if (method === "profiles.list") return { result: { profiles: [{ name: "default", is_default: true }, { name: "writer" }] } };
      if (method === "session.active_list" && params.profile === "writer") {
        return { result: { sessions: [{ id: "run", session_key: "approval", status: "waiting" }] } };
      }
      if (method === "session.resume") return { result: { session_id: params.session_id, stored_session_id: params.session_id } };
    },
  });
  page.on("request", (request) => {
    if (request.method() === "PATCH") patches.push([new URL(request.url()).pathname, request.postDataJSON().profile, request.postDataJSON().unread]);
  });
  const inboxTab = page.locator('.tl-mode button[title="Inbox"]:visible').first();
  await inboxTab.getByText("2").waitFor();
  return { page, inboxTab, patches };
}

test("a cross-bot reply stays unread until its history loads and writes to that profile only", { timeout: 20000 }, async (t) => {
  const started = deferred(), release = deferred();
  const { page, inboxTab, patches } = await fixtures(t, async () => {
    started.resolve();
    await release.promise;
    return { json: { session_id: "draft", messages: [{ role: "assistant", content: "Here is the draft" }] } };
  });
  await inboxTab.click();
  await page.locator(".tl-notices .tl-nitem-open").filter({ hasText: "draft" }).click();
  await started.promise;
  assert.deepEqual(patches, []);
  // Opening the reply can lower the count before the mutation snapshot arrives.
  const read = page.waitForRequest(request => request.method() === "PATCH");
  release.resolve();
  await Promise.all([read, inboxTab.getByText("1").waitFor()]);
  assert.deepEqual(patches, [["/api/sessions/draft", "writer", false]]);
});

test("opening a request leaves it pending and mark all skips it", async (t) => {
  const { page, inboxTab, patches } = await fixtures(t);
  await inboxTab.click();
  const panel = page.locator(".tl-notices");
  const ask = panel.locator(".tl-nitem-open").filter({ hasText: "approval" });
  await ask.click();
  await page.waitForLoadState("networkidle");
  assert.deepEqual(patches, []);
  await inboxTab.click();
  await ask.waitFor();
  await panel.locator(".tl-inbox-more").click();
  await panel.locator(".tl-inbox-batch").click();
  assert.deepEqual(patches, []);
  await page.locator(".tl-question-dialog .tl-primary").click();
  await inboxTab.getByText("1").waitFor();
  await ask.waitFor();
  assert.deepEqual(patches, [["/api/sessions/draft", "writer", false]]);
});

test("failed history keeps a reply unread", async (t) => {
  const { page, inboxTab, patches } = await fixtures(t, () => ({ status: 503, json: {} }));
  await inboxTab.click();
  await page.locator(".tl-notices .tl-nitem-open").filter({ hasText: "draft" }).click();
  await page.waitForLoadState("networkidle");
  await inboxTab.getByText("2").waitFor();
  assert.deepEqual(patches, []);
});

test("the inbox separates requests, ignores short or cancelled swipes and dismisses only a reply", async (t) => {
  const { page, inboxTab, patches } = await fixtures(t);
  assert.equal(await page.locator(".tl-notice-shelf").count(), 0);
  await inboxTab.click();
  const panel = page.locator(".tl-notices");
  await panel.waitFor();
  const headings = panel.locator(".tl-notices-section:not(.tl-notices-recent)");
  assert.deepEqual(await headings.allTextContents(), ["Waiting for you · 1", "Unread · 1"]);
  const gesture = async (title, fraction, cancel = false) => {
    const row = panel.locator(".tl-nitem-open").filter({ hasText: title });
    const box = await row.boundingBox();
    const event = { pointerType: "touch", pointerId: 3, isPrimary: true, clientX: box.width * 0.85, clientY: 12 };
    await row.dispatchEvent("pointerdown", event);
    event.clientX -= box.width * fraction;
    await row.dispatchEvent("pointermove", event);
    await row.dispatchEvent(cancel ? "pointercancel" : "pointerup", event);
  };
  await gesture("approval", 0.7);
  await gesture("draft", 0.3);
  await gesture("draft", 0.6, true);
  assert.deepEqual(patches, []);
  await gesture("draft", 0.55);
  await inboxTab.getByText("1").waitFor();
  assert.deepEqual(await headings.allTextContents(), ["Waiting for you · 1"]);
  assert.deepEqual(patches, [["/api/sessions/draft", "writer", false]]);
});

test("holding a reply reveals an explicit action, without opening it", async (t) => {
  const { page, inboxTab, patches } = await fixtures(t);
  await inboxTab.click();
  const row = page.locator(".tl-notices .tl-nitem-open").filter({ hasText: "draft" });
  const event = { pointerType: "touch", pointerId: 7, isPrimary: true, clientX: 90, clientY: 15 };
  await row.dispatchEvent("pointerdown", event);
  const action = page.locator(".tl-nitem-held");
  await action.waitFor();
  await row.dispatchEvent("pointerup", event);
  assert.deepEqual(patches, []);
  await action.click();
  await inboxTab.getByText("1").waitFor();
  assert.deepEqual(patches, [["/api/sessions/draft", "writer", false]]);
});

test("a scheduled report is read once after loading, and can be marked unread again", { timeout: 20000 }, async (t) => {
  const started = deferred(), release = deferred();
  const marks = [];
  const { page } = await openSite(t, {
    async intercept(method, path) {
      if (path !== "/api/sessions/run/messages") return;
      started.resolve();
      await release.promise;
      return { json: { messages: [{ role: "assistant", content: "The report body" }] } };
    },
    rpc(method, params) {
      if (method === "inbox.list") return { result: { items: [{
        session_id: "run", job_name: "Daily brief", preview: "Forecast", running: false, unread: !marks.at(-1),
      }] } };
      if (method === "inbox.read") {
        assert.equal(params.session_id, "run");
        marks.push(params.read);
        return { result: {} };
      }
    },
  });
  await page.locator('.tl-mode button[title="Inbox"]:visible').first().click();
  const report = page.locator(".tl-notices .tl-nitem-open").filter({ hasText: "Daily brief" });
  await report.getByText("@default", {exact: true}).waitFor();
  await report.click();
  await started.promise;
  assert.deepEqual(marks, []);
  release.resolve();
  await page.locator('.tl-tool-inbox .tl-mode button[title="Inbox"][aria-selected="true"]').waitFor();
  await page.locator(".tl-report").getByText("Mark as unread").waitFor();
  assert.equal(await page.locator(".tl-report .tl-report-profile").innerText(), "@default");
  assert.deepEqual(marks, [true]);
  await page.locator(".tl-report .tl-button").first().click();
  await page.locator(".tl-report").getByText("Mark as read").waitFor();
  assert.deepEqual(marks, [true, false]);
});

test("a failed read write restores the picked chat's unread badge", async (t) => {
  const writes = [];
  const { page } = await openSite(t, {
    intercept(method, path) {
      if (path === "/api/sessions") return { json: { sessions: [
        { id: "mine", title: "My draft", source: "gui", unread: true, last_active: 20, started_at: 10 },
      ], total: 1 } };
      if (path.endsWith("/mutation-snapshot")) return { json: { runtime_revision: 2, runtime_generation: null } };
      if (method === "PATCH") {
        writes.push(path);
        return { status: 500, json: {} };
      }
    },
  });
  const inboxTab = page.locator('.tl-mode button[title="Inbox"]:visible').first();
  await inboxTab.getByText("1").waitFor();
  await inboxTab.click();
  const row = page.locator(".tl-notices .tl-nitem-open").filter({ hasText: "My draft" });
  await row.hover();
  await page.locator(".tl-notices .tl-nitem-mark").click();
  await page.locator(".tl-notices button").filter({ hasText: "Retry" }).first().waitFor();
  await row.waitFor();
  await inboxTab.getByText("1").waitFor();
  assert.deepEqual(writes, ["/api/sessions/mine"]);
});

for (const profile of ["default", "writer"]) {
  test(`${profile}: tool progress stays quiet, questions and final replies keep the list in place`, { timeout: 30000 }, async (t) => {
    let status = "working", revision = 3, nextRead;
    const probes = [];
    const { page, state } = await openSite(t, {
      intercept(method, path, params) {
        if (path === "/api/sessions" && (params.get("profile") || "default") === profile) {
          const row = { id: "task", title: "Check status", source: "gui", unread: true,
            last_read_at: 1, started_at: 100, message_count: revision, last_active: 200 + revision };
          return { json: { sessions: [row], total: 1 } };
        }
        if (path.endsWith("/mutation-snapshot")) return { json: { runtime_revision: 2, runtime_generation: null } };
        if (path.endsWith("/messages")) {
          probes.push([params.get("limit"), params.get("profile") || "default"]);
          return { json: { messages: [{ role: "assistant", finish_reason: "error", content: "failed" }] } };
        }
        if (method === "PATCH") return { json: {} };
      },
      rpc(method, params) {
        if (method === "profiles.list") return { result: { profiles: [{ name: "default", is_default: true }, { name: "writer" }] } };
        if (method === "session.active_list" && (params.profile || "default") === profile) {
          nextRead?.resolve();
          return { result: { sessions: status ? [{ id: "runtime", session_key: "task", status }] : [] } };
        }
      },
    });
    const inboxTab = page.locator('.tl-mode button[title="Inbox"]:visible').first();
    const row = page.locator(".tl-nested").filter({ hasText: "Check status" });
    const refresh = async () => {
      nextRead = deferred();
      state.socket.send(JSON.stringify({ jsonrpc: "2.0", method: "event", params: { type: "sessions.changed", payload: {} } }));
      await page.evaluate(() => {
        window.dispatchEvent(new Event("pagehide"));
        window.dispatchEvent(new Event("pageshow"));
      });
      await nextRead.promise;
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    };
    await row.locator(".tl-running").waitFor();
    const top = (await row.boundingBox()).y;
    const quiet = async () => {
      assert.equal(await row.locator(".tl-dot").count(), 0);
      assert.equal(await inboxTab.locator(".tl-inbox-count").count(), 0);
      assert.equal((await row.boundingBox()).y, top);
    };
    await quiet();
    status = "waiting";
    await refresh();
    await row.locator(".tl-dot-waiting").waitFor();
    await inboxTab.getByText("1").waitFor();
    assert.equal((await row.boundingBox()).y, top);
    status = "streaming";
    await refresh();
    await row.locator(".tl-running").waitFor();
    await quiet();
    assert.deepEqual(probes, []);
    status = "";
    revision++;
    await refresh();
    await inboxTab.getByText("1").waitFor();
    await row.getByText("Failed").waitFor();
    assert.deepEqual(probes, [["1", profile]]);
    assert.equal((await row.boundingBox()).y, top);
    await inboxTab.click();
    await page.locator(".tl-notices .tl-nitem-detail").filter({ hasText: "Failed" }).waitFor();
    await page.locator(".tl-inbox-more").click();
    await page.locator(".tl-inbox-batch").click();
    await page.locator(".tl-question-dialog .tl-primary").click();
    await inboxTab.locator(".tl-inbox-count").waitFor({ state: "detached" });
    await page.locator(".tl-mode [role=tab]").first().click();
    await row.waitFor();
    await refresh();
    await quiet();
    revision++;
    await refresh();
    await inboxTab.getByText("1").waitFor();
  });
}

test("a visible reply stays quiet during a slow read and a stale refresh", async (t) => {
  const patch = deferred(), release = deferred();
  const { page, state } = await openSite(t, {
    intercept(method, path) {
      if (path === "/api/sessions") return { json: { sessions: [{
        id: "example", title: "Read here", source: "gui", started_at: 20, last_active: 30, last_read_at: 21, unread: true,
      }], total: 1 } };
      if (path.endsWith("/mutation-snapshot")) return { json: { runtime_revision: 2, runtime_generation: null } };
      if (method === "PATCH") {
        patch.resolve();
        return release.promise;
      }
    },
    messages: [{ role: "assistant", content: "Already visible" }],
    rpc(method) {
      if (method === "profiles.list") return { result: { profiles: [{ name: "default", is_default: true }] } };
      if (method === "session.resume") return { result: { session_id: "example", stored_session_id: "example" } };
    },
  });
  const row = page.locator(".tl-nested").filter({ hasText: "Read here" });
  await row.locator(".tl-dot").waitFor();
  await row.click();
  await page.getByText("Already visible").waitFor();
  await patch.promise;
  await row.locator(".tl-dot").waitFor({ state: "detached" });
  assert.equal(await page.locator(".tl-inbox-count").count(), 0);
  release.resolve({ json: {} });
  state.socket.send(JSON.stringify({ jsonrpc: "2.0", method: "event", params: { type: "sessions.changed", payload: {} } }));
  await page.waitForLoadState("networkidle");
  assert.equal(await row.locator(".tl-dot").count(), 0);
  assert.equal(await page.locator(".tl-inbox-count").count(), 0);
});

test("the inbox labels same-named reports with their own profile, including runs without a preview", async t => {
  const marks = [];
  const long = "writer-" + "x".repeat(54);
  const { page } = await openSite(t, {
    rpc(method, params) {
      if (method === "inbox.read") { marks.push(params); return { result: {} }; }
      if (method === "profiles.list") return { result: { profiles: [
        { name: "default", is_default: true }, { name: long, display_name: "Writer" },
      ] } };
      if (method === "inbox.list") return { result: { items: [
        { session_id: "run", job_id: "daily", job_name: "Daily brief", preview: "Forecast", running: false, delivered_at: params.profile === long ? 40 : 20, unread: !marks.some(m => m.profile === params.profile && m.read) },
        { session_id: "second", job_name: "Daily brief", delivered_at: params.profile === long ? 10 : 30, running: true },
      ] } };
    },
    intercept(method, path, params) {
      if (path === "/api/cron/jobs") return { json: [{ id: "daily", name: "Daily brief", schedule: "0 7 * * *" }] };
      if (path === "/api/cron/jobs/daily/runs") return { json: { runs: [] } };
      if (path === "/api/sessions/run/messages") return { json: {
        messages: [{ role: "assistant", content: "Body for " + params.get("profile") }],
      } };
    },
  });
  await page.locator('.tl-mode button[title="Inbox"]').click();
  await page.locator(".tl-tool-inbox").waitFor();
  await page.locator(".tl-inbox-tabs").getByText("Reports").click();
  const labels = page.locator(".tl-list .tl-report-profile");
  const filter = page.locator(".tl-section-bar select");
  await labels.nth(3).waitFor();
  assert.equal(await filter.inputValue(), "");
  assert.deepEqual(await labels.allTextContents(), ["@" + long, "@default", "@default", "@" + long]);
  assert.equal(await labels.first().getAttribute("title"), long);
  assert.ok(await labels.first().evaluate(node => node.parentElement.scrollWidth <= node.parentElement.clientWidth));
  await labels.first().click();
  await page.locator(".tl-report").getByText("Body for " + long).waitFor();
  await page.locator(".tl-report").getByText("Mark as unread").waitFor();
  assert.equal(marks.length, 1);
  assert.equal(marks[0].profile, long);
  assert.equal(marks[0].session_id, "run");
  await labels.nth(2).click();
  await page.locator(".tl-report").getByText("Body for default").waitFor();
  await filter.selectOption(long);
  assert.equal(await labels.count(), 0);
  const filtered = page.locator(".tl-list .tl-report-summary");
  assert.equal(await filtered.count(), 2);
  await filtered.first().click();
  await page.locator(".tl-report").getByText("Body for " + long).waitFor();
  assert.equal(await page.locator(".tl-report .tl-report-profile").innerText(), "@" + long);
  await page.locator(".tl-report").getByText("Scheduled jobs").click();
  await page.locator(".tl-tool-jobs .tl-detail").getByText("Run now").waitFor();
  assert.equal(await page.locator(".tl-list > .tl-profile-picker select:visible").inputValue(), long);
  assert.equal(await labels.count(), 0);
});

test("narrow inbox returns to its filtered list and recent excludes pending requests", async t => {
  const { page, inboxTab, patches } = await fixtures(t, () => ({
    json: { session_id: "draft", messages: [{ role: "assistant", content: "Here is the draft" }] },
  }));
  await page.setViewportSize({ width: 375, height: 812 });
  await inboxTab.click();
  await page.locator(".tl-notices select").selectOption("writer");
  assert.deepEqual(patches, []);
  await page.locator(".tl-nitem-open").filter({ hasText: "draft" }).click();
  await page.locator(".tl-chat").getByText("Here is the draft").first().waitFor();
  await page.locator(".tl-chat .tl-back").click();
  assert.equal(await page.locator(".tl-notices select").inputValue(), "writer");
  await page.locator(".tl-inbox-tabs").getByText("Recent").click();
  await page.locator(".tl-notices-body").waitFor();
  assert.equal(await page.locator(".tl-nitem-open").filter({ hasText: "approval" }).count(), 0);
  assert.deepEqual(patches, [["/api/sessions/draft", "writer", false]]);
});

test("browser report tap waits for visibility and keeps the original target", async t => {
  let delivered = false;
  const marks = [];
  const { page, state } = await openSite(t, {
    intercept(method, path) {
      if (path === "/api/sessions/alert/messages") return { json: {
        messages: [{ role: "assistant", content: "Original notification body" }],
      } };
    },
    rpc(method, params) {
      if (method === "inbox.list") return { result: { items: delivered ? [{
        session_id: "alert", job_name: "Forecast", preview: "Cloudy", running: false, unread: !marks.length,
      }] : [] } };
      if (method === "inbox.read") { marks.push(params.session_id); return { result: {} }; }
    },
  });
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => {
    localStorage.setItem("talaria:notify", "1");
    window.Notification = class {
      static permission = "granted";
      constructor() { window.lastNotice = this; }
      close() {}
    };
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  delivered = true;
  state.socket.send(JSON.stringify({ jsonrpc: "2.0", method: "event", params: { type: "cron.changed", payload: {} } }));
  await page.waitForFunction(() => !!window.lastNotice);
  await page.evaluate(() => window.lastNotice.onclick());
  assert.equal(await page.locator(".tl-report").count(), 0);
  assert.deepEqual(marks, []);
  await page.evaluate(() => {
    delete document.hidden;
    delete document.visibilityState;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.locator(".tl-report").getByText("Original notification body").waitFor();
  await page.locator(".tl-report").getByText("Mark as unread").waitFor();
  assert.deepEqual(marks, ["alert"]);
});

test("clear recent needs confirmation and leaves the waiting conversation alone", async t => {
  const { page, inboxTab, patches } = await fixtures(t);
  await page.evaluate(() => {
    const entry = { kind: "reply", where: "chat", profile: "writer", id: "old", title: "Previous reply", at: Date.now() };
    window.dispatchEvent(new StorageEvent("storage", {
      storageArea: localStorage, key: "talaria:notices", newValue: JSON.stringify([entry]),
    }));
  });
  await inboxTab.click();
  await page.locator(".tl-inbox-tabs").getByText("Recent").click();
  const recent = page.locator(".tl-notices-body");
  await recent.getByText("Previous reply").waitFor();
  await page.locator(".tl-inbox-more").click();
  await page.getByRole("menuitem", { name: "Clear recent" }).click();
  await page.keyboard.press("Escape");
  await recent.getByText("Previous reply").waitFor();
  await page.locator(".tl-inbox-more").click();
  await page.getByRole("menuitem", { name: "Clear recent" }).click();
  await page.locator(".tl-question-dialog .tl-primary").click();
  await recent.getByText("Previous reply").waitFor({ state: "hidden" });
  await page.locator(".tl-inbox-tabs").getByText("Overview").click();
  await page.locator(".tl-nitem-open").filter({ hasText: "approval" }).waitFor();
  assert.deepEqual(patches, []);
});

test("batch read retries only failed rows of the selected bot", async t => {
  const writes = [];
  const { page } = await openSite(t, {
    intercept(method, path, params) {
      const profile = params.get("profile") || "default";
      if (path === "/api/sessions") {
        const sessions = ["one", "two"].map(id => ({
          id, title: profile + " " + id, unread: true, source: "gui", last_active: 200, started_at: 100,
        }));
        return { json: { sessions, total: 2 } };
      }
      if (path.endsWith("/mutation-snapshot")) return { json: { runtime_revision: 2, runtime_generation: null } };
      if (method === "PATCH") {
        return { status: path.endsWith("/two") && writes.length <= 2 ? 503 : 200, json: {} };
      }
    },
    rpc(method) {
      if (method === "profiles.list") return { result: { profiles: [{name:"default",is_default:true}, {name:"writer"}] } };
    },
  });
  page.on("request", request => {
    if (request.method() === "PATCH") writes.push([request.postDataJSON().profile, new URL(request.url()).pathname]);
  });
  await page.locator('.tl-mode button[title="Inbox"]').click();
  await page.locator(".tl-notices select").selectOption("writer");
  await page.locator(".tl-inbox-more").click();
  await page.locator(".tl-inbox-batch").filter({hasText:"Mark all as read for @writer"}).click();
  assert.deepEqual(writes, []);
  await page.locator(".tl-question-dialog .tl-primary").click();
  const retry = page.locator(".tl-notices button").filter({hasText:"Retry"});
  await retry.first().waitFor();
  const bots = page.locator(".tl-notices select");
  await bots.selectOption("default");
  assert.equal(await retry.count(), 0);
  await bots.selectOption("writer");
  await page.locator(".tl-inbox-tabs button").nth(1).click();
  assert.equal(await retry.count(), 0);
  await page.locator(".tl-inbox-tabs button").first().click();
  await retry.first().click();
  await retry.first().waitFor({ state: "hidden" });
  assert.deepEqual(writes.map(x => x.join(":")).sort(), [
    "writer:/api/sessions/one", "writer:/api/sessions/two", "writer:/api/sessions/two",
  ]);
});

for (const hasTouch of [false, true]) {
  test(`Inbox uses a compact header menu with a ${hasTouch ? "touch" : "mouse"} target`, async t => {
    const { page } = await openSite(t, { hasTouch });
    await page.locator('.tl-mode button[title="Inbox"]:visible').first().click();
    const more = page.locator(".tl-inbox-more");
    await more.waitFor();
    const size = hasTouch ? 44 : 32;
    const { width, height } = await more.boundingBox();
    assert.deepEqual([width, height], [size, size]);
    assert.equal(await more.evaluate(el => getComputedStyle(el).borderTopWidth), "0px");
    if (hasTouch) await more.tap();
    else await more.click();
    await page.getByRole("menuitem", { name: "Mark all as read" }).waitFor();
  });
}

test("Inbox menu discovers unread chats and reports beyond the first page before confirmation", async t => {
  const writes = [];
  const { page } = await openSite(t, {
    intercept(method, path, params) {
      if (path === "/api/sessions") {
        const pin = { id: "pinned", source: "gui", unread: true, last_active: 1 };
        const sessions = params.get("offset") === "100"
          ? [pin, { ...pin, id: "older" }, { ...pin, id: "busy" }]
          : [pin, ...Array.from({length:99}, (_,i) => ({...pin, id: String(i), unread:false}))];
        return { json: { sessions, total: 102 } };
      }
      if (path.endsWith("/mutation-snapshot")) return { json: { runtime_revision: 2, runtime_generation: null } };
      if (method === "PATCH") { writes.push(path); return {json:{}}; }
    },
    rpc(method, args) {
      if (method === "profiles.list") return { result: { profiles: [{name:"default", is_default:true}] } };
      if (method === "session.active_list") return {result:{sessions:[{session_key:"busy",status:"working"}]}};
      if (method === "inbox.list") return {result:{unread_count:1,items:args.limit === 200 ?
        [{session_id:"older-report", unread:true}, {session_id:"running",running:true,unread:true}] : []}};
      if (method === "inbox.read") { writes.push(args.session_id); return {result:{}}; }
    },
  });
  await page.locator('.tl-mode button[title="Inbox"]').click();
  const more = page.locator(".tl-inbox-more");
  await more.click();
  await page.keyboard.press("Escape");
  await page.getByRole("menu").waitFor({state:"hidden"});
  await more.click();
  await page.getByRole("menuitem", {name:"Mark all as read"}).click();
  const dialog = page.locator(".tl-question-dialog");
  await dialog.getByText(/3 items/).waitFor();
  assert.deepEqual(writes, []);
  await dialog.locator(".tl-primary").click();
  await page.locator(".tl-inbox-more:enabled").waitFor();
  assert.deepEqual(writes.sort(), ["/api/sessions/older", "/api/sessions/pinned", "older-report"]);
  writes.length = 0;
  await page.locator(".tl-inbox-tabs button").nth(1).click();
  await more.click();
  await page.locator(".tl-inbox-batch").click();
  await dialog.locator(".tl-primary").click();
  await page.locator(".tl-inbox-more:enabled").waitFor();
  assert.deepEqual(writes, ["older-report"]);
});

test("custom navigation keeps unread counts and hidden destinations accessible", async t => {
  const { page, inboxTab } = await fixtures(t);
  const bar = page.locator(".tl-mode:visible").first();
  const nav = name => bar.locator('button[title="' + name + '"]');
  const settings = page.getByRole("dialog", { name: "Settings" });
  const row = tab => settings.locator('[data-tab="' + tab + '"]');
  await nav("Settings").click();
  await row("inbox").getByRole("switch").click();
  await row("boards").getByRole("button", { name: /Move up/ }).click();
  await settings.locator(".tl-mgmt-close").click();
  await nav("More").getByText("2").waitFor();
  assert.equal(await inboxTab.count(), 0);
  await page.reload();
  await nav("More").getByText("2").waitFor();
  assert.deepEqual(await bar.locator("button").evaluateAll(bs => bs.map(b => b.title)),
    ["Chats", "Files", "Boards", "Routines", "More", "Settings"]);
  await nav("More").click();
  await page.getByRole("menuitem", {name:/^Inbox/}).click();
  await inboxTab.getByText("2").waitFor();
  assert.equal(await nav("More").count(), 0);
  await nav("Chats").click();
  await nav("More").click();
  await page.getByRole("menuitem", { name: /Show in main menu/ }).click();
  await inboxTab.waitFor();
  await nav("Settings").click();
  await row("boards").locator(".tl-grip").dragTo(row("chats"));
  await settings.locator(".tl-mgmt-close").click();
  assert.equal(await bar.locator("button").first().getAttribute("title"), "Boards");
  await page.setViewportSize({ width: 375, height: 780 });
  await nav("Settings").click();
  await settings.getByText("Restore defaults", { exact: true }).click();
  await settings.locator(".tl-mgmt-close").click();
  assert.equal(await bar.locator("button").first().getAttribute("title"), "Chats");
});

test("the focused drawer uses the same saved menu and the hidden inbox badge", async t => {
  const { page } = await fixtures(t);
  await page.evaluate(() => {
    localStorage.setItem("talaria:main-menu", JSON.stringify({ order: ["boards"], hidden: ["inbox"] }));
    localStorage.setItem("talaria:focus", "1");
  });
  await page.reload();
  const items = page.locator(".tl-focus-side-item");
  await items.first().waitFor();
  assert.equal(await items.first().getAttribute("title"), "Boards");
  const more = items.filter({hasText:"More"});
  await more.getByText("2").waitFor();
  await more.click();
  await page.getByRole("menuitem", { name: /^Inbox/ }).click();
  await page.locator('.tl-mode button[title="Inbox"][aria-selected="true"]:visible').first().waitFor();
});

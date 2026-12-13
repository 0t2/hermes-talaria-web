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
  const bell = page.locator(".tl-bell:visible").first();
  await bell.getByText("2").waitFor();
  return { page, bell, patches };
}

test("a cross-bot reply stays unread until its history loads and writes to that profile only", { timeout: 20000 }, async (t) => {
  const started = deferred(), release = deferred();
  const { page, bell, patches } = await fixtures(t, async () => {
    started.resolve();
    await release.promise;
    return { json: { session_id: "draft", messages: [{ role: "assistant", content: "Here is the draft" }] } };
  });
  await bell.click();
  await page.locator(".tl-notices .tl-nitem-open").filter({ hasText: "draft" }).click();
  await started.promise;
  assert.deepEqual(patches, []);
  release.resolve();
  await bell.getByText("1").waitFor();
  assert.deepEqual(patches, [["/api/sessions/draft", "writer", false]]);
});

test("opening a request leaves it pending and mark all skips it", async (t) => {
  const { page, bell, patches } = await fixtures(t);
  await bell.click();
  const panel = page.locator(".tl-notices");
  const ask = panel.locator(".tl-nitem-open").filter({ hasText: "approval" });
  await ask.click();
  await page.waitForLoadState("networkidle");
  assert.deepEqual(patches, []);
  await bell.click();
  await ask.waitFor();
  await panel.locator(".tl-notices-head .tl-link").click();
  await bell.getByText("1").waitFor();
  await ask.waitFor();
  assert.deepEqual(patches, [["/api/sessions/draft", "writer", false]]);
});

test("failed history keeps a reply unread", async (t) => {
  const { page, bell, patches } = await fixtures(t, () => ({ status: 503, json: {} }));
  await page.locator(".tl-notice-shelf .tl-nitem-open").filter({ hasText: "draft" }).click();
  await page.waitForLoadState("networkidle");
  await bell.getByText("2").waitFor();
  assert.deepEqual(patches, []);
});

test("the shelf separates requests, ignores short or cancelled swipes and dismisses only a reply", async (t) => {
  const { page, bell, patches } = await fixtures(t);
  const shelf = page.locator(".tl-notice-shelf");
  const headings = shelf.locator(".tl-notices-section");
  assert.deepEqual(await headings.allTextContents(), ["Waiting for you · 1", "Unread notifications · 1"]);
  const gesture = async (title, fraction, cancel = false) => {
    const row = shelf.locator(".tl-nitem-open").filter({ hasText: title });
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
  await bell.getByText("1").waitFor();
  assert.deepEqual(await headings.allTextContents(), ["Waiting for you · 1"]);
  assert.deepEqual(patches, [["/api/sessions/draft", "writer", false]]);
});

test("holding a reply reveals an explicit action, without opening it", async (t) => {
  const { page, bell, patches } = await fixtures(t);
  const row = page.locator(".tl-notice-shelf .tl-nitem-open").filter({ hasText: "draft" });
  const event = { pointerType: "touch", pointerId: 7, isPrimary: true, clientX: 90, clientY: 15 };
  await row.dispatchEvent("pointerdown", event);
  const action = page.locator(".tl-nitem-held");
  await action.waitFor();
  await row.dispatchEvent("pointerup", event);
  assert.deepEqual(patches, []);
  await action.click();
  await bell.getByText("1").waitFor();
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
  const report = page.locator(".tl-notice-shelf .tl-nitem-open").filter({ hasText: "Daily brief" });
  await report.click();
  await started.promise;
  assert.deepEqual(marks, []);
  release.resolve();
  await page.locator(".tl-report").getByText("Mark as unread").waitFor();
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
  const bell = page.locator(".tl-bell:visible").first();
  await bell.getByText("1").waitFor();
  await bell.click();
  const row = page.locator(".tl-notices .tl-nitem-open").filter({ hasText: "My draft" });
  await row.hover();
  await page.locator(".tl-notices .tl-nitem-mark").click();
  await page.waitForLoadState("networkidle");
  await row.waitFor();
  await bell.getByText("1").waitFor();
  assert.deepEqual(writes, ["/api/sessions/mine"]);
});

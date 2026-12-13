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

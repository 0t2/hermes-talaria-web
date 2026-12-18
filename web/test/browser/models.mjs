import { test } from "node:test";
import assert from "node:assert/strict";
import { openSite } from "./site.mjs";

function intercept(method, path) {
  if (path === "/api/model/options") return { json: {
    provider: "local", model: "Alpha",
    providers: [{ slug: "local", name: "Local", models: ["Alpha", "Beta"], capabilities: { Alpha: { fast: true } } }],
  } };
}

const resume = { result: { session_id: "example", stored_session_id: "example", revision: 2, execution_generation: 1,
  info: { model: "Alpha", provider: "local", reasoning_effort: "low", service_tier: "normal" } } };

test("chat picks show their scope after success and leave other defaults alone", async t => {
  const writes = [];
  const { page } = await openSite(t, {
    lastChat: true, intercept,
    rpc(method, params) {
      if (method === "session.resume") return resume;
      if (method === "config.set" || method === "session.mutate") {
        writes.push([method, params.session_id, params.key ?? params.operation]);
        if (params.value === "medium") return { error: { code: 4002, message: "Refused" } };
        return { result: { value: params.value } };
      }
    },
  });
  const chip = page.locator(".tl-head-controls .tl-chip:visible").last();
  const pick = label => page.locator(".tl-model-menu").getByRole("button", { name: label, exact: true }).click();
  const toast = page.locator('.tl-toast[role="status"]');
  await chip.click();
  await pick("Low");
  assert.equal(await toast.count(), 0);
  await pick("High");
  await toast.filter({ hasText: "Thinking · Only this chat changes. Bot defaults stay the same." }).waitFor();
  await pick("Medium");
  await page.locator('.tl-model-menu [role="alert"]').waitFor();
  assert.equal(await toast.count(), 0);
  await pick("Fast");
  await toast.filter({ hasText: "Speed · Only this chat changes." }).waitFor();
  await page.locator(".tl-model-pick").click();
  await pick("Beta");
  await toast.filter({ hasText: "Model · Only this chat changes." }).waitFor();
  assert.deepEqual(writes, [
    ["config.set", "example", "reasoning"], ["config.set", "example", "reasoning"],
    ["config.set", "example", "fast"], ["session.mutate", "example", "model"],
  ]);
});

test("a cancelled model switch shows no success and a queued switch keeps the warning", async t => {
  let picks = 0;
  const { page } = await openSite(t, {
    lastChat: true, intercept,
    rpc(method) {
      if (method === "session.resume") return resume;
      if (method === "session.mutate") {
        return { result: ++picks === 1 ? { confirm_required: true } : { deferred: true, warning: "Provider warning" } };
      }
    },
  });
  const open = async () => {
    await page.locator(".tl-head-controls .tl-chip:visible").last().click();
    await page.locator(".tl-model-pick").click();
  };
  const beta = page.locator(".tl-model-menu").getByText("Beta", { exact: true });
  await open();
  await beta.click();
  await page.locator(".tl-question-dialog").getByRole("button", { name: "Cancel" }).click();
  assert.equal(await page.locator(".tl-toast").count(), 0);
  await open();
  await beta.click();
  await page.locator(".tl-toast").filter({ hasText: "only to this chat, starting with the next reply. Provider warning" }).waitFor();
});

test("a previous priority tier never keeps the speed menu or lightning icon on an unsupported model", async t => {
  const { page } = await openSite(t, {
    lastChat: true, intercept,
    rpc(method) {
      if (method === "session.resume") return { result: { ...resume.result, info: { ...resume.result.info, service_tier: "priority" } } };
      if (method === "session.mutate") return { result: {} };
    },
  });
  const chip = page.locator(".tl-head-controls .tl-chip:visible").last();
  const fast = page.locator(".tl-model-menu").getByRole("button", { name: "Fast", exact: true });
  await chip.locator(".tl-chip-speed").waitFor();
  await chip.click();
  await fast.waitFor();
  await page.locator(".tl-model-pick").click();
  await page.locator(".tl-model-menu").getByText("Beta", { exact: true }).click();
  await chip.filter({ hasText: "Beta" }).waitFor();
  assert.equal(await chip.locator(".tl-chip-speed").count(), 0);
  assert.doesNotMatch(await chip.getAttribute("aria-label"), /Fast/);
  await chip.click();
  assert.equal(await fast.count(), 0);
  await page.locator(".tl-model-pick").click();
  await page.locator(".tl-model-menu .tl-model-on").filter({ hasText: "Beta" }).waitFor();
  await page.locator(".tl-model-menu").getByText("Alpha", { exact: true }).click();
  await chip.filter({ hasText: "Alpha" }).waitFor();
  await chip.click();
  await fast.waitFor();
});

test("a saved fast default does not expose speed options for a different model in settings", async t => {
  const { page } = await openSite(t, {
    lastChat: true, profile: "alice",
    intercept(method, path) {
      if (path === "/api/config") return { json: { agent: { service_tier: "priority" } } };
      return intercept(method, path);
    },
    rpc(method) { if (method === "session.resume") return resume; },
  });
  await page.locator(".tl-head-controls .tl-chip:visible").last().click();
  await page.locator(".tl-model-menu").getByText(/Keys and website logins/).click();
  const panel = page.locator(".tl-mgmt-body > .tl-mgmt-stack > :first-child");
  const speed = panel.getByText("Speed for new chats");
  await speed.waitFor();
  const select = panel.getByRole("button", { name: /Search models or providers/ });
  await select.click();
  await panel.getByRole("button", { name: "Beta", exact: true }).click();
  await speed.waitFor({ state: "detached" });
  await select.click();
  await panel.getByRole("button", { name: "Alpha", exact: true }).click();
  await speed.waitFor();
});

test("the same model name follows the exact provider's fast and ultra fast capabilities", async t => {
  const route = (slug, fast, ultrafast) => ({
    slug, name: slug, models: ["Alpha"], capabilities: { Alpha: { fast, ultrafast } },
  });
  const { page, state } = await openSite(t, {
    lastChat: true,
    intercept(method, path) {
      if (path === "/api/model/options") return { json: {
        providers: [route("local", true, true), route("custom:local", true, false), route("other", false, false)],
      } };
    },
    rpc(method) {
      if (method === "session.resume") return { result: { ...resume.result, info: { ...resume.result.info, service_tier: "ultrafast" } } };
    },
  });
  const switchRoute = provider => state.socket.send(JSON.stringify({ jsonrpc: "2.0", method: "event", params: {
    session_id: "example", type: "session.info", payload: { provider, model: "Alpha", service_tier: "ultrafast" },
  } }));
  const chip = page.locator(".tl-head-controls .tl-chip:visible").last();
  await chip.locator(".tl-chip-speed").waitFor();
  await chip.click();
  const menu = page.locator(".tl-model-menu");
  const ultra = menu.getByRole("button", { name: "Ultra fast", exact: true });
  const fast = menu.getByRole("button", { name: "Fast", exact: true });
  await ultra.waitFor();
  switchRoute("custom:local");
  await ultra.waitFor({ state: "detached" });
  await fast.waitFor();
  assert.equal(await chip.locator(".tl-chip-speed").count(), 0);
  switchRoute("other");
  await fast.waitFor({ state: "detached" });
  switchRoute("local");
  await ultra.waitFor();
});

test("the model picker keeps chat controls compact and searches across providers", async t => {
  const { page } = await openSite(t, {
    lastChat: true, hasTouch: true,
    intercept(method, path, query) {
      if (path !== "/api/model/options") return;
      const { json } = intercept(method, path);
      json.providers.unshift({ slug: "remote", name: "Cloud", models: ["Gamma", "Delta"] });
      if (query.has("refresh")) json.providers[0].models.push("Epsilon");
      return { json };
    },
    rpc(method) { if (method === "session.resume") return resume; },
  });
  await page.setViewportSize({ width: 375, height: 640 });
  const chip = page.locator(".tl-head-controls .tl-chip:visible").last();
  const menu = page.locator(".tl-model-menu");
  const pick = menu.locator(".tl-model-pick");
  const search = menu.getByRole("searchbox");
  await chip.click();
  await pick.getByText("Local").waitFor();
  assert.equal(await menu.locator(".tl-provider").count(), 0);
  assert.ok(await menu.evaluate(el => el.scrollHeight <= el.clientHeight && el.getBoundingClientRect().left >= 0));
  await pick.click();
  assert.equal(await search.evaluate(el => document.activeElement === el), false);
  const first = menu.locator(".tl-provider").first();
  await first.locator(".tl-model-on").filter({ hasText: "Alpha" }).waitFor();
  await first.locator(".tl-provider-head").click();
  assert.equal(await menu.locator(".tl-model").count(), 0);
  await menu.getByText("Cloud", { exact: true }).click();
  const models = menu.locator(".tl-model");
  assert.deepEqual(await models.allTextContents(), ["Gamma", "Delta"]);
  await search.fill("  bET  ");
  assert.deepEqual(await models.allTextContents(), ["Beta"]);
  await search.fill("clouD");
  assert.deepEqual(await models.allTextContents(), ["Gamma", "Delta"]);
  await search.fill("epsilon");
  await menu.getByText("Nothing found").waitFor();
  await menu.getByText("Refresh", { exact: true }).click();
  await models.filter({ hasText: "Epsilon" }).waitFor();
  await menu.getByRole("button", { name: "Model", exact: true }).click();
  await page.locator(".tl-model-pick:focus").waitFor();
  await pick.click();
  assert.equal(await search.inputValue(), "");
  await page.keyboard.press("Escape");
  await menu.waitFor({ state: "hidden" });
});

test("default model search keeps unlisted defaults and saves only the chosen provider for this bot", async t => {
  const { page } = await openSite(t, {
    lastChat: true, profile: "alice",
    intercept(method, path) {
      if (path === "/api/model/options") return { json: {
        provider: "local", model: "Retired",
        providers: [{ slug: "cloud", name: "Hosted", models: ["Alpha", "Beta"] },
          { slug: "local", name: "Local", models: ["Alpha"] }],
      } };
      if (method === "PUT") return { json: {} };
    },
    rpc(method) { if (method === "session.resume") return resume; },
  });
  const writes = [];
  page.on("request", req => {
    if (req.method() === "PUT") writes.push([new URL(req.url()).pathname, req.postDataJSON()]);
  });
  await page.locator(".tl-head-controls .tl-chip:visible").last().click();
  await page.locator(".tl-model-menu").getByText(/Keys and website logins/).click();
  const panel = page.locator(".tl-default-model");
  const trigger = panel.getByRole("button", { name: /Search models or providers/ });
  const search = panel.getByRole("searchbox");
  const save = page.locator(".tl-panel").filter({ has: panel }).getByRole("button", { name: "Save", exact: true });
  await trigger.click();
  await panel.locator(".tl-model-on").filter({ hasText: "Retired" }).waitFor();
  await search.fill("not-found");
  await panel.getByText("Nothing found").waitFor();
  await search.press("Escape");
  assert.ok(await save.isDisabled());
  await trigger.click();
  assert.equal(await search.inputValue(), "");
  await search.fill(" aLpH ");
  assert.equal(await panel.locator(".tl-model").count(), 2);
  await search.fill("Hosted");
  assert.deepEqual(await panel.locator(".tl-model").allTextContents(), ["Alpha", "Beta"]);
  await search.fill("CLOUD");
  await panel.getByRole("button", { name: "Alpha", exact: true }).click();
  assert.match(await trigger.innerText(), /Hosted/);
  assert.deepEqual(writes, []);
  const put = page.waitForRequest(req => req.method() === "PUT");
  await save.click();
  await put;
  assert.deepEqual(writes, [["/api/profiles/alice/model", { provider: "cloud", model: "Alpha" }]]);
});

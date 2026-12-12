// Exercise the built site with a fresh browser context per test. All HTTP and WebSocket
// traffic stays in Playwright. No sign-in, host files, API key or running gateway is needed.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const origin = "http://talaria.localhost";
const proxyPage = {
  status: 404,
  contentType: "text/html",
  body: "<!doctype html><style>.proxy{color:red}</style>" + "PROXY_ERROR_PAGE ".repeat(3000),
};
let browser;

before(async () => {
  const chrome = process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: "chrome" };
  browser = await chromium.launch({ ...chrome, headless: true });
});

after(async () => browser?.close());

async function openSite(t, { down = false, proxyStatus = 404, locale = "en-US", lastChat = false, messages = [], intercept, rpc } = {}) {
  const page = await browser.newPage({ locale, serviceWorkers: "block" });
  page.setDefaultTimeout(8_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, [], "uncaught browser errors");
  });
  const state = { down, socket: null, signedOut: false };
  await page.routeWebSocket("**/*", (socket) => {
    state.socket = socket;
    socket.onMessage((data) => {
      const frame = JSON.parse(data);
      if (frame.id === undefined) return;
      const respond = (reply) => socket.send(JSON.stringify({ jsonrpc: "2.0", id: frame.id, ...reply }));
      // Returning null leaves a request in flight for a test to answer or disconnect.
      const reply = rpc?.(frame.method, frame.params, respond);
      if (reply !== null) respond(reply ?? { result: {} });
    });
    socket.send(JSON.stringify({ jsonrpc: "2.0", method: "event", params: {
      type: "gateway.ready", payload: { session_authority: true },
    } }));
  });
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    const path = url.pathname;
    if (path === "/talaria/") return route.fulfill({ path: "../site/index.html" });
    if (path === "/talaria/app.js") return route.fulfill({ path: "../site/app.js" });
    if (state.down) return route.fulfill({ ...proxyPage, status: proxyStatus });
    if (state.signedOut) {
      return route.fulfill({ status: 401, json: { error: "unauthenticated", login_url: "/login" } });
    }
    const reply = await intercept?.(request.method(), path, url.searchParams);
    if (reply) return route.fulfill(reply);
    switch (path) {
      case "/api/auth/ws-ticket": return route.fulfill({ json: { ticket: "fixture" } });
      case "/api/auth/me": return route.fulfill({ json: { user_id: "reader" } });
      case "/api/sessions": return route.fulfill({ json: { sessions: [], total: 0 } });
      case "/api/sessions/example/messages": return route.fulfill({ json: { messages } });
      case "/api/cron/jobs": return route.fulfill({ json: [] });
      default: return route.fulfill({ status: 404, json: { detail: "Not Found" } });
    }
  });
  if (lastChat) {
    await page.addInitScript(() => {
      if (window === window.top) localStorage.setItem("talaria:last-chat:", JSON.stringify({ id: "example" }));
    });
  }
  await page.goto(origin + "/talaria/");
  const banner = page.locator(".tl-disconnected");
  if (down) await banner.getByText(/webapp\.enabled/).waitFor();
  else await page.locator(".tl-new-entry:enabled").first().waitFor();
  return { page, state, banner };
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const tab = (page, name) => page.getByRole("tab", { name, exact: true }).click();
async function noProxyBody(page) {
  assert.doesNotMatch(await page.locator("body").innerText(), /PROXY_ERROR_PAGE|<!doctype|<style>|Failed to fetch/i);
}

test("a static server's HTML 404 gives one recovery action on every tab without forgetting the chat", async (t) => {
  const { page, banner } = await openSite(t, { down: true, lastChat: true });
  assert.match(await banner.innerText(), /Not connected to Hermes/);
  assert.match(await banner.locator("a").getAttribute("href"), /README\.md#hermes-connection$/);
  for (const [name, action] of [
    ["Chats", "New chat"], ["Bots", "New bot"], ["Files", "Upload"], ["Jobs", "New job"], ["Boards", "New task"],
  ]) {
    await tab(page, name);
    await button(page, action).waitFor();
    assert.equal(await button(page, action).isDisabled(), true, name);
    assert.equal(await page.locator(".tl-new-entry:enabled").count(), 0, name);
    assert.equal(await page.getByRole("alert").count(), 1, name);
    assert.equal(await page.locator(".tl-note.tl-error:visible").count(), 0, name);
    await noProxyBody(page);
  }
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
  await banner.getByText(/WebSocket.*\/api\/ws/).waitFor();
  assert.equal(await button(page, "Send").isDisabled(), true);
  await box.press("Enter");
  assert.equal(await box.inputValue(), draft);
  blocked = false;
  await button(banner, "Retry").click();
  await banner.waitFor({ state: "hidden" });
  assert.equal(await box.inputValue(), draft);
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
  await tab(page, "Jobs");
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
  await tab(page, "Jobs");
  await button(page, "From a template").click();
  await page.locator(".tl-error").filter({ hasText: /GET \/api\/cron\/blueprints.*404/ }).waitFor();
  await noProxyBody(page);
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
  await tab(page, "Jobs");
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
  const opened = Promise.withResolvers();
  const switched = Promise.withResolvers();
  const previous = Promise.withResolvers();
  const recovered = Promise.withResolvers();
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

const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMBAIoEe2MAAAAASUVORK5CYII=";
const rows = (count, content) => Array.from({ length: count }, (_, i) => ({
  id: i + 1, role: "assistant", content: content(i), timestamp: 1_720_000_000 + i,
}));

test("a long chat reads pictures and HTML previews near the visible end, then follows the scroll", async (t) => {
  const reads = new Set();
  const html = "data:text/html;base64," + Buffer.from("<p>Preview</p>").toString("base64");
  const { page } = await openSite(t, {
    lastChat: true,
    messages: rows(80, (i) => i % 5 === 0 ? '::preview{file="/page-' + i + '.html"}' : "MEDIA: /image-" + i + ".png"),
    intercept(method, path, params) {
      if (path !== "/api/fs/read-data-url") return;
      const file = params.get("path");
      reads.add(file);
      return { json: { dataUrl: file.endsWith(".html") ? html : png } };
    },
  });
  await page.locator('[data-path="/image-79.png"] img').waitFor({ state: "attached" });
  await page.locator('[data-path="/page-75.html"] iframe').waitFor({ state: "attached" });
  assert.ok(reads.size < 40, "opening the chat must not fetch the entire history");
  assert.ok(!reads.has("/page-0.html") && !reads.has("/image-1.png"));
  await page.locator(".tl-scroll").evaluate((node) => { node.scrollTop = 0; });
  await page.locator('[data-path="/page-0.html"] iframe').waitFor({ state: "attached" });
  await page.locator('[data-path="/image-1.png"] img').waitFor({ state: "attached" });
  assert.ok(!reads.has("/image-41.png"), "a jump should leave the middle unread");
});

test("the file panel probes nearby rows once, including after changing filters", async (t) => {
  const probes = [];
  const { page } = await openSite(t, {
    lastChat: true,
    messages: rows(100, (i) => "MEDIA: /doc-" + i + ".txt"),
    intercept(method, path, params) {
      if (method !== "HEAD" || path !== "/api/fs/download") return;
      probes.push(params.get("path"));
      return { status: 404 };
    },
  });
  await button(page, "Files in this chat").click();
  const panel = page.getByRole("dialog", { name: "Files in this chat" });
  const items = panel.locator(".tl-mgmt-item");
  const gone = (item) => item.getByText("No longer on the server").waitFor();
  await gone(items.first());
  assert.equal(await items.count(), 100);
  assert.ok(probes.includes("/doc-99.txt") && !probes.includes("/doc-0.txt"));
  await button(panel, "Links").click();
  await items.first().waitFor({ state: "detached" });
  await button(panel, "All").click();
  await gone(items.first());
  await items.last().scrollIntoViewIfNeeded();
  await gone(items.last());
  assert.ok(probes.includes("/doc-0.txt"));
  assert.equal(new Set(probes).size, probes.length);
  assert.ok(probes.length < 50, "offscreen rows should not all receive HEAD requests");
});

// Gate the first matching request so the test can type, change chats or drop the socket
// at a specific point in a submission. Later requests run normally, including any retry.
async function openComposer(t, { hold, messages = [] } = {}) {
  const paused = Promise.withResolvers();
  const submitted = Promise.withResolvers();
  const uploads = [], images = [], detached = [], prompts = [];
  let sessions = 0;
  const history = [];
  const site = await openSite(t, {
    messages: history,
    rpc(method, params, respond) {
      let result;
      switch (method) {
        case "session.create":
          sessions++;
          return { result: { session_id: "run-" + sessions, stored_session_id: "example" } };
        case "session.resume":
          // A turn saved between reading the rows and reattaching appears only on the second read.
          history.splice(0, history.length, ...messages);
          return { result: { session_id: "run-" + sessions, stored_session_id: "example", running: false } };
        case "file.attach":
          uploads.push(params);
          result = { attached: true, ref_text: "@file:/docs/" + params.name };
          break;
        case "image.attach_bytes":
          images.push(params);
          result = { attached: true, path: "/pictures/" + images.length + ".jpg" };
          break;
        case "image.detach":
          detached.push(params);
          return { result: { detached: true, count: 0 } };
        case "prompt.submit":
          prompts.push(params);
          submitted.resolve();
          result = { status: "streaming", execution_generation: 1 };
          break;
        default: return;
      }
      if (method !== hold) return { result };
      hold = undefined;
      paused.resolve((reply = { result }) => respond(reply));
      return null;
    },
  });
  const { page } = site;
  const box = page.locator(".tl-composer textarea");
  const pick = async (...files) => {
    await page.locator('.tl-composer input[type="file"]').setInputFiles(files);
    await page.locator(".tl-pending-item").nth(files.length - 1).waitFor();
  };
  const send = async (draft) => {
    if (draft) await box.fill(draft);
    await button(page, "Send").click();
  };
  return { ...site, box, pick, send, paused: paused.promise, submitted: submitted.promise, uploads, images, detached, prompts };
}

const documentFile = (name, text) => ({ name, mimeType: "text/plain", buffer: Buffer.from(text) });
const notes = documentFile("notes.txt", "午餐 🍱");

test("files are read one at a time on Send, then submitted in selection order", { timeout: 20_000 }, async (t) => {
  const { page, pick, send, paused, submitted, uploads, prompts } = await openComposer(t, { hold: "file.attach" });
  await page.evaluate(() => {
    window.reads = [];
    const read = FileReader.prototype.readAsDataURL;
    FileReader.prototype.readAsDataURL = function (file) {
      window.reads.push(file.name);
      return read.call(this, file);
    };
  });
  const second = documentFile("list.txt", "a\nb");
  await pick(notes, second);
  assert.deepEqual(await page.evaluate(() => window.reads), []);
  await send("compare");
  const finish = await paused;
  assert.deepEqual(await page.evaluate(() => window.reads), [notes.name]);
  assert.equal(prompts.length, 0);
  finish();
  await submitted;
  assert.deepEqual(await page.evaluate(() => window.reads), [notes.name, second.name]);
  const encoded = [notes, second].map((file) => [file.name, "data:text/plain;base64," + file.buffer.toString("base64")]);
  assert.deepEqual(uploads.map(({ name, data_url }) => [name, data_url]), encoded);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].text, "compare\n@file:/docs/notes.txt\n@file:/docs/list.txt");
  assert.ok(prompts[0].submission_id);
  assert.deepEqual(await page.locator(".tl-turn-user .tl-file-chip").allTextContents(), [notes.name, second.name]);
});

test("a failed upload releases the staged picture, restores both files and keeps the next draft", { timeout: 20_000 }, async (t) => {
  const { page, box, pick, send, paused, submitted, images, detached, prompts } = await openComposer(t, { hold: "file.attach" });
  await pick({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from(png.split(",")[1], "base64") }, notes);
  await send("first");
  const refuse = await paused;
  await box.fill("next");
  refuse({ error: { code: 5028, message: proxyPage.body } });
  await page.getByText("file.attach failed (RPC 5028).", { exact: true }).waitFor();
  await noProxyBody(page);
  assert.equal(prompts.length, 0);
  assert.equal(await page.locator(".tl-turn-user").count(), 0);
  assert.equal(await box.inputValue(), "next\nfirst");
  assert.equal(await page.locator(".tl-pending-item img").getAttribute("alt"), "photo.jpg");
  assert.equal(await page.locator(".tl-pending-item .tl-file-chip").innerText(), notes.name);
  assert.deepEqual(detached.map(({ session_id, path }) => [session_id, path]), [["run-1", "/pictures/1.jpg"]]);
  await send();
  await submitted;
  assert.equal(images.length, 2);
  assert.equal(prompts.length, 1);
  assert.deepEqual(prompts[0].attachments, [{ path: "/pictures/2.jpg", mime: "image/jpeg" }]);
  assert.equal(prompts[0].text, "next\nfirst\n@file:/docs/notes.txt");
});

test("switching chats mid-upload cancels the remaining files and the old prompt", { timeout: 20_000 }, async (t) => {
  const { page, pick, send, paused, submitted, uploads, prompts } = await openComposer(t, { hold: "file.attach" });
  await pick(notes, documentFile("private.txt", "do not transfer"));
  await send("previous");
  const finish = await paused;
  await button(page, "New chat").click();
  await page.locator(".tl-turn-user").waitFor({ state: "detached" });
  finish();
  await send("new chat");
  await submitted;
  assert.deepEqual(uploads.map((file) => file.name), [notes.name]);
  assert.deepEqual(prompts.map(({ session_id, text }) => [session_id, text]), [["run-2", "new chat"]]);
  assert.deepEqual(await page.locator(".tl-user").allTextContents(), ["new chat"]);
});

for (const saved of [true, false]) {
  const outcome = saved ? "keeps one stored copy" : "offers to restore the unsent files and text";
  test("losing the submit acknowledgement " + outcome, { timeout: 20_000 }, async (t) => {
    const messages = saved ? [
      { id: 1, role: "user", content: "check once", timestamp: 1_720_000_000 },
      { id: 2, role: "assistant", content: "Stored answer", timestamp: 1_720_000_001 },
    ] : [];
    const { page, box, state, banner, pick, send, paused, prompts } = await openComposer(t, { hold: "prompt.submit", messages });
    if (!saved) await pick(notes);
    await send("check once");
    await paused;
    state.down = true;
    await state.socket.close();
    await banner.waitFor();
    state.down = false;
    await button(banner, "Retry").click();
    await banner.waitFor({ state: "hidden" });
    const restore = button(page, "Put it back");
    if (saved) {
      await page.getByText("Stored answer", { exact: true }).waitFor();
      await button(page, "Send").waitFor();
      assert.deepEqual(await page.locator(".tl-user").allTextContents(), ["check once"]);
      assert.equal(await restore.count(), 0);
      assert.equal(await box.inputValue(), "");
    } else {
      await restore.click();
      assert.equal(await page.locator(".tl-user").count(), 0);
      assert.equal(await box.inputValue(), "check once");
      assert.equal(await page.locator(".tl-pending-item .tl-file-chip").innerText(), notes.name);
      assert.equal(await button(page, "Send").isEnabled(), true);
    }
    assert.equal(prompts.length, 1, "recovery must never resubmit automatically");
  });
}

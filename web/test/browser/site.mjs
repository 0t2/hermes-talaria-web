// Exercise the built site with a fresh browser context per test. All HTTP and WebSocket
// traffic stays in Playwright. No sign-in, host files, API key or running gateway is needed.
import { after, before } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

export const origin = "http://talaria.localhost";
export const proxyPage = {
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

export async function openSite(t, { down = false, proxyStatus = 404, locale = "en-US", hasTouch = false, lastChat = false, profile, messages = [], intercept, rpc, initialHour } = {}) {
  const page = await browser.newPage({ locale, hasTouch, serviceWorkers: "block" });
  page.setDefaultTimeout(8_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, [], "uncaught browser errors");
  });
  const state = { down, answers: [], socket: null, signedOut: false };
  await page.routeWebSocket("**/*", (socket) => {
    state.socket = socket;
    socket.onMessage((data) => {
      const frame = JSON.parse(data);
      if (frame.id === undefined) return;
      if (!frame.method) { state.answers.push(frame); return; }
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
    if (path === "/talaria/inbox/inbox.js") return route.fulfill({ path: "../site/inbox/inbox.js" });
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
  if (lastChat || profile) {
    await page.addInitScript(({ profile, lastChat }) => {
      if (window !== window.top) return;
      if (profile) localStorage.setItem("talaria:profile", JSON.stringify({ name: profile, url: "" }));
      if (lastChat) localStorage.setItem("talaria:last-chat:" + (profile ?? ""), JSON.stringify({ id: "example" }));
    }, { profile, lastChat });
  }
  if (initialHour !== undefined) {
    await page.clock.setFixedTime(new Date(await page.evaluate(hour => new Date().setHours(hour, 0, 0, 0), initialHour)));
  }
  await page.goto(origin + "/talaria/");
  const banner = page.locator(".tl-disconnected");
  if (down) await banner.getByText(/webapp\.enabled/).waitFor();
  else await page.locator(".tl-feed-trigger:enabled").first().waitFor();
  return { page, state, banner };
}

export const button = (page, name) => page.getByRole("button", { name, exact: true });
export async function noProxyBody(page) {
  assert.doesNotMatch(await page.locator("body").innerText(), /PROXY_ERROR_PAGE|<!doctype|<style>|Failed to fetch/i);
}

export const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMBAIoEe2MAAAAASUVORK5CYII=";

// Promise.withResolvers is unavailable on Node 20.
export function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

export async function openHistory(page) {
  await page.locator(".tl-command-search").click();
  await page.getByRole("option", { name: /Projects and history/ }).click();
}

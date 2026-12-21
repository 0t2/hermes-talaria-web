import { test } from "node:test";
import assert from "node:assert/strict";
import { openSite } from "./site.mjs";

const sample = "eyJhbGciOiJkaXIiLCJlbmMiOiJBMjU2R0NNIiwia2lkIjoiNjMwZGNkMjk2NmM0MzM2NjkxMTI1NDQ4In0..BwcHBwcHBwcHBwcH.dEjDJB8t7cb2rSOwuGfAq5Fwrxrpg6MjzItuyjTuAisXdN1c6CTWqCDOkc3yJ-kWi2WDeeWRLD-t2NHPVYizwGiVwAK5-BrxfOsHcNahPPirVjFFlJQ_RppfS3wcQn__7LWtSWPr8SryIKYEvOKCON9d6xQXYUYKiteOvw.qvxPqAQzSj0JTDnFQcwkaw";
const code = "talaria1.AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8";
const file = "630dcd2966c4336691125448.2000086400.00000000-0000-4000-8000-000000000001.jwe";
const folder = "/home/Talaria-Inbox-v1";

async function mailbox(t, ok, content = sample, options = {}) {
  const writes = [];
  const { page, state } = await openSite(t, { ...options, intercept(method, path, params) {
    if (path === "/api/files" && method === "DELETE") {
      writes.push(method);
      return { json: { ok } };
    }
    if (path === "/api/files") return { json: params.has("path") ?
      { path: folder, entries: [{ name: file, path: folder + "/" + file, mtime: 2000000000, size: content.length }] } :
      { path: "/home", entries: [{ name: "Talaria-Inbox-v1", path: folder, is_directory: true }] } };
    if (path === "/api/files/download") return { body: content, contentType: "application/octet-stream" };
  } });
  const leaked = [];
  page.on("request", (req) => {
    const data = req.url() + req.postData();
    if (data.includes(code) || data.includes("你好")) leaked.push(req.method());
  });
  return { page, state, writes, leaked };
}

for (const ok of [true, false]) test("private inbox releases a one-time message only after deletion, delete=" + ok, async (t) => {
  const { page, writes, leaked } = await mailbox(t, ok);
  await page.locator('.tl-mode button[title="Inbox"]:visible').first().click();
  await page.locator(".tl-private-toggle").click();
  await page.getByText("Pair manually", { exact: true }).click();
  await page.getByPlaceholder("Pairing code").fill(code);
  const inbox = page.locator(".tl-private");
  await inbox.getByText("Add", { exact: true }).click();
  await inbox.getByText(/Encrypted message/).waitFor();
  assert.doesNotMatch(await inbox.innerText(), /你好|Demo/);
  await inbox.getByText(/Encrypted message/).click();
  assert.deepEqual(writes, []);
  await page.locator(".tl-question-dialog .tl-primary").click();
  if (ok) await inbox.getByText("你好").waitFor();
  else {
    await inbox.getByRole("alert").waitFor();
    assert.doesNotMatch(await inbox.innerText(), /你好|Demo/);
  }
  assert.deepEqual(writes, ["DELETE"]);
  assert.deepEqual(leaked, []);
});

async function oneTime(fields) {
  const key = await crypto.subtle.importKey("raw", Buffer.from(code.split(".")[1], "base64url"), "AES-GCM", false, ["encrypt"]);
  const [header] = sample.split(".");
  const [, expiry, id] = file.split(".");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const message = JSON.stringify({ once: true, title: "fixture-title", id, exp: +expiry, iat: +expiry - 60, ...fields });
  const sealed = Buffer.from(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: Buffer.from(header) }, key, Buffer.from(message)));
  return [header, "", Buffer.from(iv).toString("base64url"), sealed.subarray(0, -16).toString("base64url"), sealed.subarray(-16).toString("base64url")].join(".");
}

for (const [kind, fields] of [
  ["file", { file: "YWJj" }], ["multiline", { text: "fixture-key\nsecond line" }], ["key", { text: "fixture-key\n" }],
]) test("a native secret card only consumes a confirmed single-line private value – " + kind, async t => {
  const { page, state, writes, leaked } = await mailbox(t, true, await oneTime(fields), {
    lastChat: true,
    rpc(method) {
      if (method === "session.resume") return { result: { session_id: "runtime", stored_session_id: "example",
        open_requests: [{ id: "ask", method: "secret", params: { session_id: "runtime", env_var: "FIXTURE_KEY" } }] } };
    },
  });
  await page.locator(".tl-credential").getByText("Open", { exact: true }).click();
  const form = page.locator(".tl-env-dialog");
  await form.getByText("Choose from private inbox").click();
  await form.getByPlaceholder("Pairing code").fill(code);
  await form.getByText("Add", { exact: true }).click();
  await form.getByText(/Encrypted message/).click();
  const use = form.getByText("Use this value");
  if (kind === "key") await use.waitFor();
  else await form.getByText("Enter a complete value on one line.").waitFor();
  assert.equal(await form.locator("#tl-env-value").inputValue(), "");
  assert.deepEqual(writes, []);
  if (kind === "key") {
    await use.click();
    await use.waitFor({ state: "detached" });
    assert.equal(await form.locator("#tl-env-value").inputValue(), "fixture-key");
    assert.deepEqual(writes, ["DELETE"]);
  } else assert.equal(await use.count(), 0);
  assert.deepEqual(state.answers, []);
  assert.deepEqual(leaked, []);
  assert.doesNotMatch(await page.locator("body").innerText(), /fixture-key|fixture-title/);
});

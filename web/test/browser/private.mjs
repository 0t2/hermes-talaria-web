import { test } from "node:test";
import assert from "node:assert/strict";
import { openSite } from "./site.mjs";

const sample = "eyJhbGciOiJkaXIiLCJlbmMiOiJBMjU2R0NNIiwia2lkIjoiNjMwZGNkMjk2NmM0MzM2NjkxMTI1NDQ4In0..BwcHBwcHBwcHBwcH.dEjDJB8t7cb2rSOwuGfAq5Fwrxrpg6MjzItuyjTuAisXdN1c6CTWqCDOkc3yJ-kWi2WDeeWRLD-t2NHPVYizwGiVwAK5-BrxfOsHcNahPPirVjFFlJQ_RppfS3wcQn__7LWtSWPr8SryIKYEvOKCON9d6xQXYUYKiteOvw.qvxPqAQzSj0JTDnFQcwkaw";
const code = "talaria1.AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8";
const file = "630dcd2966c4336691125448.2000086400.00000000-0000-4000-8000-000000000001.jwe";
const folder = "/home/Talaria-Inbox-v1";

for (const ok of [true, false]) test("private inbox releases a one-time message only after deletion, delete=" + ok, async (t) => {
  const writes = [];
  const { page } = await openSite(t, { intercept(method, path, params) {
    if (path === "/api/files" && method === "DELETE") {
      writes.push(method);
      return { json: { ok } };
    }
    if (path === "/api/files") return { json: params.has("path") ?
      { path: folder, entries: [{ name: file, path: folder + "/" + file, mtime: 2000000000, size: sample.length }] } :
      { path: "/home", entries: [{ name: "Talaria-Inbox-v1", path: folder, is_directory: true }] } };
    if (path === "/api/files/download") return { body: sample, contentType: "application/octet-stream" };
  } });
  const leaked = [];
  page.on("request", (req) => {
    const data = req.url() + req.postData();
    if (data.includes(code) || data.includes("你好")) leaked.push(req.method());
  });
  await page.locator(".tl-bell:visible").first().click();
  await page.locator(".tl-private-toggle").click();
  await page.getByPlaceholder("Pairing code").fill(code);
  const inbox = page.locator(".tl-private");
  await inbox.getByText("Add", { exact: true }).click();
  await inbox.getByText(/Encrypted message/).waitFor();
  assert.doesNotMatch(await inbox.innerText(), /你好|Demo/);
  await inbox.getByText(/Encrypted message/).click();
  if (ok) await inbox.getByText("你好").waitFor();
  else {
    await inbox.getByRole("alert").waitFor();
    assert.doesNotMatch(await inbox.innerText(), /你好|Demo/);
  }
  assert.deepEqual(writes, ["DELETE"]);
  assert.deepEqual(leaked, []);
});

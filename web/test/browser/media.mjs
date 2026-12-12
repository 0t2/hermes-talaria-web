import { test } from "node:test";
import assert from "node:assert/strict";
import { button, openSite, png } from "./site.mjs";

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

import { test } from "node:test";
import assert from "node:assert/strict";
import { button, openHistory, openSite, png } from "./site.mjs";

const rows = (count, content) => Array.from({ length: count }, (_, i) => ({
  id: i + 1, role: "assistant", content: content(i), timestamp: 1_720_000_000 + i,
}));

test("ordinary replies leave the math module unloaded", async (t) => {
  const { page } = await openSite(t, { lastChat: true, messages: rows(1, () => "Ordinary reply") });
  await page.getByText("Ordinary reply", { exact: true }).first().waitFor();
  assert.equal(await page.evaluate(() => performance.getEntriesByType("resource").filter(
    (entry) => new URL(entry.name).pathname.startsWith("/talaria/math/"),
  ).length), 0);
});

test("inline and display formulas share one math download, stylesheet and embedded fonts", async (t) => {
  let loads = 0;
  const { page } = await openSite(t, {
    lastChat: true,
    messages: rows(2, (i) => i ? "$$\nx^2+y^2\n$$" : "Inline $z^2$"),
    intercept(method, path) {
      if (path !== "/talaria/math/math.js") return;
      loads++;
      return { path: "../site/math/math.js" };
    },
  });
  await page.locator("span.tl-math .katex").first().waitFor();
  await page.locator(".tl-math-block .katex-display").first().waitFor();
  assert.equal(loads, 1);
  assert.equal(await page.locator('style[data-talaria="katex"]').count(), 1);
  assert.ok(await page.evaluate(async () => {
    await document.fonts.ready;
    return Array.from(document.fonts).some((font) => font.family.includes("KaTeX") && font.status === "loaded");
  }));
});

test("a missing math module leaves the original formula readable", async (t) => {
  const { page } = await openSite(t, { lastChat: true, messages: rows(1, () => "Inline $x^2$") });
  await page.waitForFunction(() => performance.getEntriesByType("resource").some(
    (entry) => new URL(entry.name).pathname === "/talaria/math/math.js",
  ));
  assert.equal(await page.locator(".tl-math").first().innerText(), "$x^2$");
});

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
  const panel = page.locator("aside.tl-artifacts");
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

const preview = (text) => "data:text/html;base64," + Buffer.from(text).toString("base64");
const stops = [1, 24, 48, 72, 96, 118];

// Separate groups with text so only one group can fit in the viewport and look-ahead area.
function gallery() {
  const messages = rows(120, (i) => "Some text in message " + i);
  for (const index of stops) {
    messages[index - 1].role = "user";
    messages[index - 1].content = "Upload " + index + "\n@image: /upload-" + index + ".png";
    messages[index].content = '::preview{file="/page-' + index + '.html"}';
    messages[index + 1].content = "MEDIA: /image-" + index + ".png";
  }
  return messages;
}

const card = (page, index) => page.locator('[data-path="/page-' + index + '.html"]');
const photo = (page, index) => page.locator('[data-path="/image-' + index + '.png"] img');
const upload = (page, index) => page.locator(".tl-turn-user").filter({ has: page.getByText("Upload " + index, { exact: true }) }).locator("img");

async function visit(page, index) {
  const entry = card(page, index);
  await entry.evaluate((node) => node.scrollIntoView({ block: "center" }));
  await entry.locator("iframe").waitFor();
  await photo(page, index).waitFor();
  await upload(page, index).waitFor();
}

test("scrolling a long chat keeps only nearby media mounted and reuses earlier reads", { timeout: 35_000 }, async (t) => {
  const reads = [];
  const { page } = await openSite(t, {
    lastChat: true,
    messages: gallery(),
    intercept(method, path, params) {
      if (path !== "/api/fs/read-data-url") return;
      const file = params.get("path");
      reads.push(file);
      return { json: { dataUrl: file.endsWith(".html") ? preview("<p>Preview</p>") : png } };
    },
  });
  const mounted = page.locator(".tl-thread img, .tl-thread iframe");
  const counts = [];
  const last = stops.at(-1);
  await visit(page, last);
  let previous = last;
  for (const index of stops) {
    await visit(page, index);
    await card(page, previous).locator("iframe").waitFor({ state: "detached" });
    await photo(page, previous).waitFor({ state: "detached" });
    await upload(page, previous).waitFor({ state: "detached" });
    counts.push(await mounted.count());
    previous = index;
  }
  t.diagnostic("Mounted images and frames after each stop: " + counts.join(", ") + ". File reads: " + reads.length);
  assert.deepEqual(counts, stops.map(() => 3));
  assert.equal(new Set(reads).size, stops.length * 3);
  assert.equal(reads.length, stops.length * 3, "scrolling back should reuse the three files");
});

test("leaving a focused preview in place still releases its neighbours and frees the frame on blur", async (t) => {
  const { page } = await openSite(t, {
    lastChat: true,
    messages: gallery(),
    intercept(method, path, params) {
      if (path !== "/api/fs/read-data-url") return;
      const html = preview('<input aria-label="Note">');
      return { json: { dataUrl: params.get("path").endsWith(".html") ? html : png } };
    },
  });
  const last = stops.at(-1);
  await visit(page, last);
  const sheet = card(page, last);
  const note = sheet.frameLocator("iframe").getByRole("textbox");
  await note.focus();
  await visit(page, stops[0]);
  await photo(page, last).waitFor({ state: "detached" });
  assert.equal(await note.inputValue(), "");
  // The frame reports its content height asynchronously. Read after it has settled.
  const height = await sheet.locator(".tl-preview").evaluate((node) => node.offsetHeight);
  await page.locator(".tl-composer textarea").focus();
  await sheet.locator("iframe").waitFor({ state: "detached" });
  const reserved = await sheet.locator(".tl-file-space").evaluate((node) => parseFloat(node.style.height));
  assert.ok(Math.abs(reserved - height) <= 1, "the unloaded card should keep its height");
});

test("switching between chats isolates images by session and reads a rewritten preview afresh", async (t) => {
  const sessions = ["first", "second"].map((id) => ({ id, title: id, source: "gui", started_at: 1_720_000_000 }));
  const reads = [];
  let revision = 0;
  const { page } = await openSite(t, {
    intercept(method, path, params) {
      if (path === "/api/sessions") return { json: { sessions, total: sessions.length } };
      if (/^\/api\/sessions\/(first|second)\/messages$/.test(path)) {
        return { json: { messages: rows(2, (i) => i ? '::preview{file="/same.html"}' : "MEDIA: /same.png") } };
      }
      if (path !== "/api/fs/read-data-url") return;
      const session = params.get("session_id");
      if (params.get("path") === "/same.png") {
        reads.push(session);
        return { json: { dataUrl: png } };
      }
      return { json: { dataUrl: preview("<p>" + session + " revision " + ++revision + "</p>") } };
    },
    rpc(method, params) {
      if (method === "session.resume") return { result: { session_id: params.session_id } };
    },
  });
  const thread = page.locator(".tl-thread");
  await openHistory(page);
  for (const id of ["first", "second", "first", "second"]) {
    const next = revision + 1;
    await page.locator(".tl-list").getByText(id, { exact: true }).click();
    await thread.frameLocator("iframe").getByText(id + " revision " + next).waitFor();
    await thread.locator("img").waitFor();
    assert.equal(await thread.locator("iframe").count(), 1);
  }
  assert.deepEqual(reads, ["first", "second"]);
  assert.equal(revision, 4);
});

test("a burst starts two image decodes and scrolling away cancels both before they finish", async (t) => {
  const messages = rows(80, (i) => i < 75 ? "Earlier message " + i : "MEDIA: /burst-" + i + ".png");
  const { page } = await openSite(t, {
    messages,
    intercept(method, path) {
      if (path === "/api/sessions") {
        return { json: { sessions: [{ id: "example", title: "Image burst", source: "gui", started_at: 1_720_000_000 }], total: 1 } };
      }
      if (path === "/api/fs/read-data-url") return { json: { dataUrl: png } };
    },
    rpc(method) {
      if (method === "session.resume") return { result: { session_id: "example" } };
    },
  });
  // Hold the browser at decode() even for a tiny or already cached picture.
  await page.evaluate(() => {
    const decode = HTMLImageElement.prototype.decode;
    window.started = [];
    const gate = new Promise((resolve) => {
      window.finish = () => {
        HTMLImageElement.prototype.decode = decode;
        resolve();
      };
    });
    HTMLImageElement.prototype.decode = function () {
      window.started.push(this);
      return gate;
    };
  });
  await openHistory(page);
  await page.getByText("Image burst", { exact: true }).click();
  await page.waitForFunction(() => window.started.length >= 2);
  await page.locator(".tl-scroll").evaluate((node) => { node.scrollTop = 0; });
  await page.waitForFunction(() => window.started.every((image) => !image.hasAttribute("src")));
  assert.equal(await page.evaluate(() => window.started.length), 2);
  await page.evaluate(() => window.finish());
  await page.locator(".tl-scroll").evaluate((node) => { node.scrollTop = node.scrollHeight; });
  await page.locator("img.tl-file-image").nth(4).waitFor();
  assert.equal(await page.locator(".tl-file-missing").count(), 0);
});

test("an edited preview survives blur and scrolling, but leaving the chat releases it", async (t) => {
  const last = stops.at(-1);
  let reads = 0;
  const { page } = await openSite(t, {
    lastChat: true,
    messages: gallery(),
    intercept(method, path, params) {
      if (path !== "/api/fs/read-data-url") return;
      const name = params.get("path");
      if (name === "/page-" + last + ".html") reads++;
      return { json: { dataUrl: name.endsWith(".html") ? preview('<input aria-label="Note">') : png } };
    },
  });
  await visit(page, last);
  const sheet = card(page, last);
  const note = sheet.frameLocator("iframe").getByRole("textbox");
  await note.fill("keep this local");
  await page.locator(".tl-composer textarea").focus();
  await visit(page, stops[0]);
  await photo(page, last).waitFor({ state: "detached" });
  await visit(page, last);
  assert.equal(await note.inputValue(), "keep this local");
  assert.equal(reads, 1);
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes("keep this local")), false);
  await openHistory(page);
  await button(page, "New chat").click();
  await sheet.waitFor({ state: "detached" });
  assert.equal(await page.locator("iframe.tl-preview-frame").count(), 0);
});

const article = '<button onclick="this.textContent=\'Updated\'">Try the article</button>';
const htmlFile = (text = article) => ({ text, byteSize: text.length, binary: false, truncated: false });

test("an HTML chip opens a live isolated page beside chat, with source, fullscreen and a mobile layout", async (t) => {
  const reads = [];
  const { page } = await openSite(t, {
    lastChat: true, profile: "studio", messages: rows(1, () => "MEDIA: /drafts/article-001.html"),
    intercept(method, path, params) {
      if (path !== "/api/fs/read-text") return;
      reads.push(Object.fromEntries(params));
      return { json: htmlFile() };
    },
  });
  const chip = page.locator(".tl-thread .tl-file-preview");
  await chip.waitFor();
  assert.equal(reads.length, 0);
  await chip.click();
  const panel = page.locator(".tl-html-pane");
  const reader = page.locator(".tl-document");
  const frame = reader.frameLocator("iframe");
  // Let Chrome hit-test the newly mounted panel before clicking inside its child frame.
  await reader.locator("iframe").hover();
  await frame.getByText("Try the article").click();
  await frame.getByText("Updated").waitFor();
  const chat = await page.locator("section.tl-chat").boundingBox();
  assert.ok((await panel.boundingBox()).x >= chat.x + chat.width - 1);
  assert.equal(await reader.locator("iframe").getAttribute("sandbox"), "allow-scripts");
  assert.deepEqual(reads, [{ path: "/drafts/article-001.html", profile: "studio", session_id: "example" }]);
  await reader.locator(".tl-preview-zoom").click();
  await frame.getByText("Updated").waitFor();
  await reader.locator(".tl-preview-zoom").click();
  await reader.locator(".tl-segments button").last().click();
  assert.match(await reader.locator(".tl-document-body").textContent(), /<button onclick/);
  await reader.locator(".tl-segments button").first().click();
  await frame.getByText("Try the article").waitFor();
  await button(reader, "Close").click();
  await page.setViewportSize({ width: 375, height: 780 });
  await chip.click();
  await frame.getByText("Try the article").click();
  await frame.getByText("Updated").waitFor();
  assert.equal(await reader.getAttribute("aria-modal"), "true");
  assert.ok((await reader.boundingBox()).width >= 365);
  await button(reader, "Close").click();
  await chip.waitFor();
});

test("preview.open is scoped to the active chat and opens only a host HTML file, never a remote URL", async (t) => {
  const reads = [];
  const { page, state } = await openSite(t, {
    lastChat: true, messages: rows(1, () => "Here is the article"),
    rpc(method) {
      if (method === "session.resume") return { result: { session_id: "attached", stored_session_id: "example" } };
    },
    intercept(method, path, params) {
      if (path !== "/api/fs/read-text") return;
      reads.push(params.get("path"));
      return { json: htmlFile() };
    },
  });
  const event = (type, url, session_id = "attached") => state.socket.send(JSON.stringify({
    jsonrpc: "2.0", method: "event", params: { type, session_id, payload: { url } },
  }));
  await page.getByText("Here is the article").waitFor();
  const composer = page.locator(".tl-composer textarea");
  await composer.focus();
  event("preview.open", "https://example.org/sample.html");
  event("preview.open", "/foreign.html", "another");
  event("preview.open", "file:///workspace/article%201.html");
  const panel = page.locator(".tl-html-pane");
  await panel.frameLocator("iframe").getByText("Try the article").waitFor();
  assert.ok(await composer.evaluate((el) => el === document.activeElement));
  event("preview.close", "/unrelated.html");
  event("preview.close", "", "another");
  await panel.frameLocator("iframe").getByText("Try the article").click();
  event("preview.close", "file:///workspace/article%201.html");
  await panel.waitFor({ state: "detached" });
  assert.deepEqual(reads, ["/workspace/article 1.html"]);
  await page.setViewportSize({ width: 375, height: 780 });
  event("preview.open", "/phone.htm");
  const chip = page.locator(".tl-preview-link").filter({ hasText: "phone.htm" });
  await chip.waitFor();
  assert.equal(reads.length, 1);
  await chip.click();
  await page.frameLocator("iframe").getByText("Try the article").waitFor();
  event("preview.close", "");
  await page.locator(".tl-document").waitFor({ state: "detached" });
});

test("only a complete page can execute scripts, even if the source preview ends inside the HTML", async (t) => {
  let attempts = 0;
  const { page } = await openSite(t, {
    lastChat: true, messages: rows(1, () => "MEDIA: /long.xhtml"),
    intercept(method, path, params) {
      if (path === "/api/fs/read-text") return { json: { ...htmlFile("<b>Incomplete"), byteSize: 600000, truncated: true } };
      if (path === "/api/fs/read-data-url") {
        assert.equal(params.get("session_id"), "example");
        assert.equal(params.get("path"), "/long.xhtml");
        return ++attempts === 1 ? { status: 413 } : { json: { dataUrl: preview(article) } };
      }
    },
  });
  const chip = page.locator(".tl-thread .tl-file-preview");
  await chip.click();
  await page.locator(".tl-document-body").getByText("Incomplete", { exact: false }).first().waitFor();
  assert.equal(await page.locator(".tl-document iframe").count(), 0);
  await button(page.locator(".tl-document"), "Close").click();
  await chip.click();
  await page.frameLocator(".tl-document iframe").getByText("Try the article").waitFor();
});

test("switching chats closes the HTML pane and reads the next chat's own copy", async (t) => {
  const sessions = ["first", "second"].map(id => ({ id, title: id, source: "gui", started_at: 1_720_000_000 }));
  const { page } = await openSite(t, {
    intercept(method, path, params) {
      if (path === "/api/sessions") return { json: { sessions, total: sessions.length } };
      if (/^\/api\/sessions\/(first|second)\/messages$/.test(path)) {
        return { json: { messages: rows(1, () => "MEDIA: /article.html") } };
      }
      if (path === "/api/fs/read-text") return { json: htmlFile("<p>From " + params.get("session_id") + "</p>") };
    },
    rpc(method, params) {
      if (method === "session.resume") return { result: { session_id: params.session_id } };
    },
  });
  await openHistory(page);
  const panel = page.locator(".tl-html-pane");
  for (const id of ["first", "second"]) {
    await page.locator(".tl-list").getByText(id, { exact: true }).click();
    await panel.waitFor({ state: "detached" });
    await page.locator(".tl-thread .tl-file-preview").click();
    await panel.frameLocator("iframe").getByText("From " + id).waitFor();
  }
});

test("a stored preview call reopens on demand after reload, without an event or a file in the answer", async t => {
  const reads = [];
  const { page } = await openSite(t, {
    lastChat: true, profile: "studio",
    messages: [
      { id: 1, role: "assistant", tool_calls: [{ id: "preview", function: {
        name: "desktop_preview", arguments: JSON.stringify({ action: "open", url: "file:///work/old%20page.html" }),
      } }] },
      { id: 2, role: "tool", content: "ok", tool_call_id: "preview" },
      { id: 3, role: "assistant", content: "Check the pane on the right." },
    ],
    intercept(method, path, params) {
      if (path === "/api/fs/read-text") {
        reads.push(Object.fromEntries(params));
        return { json: htmlFile() };
      }
    },
    rpc(method) {
      if (method === "session.resume") return { result: { session_id: "runtime", stored_session_id: "example" } };
    },
  });
  const chip = page.locator(".tl-preview-link");
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 770 });
    await page.reload();
    await chip.waitFor();
    assert.match(await chip.innerText(), /old page.html/);
    const row = await page.locator(".tl-chat .tl-input-row").boundingBox();
    const box = await chip.boundingBox();
    assert.ok(Math.abs(box.x - row.x) < 1 && box.width < row.width && box.height >= 32);
    assert.ok(box.y + box.height <= row.y);
    assert.equal(await page.locator("iframe").count(), 0);
    await chip.click();
    // Let Chrome hit-test the newly mounted frame before clicking its contents.
    await page.locator("iframe").hover();
    const article = page.frameLocator("iframe");
    await article.getByText("Try the article").click();
    await article.getByText("Updated").waitFor();
  }
  assert.equal(reads.length, 2);
  for (const read of reads) {
    assert.equal(read.path, "/work/old page.html");
    assert.equal(read.session_id, "example");
    assert.equal(read.profile, "studio");
  }
});

test("event-only previews survive reload without autorun, until the matching close", async t => {
  const { page, state } = await openSite(t, {
    lastChat: true, messages: rows(1, () => "Done"),
    rpc(method) {
      if (method === "session.resume") return { result: { session_id: "rt", stored_session_id: "example" } };
    },
    intercept(method, path) {
      if (path === "/api/fs/read-text") return { json: htmlFile() };
    },
  });
  const event = (type, url) => state.socket.send(JSON.stringify({ jsonrpc: "2.0", method: "event",
    params: { type, session_id: "rt", payload: { url } } }));
  await page.setViewportSize({ width: 375, height: 750 });
  await page.getByText("Done", { exact: true }).waitFor();
  const chip = page.locator(".tl-preview-link");
  event("preview.open", "/work/a.html");
  await chip.waitFor();
  await button(page, "Dismiss preview").click();
  await chip.waitFor({ state: "detached" });
  event("preview.open", "/work/a.html");
  await chip.waitFor();
  await page.setViewportSize({ width: 1280, height: 770 });
  await page.reload();
  await chip.waitFor();
  await page.waitForLoadState("networkidle");
  assert.equal(await page.locator("iframe").count(), 0);
  event("preview.close", "other.html");
  await chip.click();
  await page.frameLocator("iframe").getByText("Try the article").waitFor();
  event("preview.close", "file:///work/a.html");
  await page.locator("iframe").waitFor({ state: "detached" });
  await page.reload();
  await page.getByText("Done", { exact: true }).waitFor();
  assert.equal(await chip.count(), 0);
});

test("dismissing a shortcut survives reload without hiding the same address from a later call", async t => {
  const messages = [];
  function offer(id, url) {
    messages.push({ id, role: "assistant", tool_calls: [{ id: "offer" + id, function: {
      name: "desktop_preview", arguments: JSON.stringify({ action: "open", url, label: "Report" }),
    } }] }, { id: id + 1, role: "tool", content: "ok", tool_call_id: "offer" + id },
    { id: id + 2, role: "assistant", content: "Ready " + id });
  }
  const local = "http://127.0.0.1:3010/report?token=private#part";
  offer(1, local);
  const { page } = await openSite(t, { lastChat: true, messages, hasTouch: true });
  await page.setViewportSize({ width: 375, height: 760 });
  const dismiss = button(page, "Dismiss preview");
  const shortcut = page.locator(".tl-preview-link");
  await dismiss.waitFor();
  assert.ok((await dismiss.boundingBox()).width >= 44);
  await dismiss.click();
  await shortcut.waitFor({ state: "detached" });
  assert.equal(await page.locator(".tl-link-dialog").count(), 0);
  assert.ok(!(await page.evaluate(() => localStorage.getItem("talaria:previews"))).includes("private"));
  await page.reload();
  await page.getByText("Ready 1", { exact: true }).waitFor();
  assert.equal(await shortcut.count(), 0);
  offer(4, local);
  await page.reload();
  await shortcut.filter({ hasText: "Same device only" }).waitFor();
  await dismiss.click();
  offer(7, "/work/report.html");
  await page.reload();
  await dismiss.click();
  await page.reload();
  await page.getByText("Ready 7", { exact: true }).waitFor();
  assert.equal(await shortcut.count(), 0);
  assert.equal(await page.locator(".tl-toolcard .tl-file-preview").count(), 1);
  assert.equal(page.context().pages().length, 1);
});

test("website previews restore as links, stay outside file readers and require a click", async t => {
  const reads = [];
  const { page, state } = await openSite(t, {
    lastChat: true,
    messages: [
      { id: 1, role: "assistant", tool_calls: [{ id: "web", function: {
        name: "desktop_preview", arguments: JSON.stringify({ action: "open", url: "https://preview.example/app", label: "Fleet" }),
      } }] },
      { id: 2, role: "tool", content: "ok", tool_call_id: "web" },
      { id: 3, role: "assistant", content: "Ready" },
    ],
    rpc(method) {
      if (method === "session.resume") return { result: { session_id: "rt", stored_session_id: "example" } };
    },
    intercept(method, path) { if (path.startsWith("/api/fs/")) reads.push(path); },
  });
  const event = (type, url) => state.socket.send(JSON.stringify({ jsonrpc: "2.0", method: "event",
    params: { type, session_id: "rt", payload: { url, label: "Live" } } }));
  const offer = page.locator(".tl-website-offer .tl-preview-link");
  await offer.waitFor();
  await page.reload();
  await offer.waitFor();
  assert.match(await offer.innerText(), /preview.example.*Fleet/);
  assert.equal(await page.locator("iframe").count(), 0);
  assert.equal(page.context().pages().length, 1);
  await page.evaluate(() => { window.open = (...args) => { window.opened = args; }; });
  await offer.click();
  const [url, , features] = await page.evaluate(() => window.opened);
  assert.equal(url, "https://preview.example/app");
  assert.match(features, /popup,noopener,noreferrer,.*left=/);
  assert.equal(await page.locator(".tl-website-offer .tl-head-icon").getAttribute("target"), "_blank");
  await page.evaluate(() => {
    window.opened = null;
    Object.defineProperty(navigator, "clipboard", { value: { writeText: text => { window.copied = text; } } });
  });
  const dialog = page.getByRole("dialog", { name: "Same device only" });
  const local = "http://localhost:3000/app?q=demo#part";
  event("preview.open", local);
  await offer.filter({ hasText: "Same device only" }).waitFor();
  assert.equal(await page.locator(".tl-website-offer a").count(), 0);
  await offer.click();
  await dialog.getByText(local, { exact: true }).waitFor();
  await button(dialog, "Copy URL").click();
  await button(dialog, "Copied").waitFor();
  assert.equal(await page.evaluate(() => window.copied), local);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await offer.click();
  await dialog.waitFor();
  await page.setViewportSize({ width: 375, height: 740 });
  const next = "http://127.0.0.1:3001/";
  event("preview.open", next);
  await dialog.waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => window.opened), null);
  event("preview.close", local);
  event("preview.open", "https://user:secret@example.org");
  await offer.click();
  await dialog.getByText(next, { exact: true }).waitFor();
  assert.equal(await page.locator(".tl-website-offer a").count(), 0);
  assert.equal(await page.evaluate(() => window.opened), null);
  await button(dialog, "Open on this device anyway").click();
  assert.deepEqual(await page.evaluate(() => window.opened), [next, "_blank", "noopener,noreferrer"]);
  await dialog.waitFor({ state: "detached" });
  event("preview.close", next);
  await offer.waitFor({ state: "detached" });
  assert.deepEqual(reads, []);
});

test("a bridged Desktop Preview has a separate local preview button live and in history", async t => {
  const args = { calls: [{ name: "desktop_preview", arguments: {
    action: "open", url: "/work/review/site/index.html", label: "Design 三語原型",
  } }] };
  const result = { success: true, url: args.calls[0].arguments.url, label: args.calls[0].arguments.label };
  const messages = rows(1, () => "Review the design");
  const reads = [];
  const { page, state } = await openSite(t, {
    lastChat: true, profile: "studio", messages,
    rpc(method) {
      if (method === "session.resume") return { result: { session_id: "rt", stored_session_id: "example" } };
    },
    intercept(method, path, params) {
      if (path === "/api/fs/read-text") {
        reads.push(Object.fromEntries(params));
        return { json: htmlFile() };
      }
    },
  });
  await page.getByText("Review the design", { exact: true }).waitFor();
  const event = (type, payload) => state.socket.send(JSON.stringify({ jsonrpc: "2.0", method: "event",
    params: { type, session_id: "rt", payload: { tool_id: "p", name: "tool_call", ...payload } } }));
  const chip = page.locator(".tl-toolcard .tl-file-preview");
  event("tool.start", { args });
  await page.locator(".tl-toolcard-running").waitFor();
  assert.equal(await chip.count(), 0);
  event("tool.complete", { result });
  await chip.waitFor();
  assert.match(await chip.innerText(), /Design 三語原型/);
  assert.equal(reads.length, 0);
  await chip.click();
  await page.locator(".tl-html-pane").frameLocator("iframe").getByText("Try the article").waitFor();
  messages.push(
    { id: 2, role: "assistant", tool_calls: [{ id: "p", function: { name: "tool_call", arguments: JSON.stringify(args) } }] },
    { id: 3, role: "tool", content: JSON.stringify(result), tool_call_id: "p" },
  );
  await page.setViewportSize({ width: 375, height: 760 });
  await page.reload();
  const shortcut = page.locator(".tl-preview-link");
  await shortcut.waitFor();
  assert.match(await shortcut.innerText(), /Design 三語原型/);
  assert.equal(await shortcut.getAttribute("title"), result.url);
  await page.locator(".tl-toolcard-head").click();
  await page.locator(".tl-toolcard-body").getByText(/"success": true/).waitFor();
  assert.equal(reads.length, 1);
  await chip.click();
  await page.frameLocator("iframe").getByText("Try the article").waitFor();
  assert.equal(await shortcut.count(), 0);
  assert.equal(reads.length, 2);
  for (const read of reads) {
    assert.equal(read.path, result.url);
    assert.equal(read.session_id, "example");
    assert.equal(read.profile, "studio");
  }
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { openSite } from "./site.mjs";

const KB = "/api/plugins/kanban";
const now = Math.floor(Date.now() / 1000);
const card = (id, status, more = {}) => ({
  id, title: `Card ${id}`, body: null, assignee: "writer", status, priority: 0, created_at: now - 9000, started_at: now - 8000,
  link_counts: { parents: 0, children: 0 }, comment_count: 0, progress: null, ...more,
});
const done = (id) => card(id, "done", { completed_at: now - 120, latest_summary: `Result ${id}` });
const long = "The mail server wants a key. ".repeat(12).trim();

async function openBoards(t, { focus = true, board, broken = false, ...options } = {}) {
  const read = [];
  const state = { broken };
  const cards = {
    default: [
      card("t_stuck", "blocked", { session_id: "ordered", created_by: "writer" }),
      card("t_doing", "running"), done("t_one"), done("t_two"),
    ],
    "talaria-focus": [card("t_data", "blocked", { title: "Data", idempotency_key: "focus:recent:0", body: JSON.stringify({
      talaria: "recent", v: 1, page: 0, pages: 8, at: now - 7200, items: [{
        id: "i1", code: "LAB-12", title: "<b>Issue</b> title", url: "https://multica.example/LAB-12", state: "doing", at: now - 60,
        card: null, chat: { profile: "default", chat_id: "example" },
        steps: [{ at: now - 60, kind: "said", by: "Agent", text: "Halfway" }],
        links: [{ at: now - 60, url: "https://preview.example/shop" }, { at: now - 60, url: "https://git.example/a/b/pulls/12" }],
      }],
    }) })],
  };
  const site = await openSite(t, {
    intercept(method, path, params) {
      const slug = params.get("board");
      if (path === `${KB}/boards`) {
        const slugs = ["default", ...(focus ? ["talaria-focus"] : [])];
        return { json: { current: "default", boards: slugs.map((slug) => ({ slug, name: slug === "default" ? "Main board" : "Focus data", archived: false, total: 1, counts: {} })) } };
      }
      if (path === `${KB}/workflow`) return { json: { columns: [{ key: "blocked", label: "Blocked", drag_target: true }, { key: "done", label: "Done", drag_target: true }], manual: {} } };
      if (path === `${KB}/board`) {
        if (state.broken) return { status: 500, json: {} };
        return { json: { columns: [{ name: "blocked", tasks: cards[slug] }], assignees: ["writer"], latest_event_id: 1 } };
      }
      if (path.startsWith(`${KB}/tasks/`)) {
        const id = path.split("/").pop();
        read.push(id);
        const event = (n, kind, at, payload = null) => ({ id: n, kind, created_at: at, payload, run_id: null });
        return { json: {
          task: cards[slug].find((task) => task.id === id), links: { parents: [], children: [] }, link_tasks: [], runs: [],
          comments: id === "t_stuck" ? [{ id: 1, author: "sam", body: long, created_at: now - 4000 }] : [],
          events: [event(1, "created", now - 9000), event(2, "claimed", now - 8000),
            ...(id === "t_stuck" ? [event(3, "blocked", now - 300, { reason: '{"kind":"needs_input","reason":"All set. Ship it?"}' })] : []),
            ...(id === "t_one" ? [event(3, "completed", now - 120, { summary: "Result t_one" })] : [])],
        } };
      }
      if (path === "/api/sessions/ordered") return params.get("profile") === "writer" ? { json: { id: "ordered" } } : undefined;
      if (path === "/api/sessions/ordered/messages") return { json: { session_id: "ordered", messages: [{ role: "user", content: "Please send the letter" }] } };
    },
    rpc(method) {
      if (method === "profiles.list") return { result: { profiles: [{ name: "default", is_default: true }, { name: "writer" }] } };
    },
    ...options,
  });
  const { page } = site;
  if (board) await page.evaluate((slug) => localStorage.setItem("talaria:board", slug), board);
  await page.locator('.tl-mode button[title="Boards"], .tl-mode button[title="看板"]').first().click();
  return { ...site, read, state };
}

test("Recent opens first: one row per matter, finished ones folded, the course beside it", { timeout: 30_000 }, async (t) => {
  const { page, read } = await openBoards(t);
  const rows = page.locator(".tl-recent-row");
  await rows.first().waitFor();
  assert.equal(await page.locator(".tl-list .tl-row-selected").innerText(), "Recent");
  // The board that only carries data is not listed.
  assert.deepEqual(await page.locator(".tl-list-body .tl-bot-name").allInnerTexts(), ["Main board"]);
  assert.deepEqual(await page.locator(".tl-recent-title").allInnerTexts(), ["<b>Issue</b> title", "Card t_stuck", "Card t_doing"]);
  assert.deepEqual(await page.locator(".tl-recent-now").allInnerTexts(), ["Halfway", "Ship it?", "Started"]);
  assert.deepEqual(await page.locator(".tl-recent-filter button").allInnerTexts(), ["All", "Stuck 1", "Doing 2", "Done 2"]);
  assert.doesNotMatch(await page.locator(".tl-recent").innerText(), /t_data|Main board|"kind"/);
  assert.equal(await page.locator(".tl-recent-row .tl-recent-code").first().innerText(), "LAB-12");
  const results = page.locator(".tl-recent-row .tl-recent-result");
  assert.deepEqual((await results.allInnerTexts()).map((text) => text.trim()), ["preview.example", "PR #12"]);
  assert.equal(await results.nth(1).getAttribute("href"), "https://git.example/a/b/pulls/12");
  // The badge opens the issue, and the row around it does not open with it.
  const badge = page.locator(".tl-recent-row a.tl-recent-code").first();
  assert.equal(await badge.getAttribute("href"), "https://multica.example/LAB-12");
  await page.context().route("https://multica.example/**", (route) => route.fulfill({ contentType: "text/html", body: "ok" }));
  const [opened] = await Promise.all([page.context().waitForEvent("page"), badge.click()]);
  await opened.close();
  assert.equal(await page.locator(".tl-recent-panel").count(), 0);
  await page.getByText(/^The Multica part is from /).waitFor();
  assert.deepEqual([...read].sort(), ["t_doing", "t_stuck"]);

  await page.locator(".tl-recent-fold").filter({ hasText: "2 finished" }).click();
  assert.equal(await rows.count(), 5);
  await rows.filter({ hasText: "Card t_one" }).click();
  const panel = page.locator(".tl-recent-panel");
  await panel.locator(".tl-timeline li").nth(2).waitFor();
  assert.deepEqual(await panel.locator(".tl-timeline-title").allInnerTexts(), ["Done", "Started", "Created"]);
  assert.equal(read.filter((id) => id === "t_one").length, 1);

  await rows.filter({ hasText: "Issue" }).click();
  const issue = panel.getByRole("link", { name: "LAB-12" });
  assert.equal(await issue.getAttribute("href"), "https://multica.example/LAB-12");
  await panel.getByRole("button", { name: "Original chat" }).waitFor();

  await page.locator(".tl-recent-filter button").nth(3).click();
  assert.equal(await rows.count(), 2);
  assert.equal(await page.locator(".tl-recent-fold").count(), 0);
});

test("a step's long text opens, the card's own detail lies over it, and the chat is found", { timeout: 30_000 }, async (t) => {
  const { page } = await openBoards(t, { focus: false });
  await page.locator(".tl-recent-row").filter({ hasText: "Card t_stuck" }).click();
  const panel = page.locator(".tl-recent-panel");
  const words = panel.locator(".tl-timeline-words").filter({ hasText: "mail server" });
  await words.waitFor();
  assert.equal(await page.getByText(/Multica/).count(), 0);
  const folded = (await words.boundingBox()).height;
  await panel.getByRole("button", { name: "Show more" }).click();
  assert.ok((await words.boundingBox()).height > folded);

  await panel.getByRole("button", { name: "Main board · t_stuck" }).click();
  const drawer = page.locator(".tl-drawer:not(.tl-recent-panel)");
  await drawer.getByRole("button", { name: "Delete" }).waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await drawer.count(), 0);
  await panel.getByRole("button", { name: "Original chat" }).click();
  await page.getByText("Please send the letter").waitFor();
});

test("Ask Hermes starts a new chat with the work in the composer, below what was typed there", { timeout: 30_000 }, async (t) => {
  const { page } = await openBoards(t);
  const row = page.locator(".tl-recent-row").filter({ hasText: "Issue" }), composer = page.locator(".tl-composer textarea");
  const ask = page.locator(".tl-recent-panel").getByRole("button", { name: "Ask Hermes" });
  await row.click();
  await ask.click();
  await composer.waitFor();
  const text = await composer.inputValue();
  assert.match(text, /^Please look up this work.*\n\n<b>Issue<\/b> title\nMultica LAB-12 https:\/\/multica\.example\/LAB-12 \(multica issue get LAB-12\)\n/);
  assert.ok(await composer.evaluate((node) => document.activeElement === node));
  await composer.fill("My own words");
  await page.locator('.tl-mode button[title="Boards"]').first().click();
  await row.click();
  await ask.click();
  await composer.waitFor();
  assert.equal(await composer.inputValue(), `My own words\n\n${text}`);
});

test("Recent marks what changed since the last visit, shows only that, and sums up in a new chat", { timeout: 30_000 }, async (t) => {
  const { page } = await openBoards(t);
  const rows = page.locator(".tl-recent-row"), news = page.locator(".tl-recent-news"), tab = (name) => page.locator(`.tl-mode button[title="${name}"]`).first();
  await rows.first().waitFor();
  assert.equal(await news.count(), 0);
  // An hour ago one matter had another state and a finished one was not there.
  await tab("Files").click();
  await page.evaluate(() => {
    const seen = JSON.parse(localStorage.getItem("talaria:recent-seen"));
    seen.at -= 3600;
    seen.last["default/t_stuck"][0] = "doing";
    delete seen.last["default/t_one"];
    localStorage.setItem("talaria:recent-seen", JSON.stringify(seen));
  });
  await tab("Boards").click();
  await news.waitFor();
  assert.equal((await news.innerText()).trim(), "2 changed");
  assert.equal(await page.locator(".tl-recent-row .tl-recent-new").count(), 1);
  assert.equal(await page.locator(".tl-recent-fold .tl-recent-new").count(), 1);
  assert.notEqual(await page.locator(".tl-recent-row .tl-recent-new").evaluate((dot) => getComputedStyle(dot).backgroundColor), "rgba(0, 0, 0, 0)");
  await news.click();
  assert.deepEqual((await page.locator(".tl-recent-title").allInnerTexts()).sort(), ["Card t_one", "Card t_stuck"]);
  await news.click();
  assert.equal(await rows.count(), 3);
  await page.getByRole("button", { name: "Sum up" }).click();
  const composer = page.locator(".tl-composer textarea");
  await composer.waitFor();
  const text = await composer.inputValue();
  assert.match(text, /^Please sum up my work.*\n\nStuck \(1\)\n- Card t_stuck · t_stuck \(hermes kanban --board default show t_stuck\) · Ship it\?\n\nDoing \(2\)\n/);
  assert.match(text, /LAB-12 \(multica issue get LAB-12\) · Halfway/);
});

test("Recent opens whatever board was stored, until the reader picks one", { timeout: 30_000 }, async (t) => {
  const { page } = await openBoards(t, { board: "default" });
  const recent = page.locator(".tl-recent-row").first(), tab = (name) => page.locator(`.tl-mode button[title="${name}"]`).first();
  const view = () => page.evaluate(() => localStorage.getItem("talaria:board-view"));
  await recent.waitFor();
  assert.equal(await view(), null);
  // The pick is remembered when the tab is left and opened again, a board as well as Recent.
  await page.locator(".tl-list-body .tl-row").filter({ hasText: "Main board" }).click();
  await page.locator(".tl-card").first().waitFor();
  assert.equal(await view(), "board");
  await tab("Files").click();
  await tab("Boards").click();
  await page.locator(".tl-card").first().waitFor();
  assert.equal(await page.locator(".tl-recent").count(), 0);
  await page.locator(".tl-list-body .tl-row").filter({ hasText: "Recent" }).click();
  await recent.waitFor();
  assert.equal(await view(), "recent");
  assert.equal(await page.evaluate(() => localStorage.getItem("talaria:board")), "default");
});

test("when nothing can be read the page says so, and a retry fills it", { timeout: 30_000 }, async (t) => {
  const { page, state } = await openBoards(t, { focus: false, broken: true });
  await page.locator(".tl-recent .tl-error").waitFor();
  state.broken = false;
  await page.locator(".tl-recent").getByRole("button", { name: "Retry" }).click();
  await page.locator(".tl-recent-row").first().waitFor();
});

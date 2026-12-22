import { test } from "node:test";
import assert from "node:assert/strict";
import { openSite } from "./site.mjs";

const long = "One\n\n**Two**\n" + "More ".repeat(60) + "Last";
const messages = [
  { id: 1, role: "user", content: "Before" },
  { id: 2, role: "assistant", content: long },
  { id: 3, role: "user", content: "After" },
];
const resume = id => ({ result: { session_id: id, stored_session_id: id, revision: 5, execution_generation: 12 } });
const button = (node, name) => node.getByRole("button", { name, exact: true });

test("a group chat keeps attachments, message and Send in one row", async t => {
  const room = { room_id: "studio", name: "Studio chat", authority_epoch: 1, members: [] };
  const { page } = await openSite(t, { rpc(method) {
    if (method === "groups.capabilities") return { result: { driver: true, methods: ["groups.send", "groups.attachment.upload"] } };
    if (method === "groups.list") return { result: { rooms: [room] } };
    if (method === "groups.state") return { result: { room } };
  } });
  await page.getByText(room.name, { exact: true }).first().click();
  const row = page.locator(".tl-room .tl-input-row");
  await row.locator(".tl-room-attach").waitFor();
  for (const width of [1350, 375]) {
    await page.setViewportSize({ width, height: 800 });
    const bottoms = await row.locator("button, textarea").evaluateAll(nodes =>
      nodes.map(n => Math.round(n.getBoundingClientRect().bottom)));
    assert.equal(bottoms.length, 3);
    assert.equal(new Set(bottoms).size, 1, `group composer wraps at ${width}px`);
  }
});

test("touch keeps a generous target around the small quote close icon", async t => {
  const { page } = await openSite(t, { lastChat: true, messages, hasTouch: true, rpc(method) {
    if (method === "session.resume") return resume("example");
  } });
  await page.setViewportSize({ width: 375, height: 750 });
  await button(page.locator(".tl-turn-assistant"), "Quote").tap();
  const remove = button(page, "Remove · Quote");
  const box = await remove.boundingBox();
  assert.ok(box.width >= 44 && box.height >= 44);
  assert.ok((await remove.locator(".tl-icon").boundingBox()).width <= 16);
  await remove.tap();
  assert.equal(await remove.count(), 0);
});

test("a quote keeps the draft editable and sends the full text, then folds again", async t => {
  const sent = [];
  const { page } = await openSite(t, { lastChat: true, messages, rpc(method, params) {
    if (method === "session.resume") return resume("example");
    if (method === "prompt.submit") { sent.push(params.text); return { result: { status: "started" } }; }
  } });
  await page.setViewportSize({ width: 380, height: 750 });
  const input = page.locator(".tl-input");
  await input.fill("My reply");
  const quote = button(page.locator(".tl-turn-assistant"), "Quote");
  await quote.click();
  const card = page.locator(".tl-composer .tl-quote-body");
  await card.waitFor();
  assert.equal(await input.inputValue(), "My reply");
  assert.ok(!(await card.textContent()).includes("**"));
  const height = (await card.boundingBox()).height;
  await card.click();
  assert.equal(await card.getAttribute("aria-expanded"), "true");
  assert.ok((await card.boundingBox()).height > height);
  const remove = button(page, "Remove · Quote");
  assert.ok((await remove.locator(".tl-icon").boundingBox()).width <= 16);
  assert.equal(await remove.evaluate(node => getComputedStyle(node).borderTopWidth), "0px");
  assert.equal((await remove.boundingBox()).width, 32);
  await remove.click();
  assert.equal(await input.inputValue(), "My reply");
  await quote.click();
  await input.fill("Next");
  await input.press("Enter");
  const saved = page.locator(".tl-user .tl-quote-body");
  await saved.waitFor();
  assert.equal(await saved.getAttribute("aria-expanded"), "false");
  await saved.click();
  assert.equal(await saved.locator(":scope > span").textContent(), long);
  assert.deepEqual(sent, [long.split("\n").map(line => "> " + line).join("\n") + "\n\nNext"]);
});

test("branch follows the selected row on a separate gateway and opens the new chat", async t => {
  const calls = [];
  const { page } = await openSite(t, { lastChat: true, profile: "writer", messages,
    intercept(method, path) {
      if (path === "/api/sessions/child/messages") return { json: { messages: messages.slice(0, 2) } };
    },
    rpc(method, params) {
      if (method === "profiles.list") return { result: { profiles: [{ name: "writer" }] } };
      if (method === "session.resume") return resume(params.session_id);
      if (method === "session.mutate") {
        calls.push(params);
        return { result: { branched_session_id: "child" } };
      }
    },
  });
  await button(page.locator(".tl-turn-assistant"), "Branch").click();
  await page.locator(".tl-toast").filter({ hasText: "Branch created" }).waitFor();
  assert.equal(calls.length, 1);
  const [branch] = calls;
  assert.ok(branch.request_id);
  assert.deepEqual(branch, { request_id: branch.request_id, operation: "branch", session_id: "example",
    profile: "writer", payload: { through_message_id: 2 }, expected_revision: 5, expected_generation: 12 });
  assert.deepEqual(await page.locator(".tl-user").allTextContents(), ["Before"]);
});

test("the agent menu renames inside Talaria, Escape cancels, Enter saves once", async t => {
  const updates = [];
  const { page } = await openSite(t, {
    locale: "zh-TW",
    intercept(method, path) {
      if (path === "/api/sessions") return { json: { sessions: [
        { id: "example", title: "Draft title", source: "gui", last_active: Date.now() / 1000, message_count: 1 },
      ], total: 1 } };
      if (path.endsWith("/mutation-snapshot")) return { json: { runtime_revision: 1, runtime_generation: 1 } };
      if (path.startsWith("/api/sessions/example") && method !== "GET") {
        updates.push(method); return { json: {} };
      }
    },
    rpc(method) {
      if (method === "profiles.list") return { result: { profiles: [{ name: "default", is_default: true }] } };
    },
  });
  const row = page.locator(".tl-nested").filter({ hasText: "Draft title" });
  const dialog = page.getByRole("dialog", { name: "重新命名" });
  for (const key of ["Escape", "Enter"]) {
    await row.click({ button: "right" });
    await page.getByRole("menuitem", { name: "重新命名" }).click();
    const input = dialog.getByRole("textbox");
    assert.equal(await input.inputValue(), "Draft title");
    assert.equal(await input.evaluate(el => el.selectionEnd - el.selectionStart), 11);
    await input.fill("Updated");
    const saved = key === "Enter" && page.waitForResponse(r => r.request().method() === "PATCH");
    await input.press(key);
    if (saved) await saved;
    await dialog.waitFor({ state: "detached" });
    await page.waitForLoadState("networkidle");
    assert.equal(updates.length, key === "Enter" ? 1 : 0);
  }
});

test("a blocked notification link stays inside a dismissible notice", async t => {
  const { page } = await openSite(t, {
    lastChat: true, messages: [{ id: 4, role: "user", display_kind: "internal_notification", content: "[Local link](http://localhost/fixture)" }],
    rpc(method) { if (method === "session.resume") return resume("example"); },
  });
  await page.getByText("Local link", { exact: true }).click();
  const notice = page.getByRole("dialog", { name: /private address/ });
  await button(notice, "Close").click();
  await notice.waitFor({ state: "detached" });
  assert.equal(page.context().pages().length, 1);
});

async function checkEnvFields(form) {
  const value = form.locator("#tl-env-value");
  assert.equal(await value.getAttribute("type"), "password");
  assert.equal(await value.getAttribute("autocomplete"), "one-time-code");
  assert.equal(await form.locator("#tl-env-name").getAttribute("autocomplete"), "off");
  for (const field of [form.locator("#tl-env-name"), value]) {
    assert.equal(await field.getAttribute("data-1p-ignore"), "true");
    assert.equal(await field.getAttribute("data-lpignore"), "true");
  }
}

test("environment values stay masked without login autofill in settings, including edits", async t => {
  const { page } = await openSite(t, {
    lastChat: true, profile: "writer",
    intercept(method, path) {
      if (path === "/api/env" && method === "GET") return { json: { FIXTURE_KEY: { is_set: true } } };
    },
    rpc(method) { if (method === "session.resume") return resume("example"); },
  });
  await button(page, "Settings").click();
  await page.getByRole("tab", { name: "Bots", exact: true }).click();
  await page.getByRole("tab", { name: "Environment variables" }).click();
  await checkEnvFields(page);
  await button(page.locator(".tl-mgmt-row").filter({ hasText: "FIXTURE_KEY" }), "Edit").click();
  await checkEnvFields(page);
  assert.equal(await page.locator("#tl-env-value").inputValue(), "");
});

test("Escape cancels only the nested overwrite question and keeps the private form", async t => {
  const writes = [];
  const { page } = await openSite(t, {
    lastChat: true, profile: "writer",
    intercept(method, path) {
      if (path !== "/api/env") return;
      if (method !== "GET") writes.push(method);
      return { json: method === "GET" ? { FIXTURE_KEY: { is_set: true } } : { ok: true, key: "FIXTURE_KEY" } };
    },
    rpc(method) { if (method === "session.resume") return resume("example"); },
  });
  const input = page.locator(".tl-input");
  await input.fill("/env FIXTURE_KEY");
  await input.press("Enter");
  const form = page.locator(".tl-env-dialog");
  await checkEnvFields(form);
  await form.locator("#tl-env-value").fill("fixture-value");
  await button(form, "Save").click();
  const dialog = page.locator(".tl-question-dialog");
  await dialog.waitFor();
  assert.doesNotMatch(await dialog.innerText(), /fixture-value/);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  assert.deepEqual(writes, []);
  assert.equal(await form.locator("#tl-env-value").inputValue(), "fixture-value");
  await button(form, "Save").click();
  const sent = page.waitForResponse(r => r.request().method() === "PUT");
  await button(dialog, "Confirm").click();
  await sent;
  assert.deepEqual(writes, ["PUT"]);
});

for (const outcome of ["cancel", "switch", "open"]) {
  test("branch while a reply runs: " + outcome, async t => {
    let running = true;
    const mutations = [];
    const { page, state } = await openSite(t, {
      lastChat: true, messages,
      intercept(method, path) {
        if (path === "/api/sessions") return { json: { sessions: [
          { id: "other", title: "Other topic", source: "gui", last_active: Date.now() / 1000, message_count: 2 },
        ], total: 1 } };
        if (path === "/api/sessions/other/messages") return { json: { messages: [{ id: 4, role: "user", content: "Other message" }] } };
        if (path === "/api/sessions/child/messages") return { json: { messages: messages.slice(0, 2) } };
      },
      rpc(method, params) {
        if (method === "profiles.list") return { result: { profiles: [{ name: "default", is_default: true }] } };
        if (method === "session.resume") return { result: { ...resume(params.session_id).result, running: params.session_id === "example" && running } };
        if (method === "session.mutate") {
          mutations.push(params);
          return mutations.length === 1 ? { error: { code: 4001, message: "session_busy" } } : { result: { branched_session_id: "child" } };
        }
      },
    });
    const emit = (type, payload) => state.socket.send(JSON.stringify({ jsonrpc: "2.0", method: "event",
      params: { type, session_id: "example", payload } }));
    const actions = button(page.locator(".tl-turn-assistant"), "Branch after reply");
    await actions.waitFor();
    emit("message.start", { turn_id: "turn" });
    emit("message.delta", { turn_id: "turn", text: "Still writing", segment: 0, offset: 0 });
    await page.getByText("Still writing").waitFor();
    assert.equal(await actions.count(), 1);
    await actions.click();
    const waiting = page.getByText("The branch will open when this chat is idle.");
    await waiting.waitFor();
    assert.equal(mutations.length, 0);
    if (outcome === "cancel") await button(page.locator(".tl-composer-wrap"), "Cancel").click();
    if (outcome === "switch") {
      await page.locator(".tl-nested").filter({ hasText: "Other topic" }).click();
      await page.getByText("Other message").waitFor();
    }
    running = false;
    emit("message.complete", { turn_id: "turn", status: "complete", text: "Done" });
    await waiting.waitFor({ state: "hidden" });
    if (outcome !== "open") {
      await page.waitForTimeout(600);
      assert.equal(mutations.length, 0);
      return;
    }
    await page.locator(".tl-toast").filter({ hasText: "Branch created" }).waitFor();
    assert.deepEqual(mutations.map(m => [m.session_id, m.payload.through_message_id]), [["example", 2], ["example", 2]]);
    assert.deepEqual(await page.locator(".tl-user").allTextContents(), ["Before"]);
  });
}

test("reopening mid-turn keeps the prompt above its tools when the first page contains only steps", async t => {
  const question = "Is it stuck?";
  const rows = [{ id: 1, role: "user", content: question }];
  for (let id = 2; id <= 122; id += 2) {
    rows.push({ id, role: "assistant", content: "Working " + id,
      tool_calls: [{ id: "c" + id, function: { name: "terminal", arguments: "{}" } }] });
    if (id < 122) rows.push({ id: id + 1, role: "tool", tool_call_id: "c" + id, content: "done" });
  }
  const { page } = await openSite(t, { lastChat: true,
    rpc(method) {
      if (method === "session.resume") return { result: { ...resume("example").result, running: true,
        pending: [{ status: "started", admission_id: "active", execution_generation: 12, text: question }] } };
    },
    intercept(method, path, params) {
      if (path !== "/api/sessions/example/messages") return;
      const end = rows.length - Number(params.get("offset"));
      return { json: { messages: rows.slice(Math.max(0, end - 120), end) } };
    },
  });
  await page.getByText("Working 122", { exact: true }).waitFor();
  await page.waitForLoadState("networkidle");
  const thread = page.locator(".tl-thread");
  assert.deepEqual(await thread.locator(".tl-user").allTextContents(), [question]);
  assert.ok(await thread.locator(".tl-turn").first().evaluate(el => el.classList.contains("tl-turn-user")));
  await page.locator(".tl-scroll").evaluate(el => { el.scrollTop = 0; });
  await page.getByText("Working 2", { exact: true }).waitFor();
  assert.deepEqual(await thread.locator(".tl-user").allTextContents(), [question]);
  assert.ok(await thread.locator(".tl-turn").first().evaluate(el => el.classList.contains("tl-turn-user")));
});

for (const added of [30, 120, 125]) {
  test("older history remains reachable after " + added + " rows arrive", async t => {
    let count = 360;
    const calls = [];
    const { page } = await openSite(t, { lastChat: true,
      rpc(method) {
        if (method === "session.resume") return { result: { ...resume("example").result, running: true } };
      },
      intercept(method, path, params) {
        if (path !== "/api/sessions/example/messages") return;
        const offset = Number(params.get("offset"));
        calls.push(offset);
        const end = Math.max(0, count - offset);
        const messages = Array.from({ length: Math.min(120, end) }, (_, i) => {
          const id = end - i;
          return { id, role: "user", content: "row " + id };
        }).reverse();
        return { json: { messages } };
      },
    });
    await page.locator(".tl-thread > .tl-more").waitFor();
    await page.waitForLoadState("networkidle");
    count += added;
    for (const id of [240, 120, 1]) {
      await page.locator(".tl-scroll").evaluate(el => { el.scrollTop = 0; });
      await page.getByText("row " + id, { exact: true }).waitFor({ timeout: 2000 });
    }
    assert.deepEqual(await page.locator(".tl-user").allTextContents(), Array.from({ length: 360 }, (_, i) => "row " + (i + 1)));
    assert.ok(calls.length <= 8);
  });
}

test("open at the latest reply, restore the reading line and reset for a new answer", async t => {
  const paragraph = "A long paragraph of the reply.\n\n".repeat(80);
  const history = [
    { id: 1, role: "assistant", content: paragraph },
    { id: 2, role: "user", content: "More?" },
    { id: 3, role: "assistant", content: "Opening paragraph\n\n" + paragraph, reasoning: "Notes" },
  ];
  const { page } = await openSite(t, {
    messages: history,
    intercept(method, path) {
      if (path === "/api/sessions") {
        const sessions = ["example", "other"].map((id, i) => ({
          id, title: "Chat " + id, source: "gui", last_active: 100 - i, message_count: 3, last_read_at: 99,
        }));
        return { json: { sessions, total: 2 } };
      }
      if (path === "/api/sessions/other/messages") return { json: { messages: [
        { id: 4, role: "assistant", content: paragraph }, { id: 5, role: "user", content: "Question" },
        { id: 6, role: "assistant", content: "Short reply" },
      ] } };
    },
    rpc(method, params) {
      if (method === "profiles.list") return { result: { profiles: [{ name: "default", is_default: true }] } };
      if (method === "session.resume") return resume(params.session_id);
    },
  });
  const open = async (id, text) => {
    await page.locator("button.tl-topic").filter({ hasText: "Chat " + id }).first().click();
    await page.locator(".tl-assistant").last().filter({ hasText: text }).waitFor();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  const offset = () => page.locator(".tl-assistant").last().evaluate(el =>
    el.getBoundingClientRect().top - el.closest(".tl-scroll").getBoundingClientRect().top);
  const jump = page.locator(".tl-jump-latest");
  await open("example", "Opening paragraph");
  await jump.waitFor();
  assert.ok(Math.abs(await offset() - 12) < 2);
  await page.locator(".tl-scroll").evaluate(el => new Promise(resolve => {
    el.addEventListener("scroll", () => resolve(), { once: true });
    el.scrollTop += 354;
  }));
  const at = await offset();
  await open("other", "Short reply");
  assert.equal(await jump.count(), 0);
  await open("example", "Opening paragraph");
  assert.ok(Math.abs(await offset() - at) < 2);
  await jump.click();
  await open("other", "Short reply");
  await open("example", "Opening paragraph");
  assert.equal(await jump.count(), 0);
  await open("other", "Short reply");
  history.push({ id: 7, role: "user", content: "Again" }, { id: 8, role: "assistant", content: "New answer\n\n" + paragraph });
  await open("example", "New answer");
  assert.ok(Math.abs(await offset() - 12) < 2);
});

test("the active sidebar topic follows tool and reply phases without exposing arguments", async t => {
  const { page, state } = await openSite(t, {
    messages,
    intercept(method, path) {
      if (path === "/api/sessions") return { json: { sessions: [
        { id: "example", title: "Live chat", source: "gui", last_active: 100, message_count: 3 },
      ], total: 1 } };
    },
    rpc(method) {
      if (method === "profiles.list") return { result: { profiles: [{ name: "default", is_default: true }] } };
      if (method === "session.resume") return { result: { ...resume("example").result, running: true } };
    },
  });
  const topic = page.locator("button.tl-topic").filter({ hasText: "Live chat" }).first();
  await topic.click();
  const emit = (type, payload) => state.socket.send(JSON.stringify({
    jsonrpc: "2.0", method: "event", params: { type, session_id: "example", payload },
  }));
  await topic.getByText("Thinking", { exact: true }).waitFor();
  emit("tool.start", { name: "terminal", tool_id: "a", args: { command: "private input" } });
  await topic.getByText("Using tools", { exact: true }).waitFor();
  assert.doesNotMatch(await topic.innerText(), /private input|terminal/);
  emit("tool.complete", { tool_id: "a" });
  emit("message.delta", { turn_id: "turn", text: "Still writing", segment: 0, offset: 0 });
  await topic.getByText("Writing reply", { exact: true }).waitFor();
});

for (const message of ["/us", "/v1/limits： test"]) test(`only exact commands get a badge, Enter sends ${message} as text`, async t => {
  const calls = [];
  const {page} = await openSite(t, {
    lastChat: true,
    rpc(method, params) {
      if (method === "session.resume") return resume("example");
      if (method === "commands.catalog") return { result: { pairs: [["/usage", "Usage"]] } };
      if (["slash.exec", "command.dispatch", "prompt.submit"].includes(method)) calls.push([method, params.text]);
    },
  });
  const input = page.locator(".tl-input");
  await input.fill("/us");
  await page.getByRole("option", {name: /usage/}).waitFor();
  await input.press("Tab");
  const badge = page.locator(".tl-draft-box .tl-command b");
  assert.equal(await badge.innerText(), "/usage");
  assert.equal(await page.locator(".tl-composer [role=status]").innerText(), "Usage");
  await input.pressSequentially("today");
  assert.equal(await input.inputValue(), "/usage today");
  assert.equal(await badge.innerText(), "/usage");
  await input.press("Home");
  await input.press("ArrowRight");
  await input.press("Delete");
  assert.equal(await input.inputValue(), "/sage today");
  assert.equal(await badge.count(), 0);
  await input.fill(message);
  assert.equal(await page.locator(".tl-command").count(), 0);
  await input.press("Enter");
  await page.locator(".tl-turn-user").filter({hasText:message}).waitFor();
  assert.deepEqual(calls, [["prompt.submit", message]]);
});

test("reply commands prefill an empty draft and restart only on explicit confirmation", async t => {
  const calls = [];
  const { page } = await openSite(t, {
    lastChat: true, messages: [{ id: 1, role: "assistant", content: "`/restart` `/model` `/usage` `/compact` `/tmp/report.md`" }],
    intercept(method, path) {
      if (path.includes("/api/fs/") || path.includes("/restart")) calls.push(method + " " + path);
      if (path === "/api/gateway/restart") return {json: {ok: true, name: "gateway-restart"}};
    },
    rpc(method, params) {
      if (method === "session.resume") return resume("example");
      if (method === "commands.catalog") return { result: { pairs: [["/usage", "Usage"]], commands: { "/restart": {desktop: "messaging"} } } };
      if (["slash.exec", "command.dispatch", "prompt.submit"].includes(method)) calls.push(method);
    },
  });
  const reply = page.locator(".tl-turn-assistant");
  const input = page.locator(".tl-input");
  const warning = page.getByRole("dialog", { name: /Restart the gateway.*interrupted/ });
  await button(reply, "/restart").click();
  await warning.waitFor();
  await button(warning, "Cancel").click();
  assert.equal(await input.inputValue(), "");
  await button(reply, "/usage").click();
  assert.equal(await input.inputValue(), "/usage ");
  await button(reply, "/compact").click();
  await page.locator(".tl-toast").filter({hasText: "clear your draft"}).waitFor();
  assert.equal(await input.inputValue(), "/usage ");
  await input.fill("/restart");
  assert.equal(await page.locator(".tl-command b").innerText(), "/restart");
  await input.press("Enter");
  await warning.waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await input.inputValue(), "/restart");
  await input.fill("/restart --force");
  await input.press("Enter");
  assert.equal(await input.inputValue(), "/restart --force");
  await input.fill("");
  await button(reply, "/model").click();
  assert.equal(await input.inputValue(), "/model ");
  assert.deepEqual(calls, []);
  await input.press("Enter");
  await page.locator(".tl-model-menu").waitFor();
  assert.deepEqual(calls, []);
  await reply.locator("a.tl-path[data-path='/tmp/report.md']").waitFor();
  await page.keyboard.press("Escape");
  await input.fill("don't send this");
  await button(reply, "/restart").click();
  assert.deepEqual(calls, []);
  await button(warning, "Restart gateway").click();
  await page.getByText("Gateway restart requested").waitFor();
  assert.equal(await input.inputValue(), "don't send this");
  assert.deepEqual(calls, ["POST /api/gateway/restart"]);
  await input.fill("/restart");
  await input.press("Enter");
  await button(warning, "Restart gateway").click();
  await page.waitForFunction(() => document.querySelector(".tl-input").value === "");
  assert.deepEqual(calls, ["POST /api/gateway/restart", "POST /api/gateway/restart"]);
});

test("clarify cards keep the recorded answers visible and raw choices in Details", async t => {
  const choices = ["Not selected", "Another option"];
  const responses = [
    { question: "Daily limit?", choices_offered: choices, status: "answered", user_response: "Custom <b>answer</b>\n50,000" },
    { question: "Which targets?", status: "answered", user_response: ["Web", "Android"] },
    { question: "Schedule?", status: "skipped", user_response: null },
    { question: "Anything else?", status: "unanswered", user_response: null },
  ];
  const { page } = await openSite(t, {
    lastChat: true, messages: [
      { id: 1, role: "assistant", content: "", tool_calls: [
        { id: "one", function: { name: "terminal", arguments: "{}" } },
        { id: "two", function: { name: "clarify", arguments: JSON.stringify({questions: [{question: "Daily limit?", choices}]}) } },
      ] },
      { id: 2, role: "tool", tool_call_id: "one", content: "Done" },
      { id: 3, role: "tool", tool_call_id: "two", content: JSON.stringify({responses, outcome: "timed_out"}) },
      { id: 4, role: "assistant", content: "All done" },
    ],
    rpc(method) { if (method === "session.resume") return resume("example"); },
  });
  const card = page.locator(".tl-toolcard").filter({ has: page.locator(".tl-qa") });
  await card.waitFor();
  assert.deepEqual(await card.locator("dt").allTextContents(), responses.map((r, i) => (i + 1) + ". " + r.question));
  const answers = card.locator("dd");
  assert.ok((await answers.nth(0).innerText()).includes(responses[0].user_response));
  assert.deepEqual(await answers.nth(1).locator("div").allTextContents(), ["Web", "Android"]);
  assert.equal(await answers.nth(2).innerText(), "Skipped");
  assert.equal(await answers.nth(3).innerText(), "Unanswered");
  assert.doesNotMatch(await card.innerText(), /Not selected|user_response/);
  await card.getByRole("button", { name: /Details/ }).click();
  assert.match(await card.innerText(), /Not selected/);
  await button(card, "Copy").waitFor();
  await card.getByRole("button", { name: /Details/ }).click();
  assert.equal(await card.locator("pre").count(), 0);
});

test("a live clarify becomes a card only after the tool returns a complete answer", async t => {
  const { page, state } = await openSite(t, {
    lastChat: true, messages,
    rpc(method) {
      if (method === "session.resume") return { result: { ...resume("example").result, running: true } };
    },
  });
  await page.locator(".tl-user").first().waitFor();
  const emit = (type, payload) => state.socket.send(JSON.stringify({
    jsonrpc: "2.0", method: "event", params: { type, session_id: "example", payload },
  }));
  emit("tool.start", { name: "clarify", tool_id: "live" });
  await page.locator(".tl-toolcard-running").waitFor();
  assert.equal(await page.locator(".tl-qa").count(), 0);
  const question = "Which one?";
  const answer = "a".repeat(8200);
  emit("tool.complete", { tool_id: "live", result: { responses: [{ question, status: "answered", user_response: answer }] } });
  const card = page.locator(".tl-qa");
  await card.waitFor();
  assert.equal(await card.locator("dt").innerText(), question);
  assert.ok((await card.locator("dd").textContent()).endsWith(answer));
  await page.setViewportSize({ width: 375, height: 800 });
  assert.ok(await card.evaluate(node => node.scrollWidth <= node.clientWidth));
});

test("message times retain yesterday off the divider and advance on return after midnight", async t => {
  const stamp = days => new Date(2026, 0, 2 - days, 10, 42).getTime() / 1000;
  const {page} = await openSite(t, {
    lastChat: true, locale: "zh-TW", messages: [
      {id: 1, role: "user", content: "Older", timestamp: stamp(3)},
      {id: 2, role: "assistant", content: "Previous", timestamp: stamp(1)},
      {id: 3, role: "user", content: "Also previous", timestamp: stamp(1)},
      {id: 4, role: "assistant", content: "Today", timestamp: stamp(0)},
    ],
    rpc(method) { if (method === "session.resume") return resume("example"); },
  });
  await page.setViewportSize({width: 360, height: 720});
  const times = page.locator(".tl-thread .tl-time");
  await times.nth(3).waitFor();
  const show = async day => {
    await page.clock.setFixedTime(new Date(2026, 0, day, 11));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  };
  await show(2);
  await page.locator(".tl-time").filter({hasText: "昨天"}).first().waitFor();
  const labels = await times.allTextContents();
  assert.match(labels[0], /2025.*10:42/);
  assert.match(labels[1], /^昨天 .*10:42/);
  assert.equal(labels[1], labels[2]);
  assert.equal(labels[1], "昨天 " + labels[3]);
  assert.ok(await times.evaluateAll(nodes => nodes.every(node => node.getBoundingClientRect().right <= innerWidth)));
  await show(3);
  await times.nth(3).filter({hasText: "昨天"}).waitFor();
  assert.doesNotMatch(await times.nth(1).innerText(), /昨天/);
});

const recordedWrite = (name, args, result) => [
  { id: 1, role: "assistant", content: "", tool_calls: [
    {id: "write", function: {name, arguments: JSON.stringify(args)}},
  ] },
  { id: 2, role: "tool", tool_call_id: "write", tool_name: name, content: JSON.stringify(result) },
  { id: 3, role: "assistant", content: "Done" },
];

test("a wrapped schedule shows only its own latest completed report on demand", async t => {
  const job = {job_id: "daily", name: "Digest", deliver: "inbox"};
  const calls = [{name: "cronjob_manage", arguments: {action: "create"}}];
  const run = {id: "right", source: "cron", cron_job_id: "daily", profile: "writer", ended_at: 1700000000};
  const reads = [];
  let deleted = false;
  const {page} = await openSite(t, {
    lastChat: true, profile: "writer", messages: recordedWrite("tool_call", {calls}, {success: true, job}),
    rpc(method) { if (method === "session.resume") return resume("example"); },
    intercept(method, path, params) {
      if (path === "/api/cron/jobs" && params.get("profile") === "writer")
        return {json: [{id: "other", profile: "writer", name: "Digest"},
          ...deleted ? [] : [{id: "daily", profile: "writer", name: "Renamed job"}]]};
      if (path === "/api/cron/jobs/daily/runs") {
        reads.push([method, path, params.get("profile")]);
        return {json: {runs: [
          {...run, id: "wrong", profile: "another"}, {...run, id: "wrong", cron_job_id: "other"},
          {...run, id: "wrong", ended_at: null}, {...run, id: "wrong", scheduler_owned: true},
          {...run, id: "wrong", source: "cron_output"}, run, {...run, id: "older"},
        ]}};
      }
      if (/^\/api\/sessions\/(right|wrong|older)\/messages$/.test(path)) {
        reads.push([method, path, params.get("profile")]);
        return {json: {messages: [{role: "assistant", content: "Delivered report"}]}};
      }
    },
  });
  const card = page.locator(".tl-receipt");
  await card.waitFor();
  assert.deepEqual(reads, []);
  await button(card, "Latest report").click();
  await card.getByText("Delivered report").waitFor();
  assert.match(await card.innerText(), /Renamed job/);
  assert.deepEqual(reads, [["GET", "/api/cron/jobs/daily/runs", "writer"], ["GET", "/api/sessions/right/messages", "writer"]]);
  await button(card, "Collapse the report").click();
  deleted = true;
  await button(card, "Latest report").click();
  await card.getByText("No completed report available").waitFor();
  assert.doesNotMatch(await card.innerText(), /Delivered report/);
  assert.equal(reads.length, 2);
});

test("a schedule receipt opens its own job in the chat profile", async t => {
  const job = {job_id: "daily", name: "Digest", schedule: "0 8 * * *", deliver: "local"};
  const {page} = await openSite(t, {
    lastChat: true, profile: "writer", messages: recordedWrite("cronjob_manage", {action: "create"}, {success: true, job}),
    rpc(method) { if (method === "session.resume") return resume("example"); },
    intercept(method, path, params) {
      if (path === "/api/cron/jobs" && params.get("profile") === "writer")
        return { json: [{id: "daily", name: "Current digest", enabled: true, profile: "writer", schedule: {}, prompt: "Review"}] };
    },
  });
  const card = page.locator(".tl-receipt");
  assert.match(await card.innerText(), /Job created/);
  assert.match(await card.innerText(), /Save only/);
  await button(card, "Open").click();
  await page.locator(".tl-chat-title").filter({hasText: "Current digest"}).waitFor();
});

test("preview a task in chat before choosing to open its original board", async t => {
  const {page} = await openSite(t, {
    lastChat: true, messages: [
      ...recordedWrite("kanban_create", {title: "Review", assignee: "writer", board: "ops"},
        {ok: true, task_id: "t_2", status: "todo", gated: true, gated_by: "t_1"}),
      {id: 98, role: "user", content: "[kanban] Task t_3 blocked\nBoard: ops"},
      {id: 99, role: "user", display_kind: "internal_notification", content: "[kanban] Task t_3 blocked"},
      {id: 100, role: "user", display_kind: "internal_notification", content: "private",
        display_metadata: {display_text: "[kanban] Task t_2 blocked; needs attention.\nBoard: ops"}},
    ],
    rpc(method) { if (method === "session.resume") return resume("example"); },
    intercept(method, path, params) {
      if (path.endsWith("/tasks/t_2") && params.get("board") === "ops") return {json: {
        task: {id: "t_2", title: "Current title", status: "todo", body: "More information", assignee: "writer", priority: 1},
        link_tasks: [], runs: [], events: [], comments: [{id: 1, author: "writer", body: "A comment", created_at: 10}],
      }};
      if (path.endsWith("/boards")) return {json: {boards: [{slug: "ops", name: "Ops"}, {slug: "default", name: "Default"}], current: "default"}};
      if (path.endsWith("/board")) return {json: {columns: [], assignees: []}};
    },
  });
  const card = page.locator(".tl-receipt");
  assert.match(await card.innerText(), /t_1/);
  const input = page.locator(".tl-composer textarea");
  await input.fill("unfinished");
  const preview = page.locator(".tl-task-preview [role=dialog]");
  for (const width of [1280, 375]) {
    await page.setViewportSize({width, height: 800});
    await button(page, "View task").click();
    await preview.getByText("More information").waitFor();
    assert.match(await preview.innerText(), /A comment/);
    assert.equal(await input.isVisible(), true);
    assert.equal(await preview.locator("textarea,select").count(), 0);
    const box = await preview.boundingBox();
    assert.ok(width === 375 ? Math.abs(2 * box.x + box.width - width) < 2 : box.x + box.width === width);
    await page.keyboard.press("Escape");
    await preview.waitFor({state: "hidden"});
    assert.equal(await input.inputValue(), "unfinished");
  }
  await button(card, "Preview").click();
  await button(preview, "View on board").click();
  await page.locator(".tl-drawer .tl-task-title").getByText("Current title").waitFor();
});

test("a staged memory is visible live but its content stays inside details", async t => {
  const {page, state} = await openSite(t, {
    lastChat: true, messages,
    rpc(method) { if (method === "session.resume") return { result: { ...resume("example").result, running: true } }; },
  });
  await page.locator(".tl-user").first().waitFor();
  state.socket.send(JSON.stringify({jsonrpc: "2.0", method: "event", params: {
    type: "tool.complete", session_id: "example", payload: {name: "memory", tool_id: "save",
      args: {target: "user", action: "add", content: "private note"}, result: {success: true, staged: true, pending_id: "p"}},
  }}));
  const card = page.locator(".tl-toolcard").filter({has: page.locator(".tl-receipt")});
  assert.match(await card.innerText(), /pending approval/);
  assert.doesNotMatch(await card.innerText(), /private note/);
  await card.locator(".tl-toolcard-head").click();
  assert.match(await card.innerText(), /private note/);
});

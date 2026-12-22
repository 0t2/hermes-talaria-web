import { test } from "node:test";
import assert from "node:assert/strict";
import { openSite, deferred, png } from "./site.mjs";

const original = { admission_id: "first", status: "queued", text: "same", controls: ["replace", "steer"] };
const other = { ...original, admission_id: "second", controls: [] };
const held = deferred();

async function openQueue(t, receipt = { status: "queued" }, cancel) {
  const calls = [];
  const { page, state } = await openSite(t, {
    profile: "writer", lastChat: true,
    messages: [{ role: "user", content: "Current prompt" }],
    rpc(method, params, respond) {
      if (method === "profiles.list") return { result: { profiles: [{ name: "writer" }] } };
      if (method === "session.resume") return { result: {
        session_id: "runtime", stored_session_id: "example", running: true,
        queue_held: false, pending: [original, other, { ...original, display_kind: "hidden", text: "private" }],
      } };
      if (method.startsWith("prompt.") || method === "session.interrupt") calls.push([method, params]);
      if (method === "prompt.steer_queued") return { result: { status: "started", admission_id: params.admission_id } };
      if (method === "prompt.cancel" && cancel) { cancel.resolve(respond); return null; }
      if (method === "prompt.receipt") {
        if (receipt === held) { held.resolve(respond); return null; }
        return { result: receipt };
      }
      if (method === "prompt.replace_queued") {
        if (calls.length === 1) return { error: { code: 4090, message: "Retry edit" } };
        return { result: { status: "queued", admission_id: "edited" } };
      }
    },
  });
  const rows = page.locator(".tl-queue-item");
  await rows.nth(1).waitFor();
  const emit = (type, payload) => state.socket.send(JSON.stringify({
    jsonrpc: "2.0", method: "event", params: { type, session_id: "runtime", payload },
  }));
  const publish = pending => {
    emit("session.info", { running: true, pending, queue_held: false });
    emit("message.complete", { admission_id: pending.length === 1 ? "edited" : "first", text: "", content: "", outcome: "cancelled" });
  };
  return { page, rows, publish, calls };
}
const action = (root, name) => root.getByRole("button", { name, exact: true });

test("an edit retries with its original id and follows the new admission at the tail", async t => {
  const { page, rows, publish, calls } = await openQueue(t);
  assert.equal(await rows.count(), 2);
  assert.equal(await action(rows.nth(1), "Edit").count(), 0);
  assert.equal(await page.getByText("private").count(), 0);
  const draft = page.locator(".tl-composer textarea");
  await draft.fill("Separate draft");
  await action(rows.first(), "Edit").click();
  const field = page.locator(".tl-queue textarea");
  assert.equal(await field.inputValue(), "same");
  assert.ok(await action(rows.first(), "Save").isDisabled());
  await field.fill("   ");
  assert.ok(await action(rows.first(), "Save").isDisabled());
  await field.press("Escape");
  assert.deepEqual(calls, []);
  await action(rows.first(), "Edit").click();
  await field.fill("updated");
  await action(rows.first(), "Save").click();
  await page.locator(".tl-note.tl-error").first().waitFor();
  assert.equal(await field.inputValue(), "updated");
  await action(rows.first(), "Save").click();
  await page.waitForLoadState("networkidle");
  assert.equal(calls.length, 2);
  assert.equal(calls[0][0], "prompt.replace_queued");
  const edit = calls[0][1];
  assert.ok(edit.submission_id);
  assert.deepEqual(edit, { session_id: "runtime", admission_id: "first", text: "updated", submission_id: edit.submission_id, profile: "writer" });
  assert.deepEqual(calls[1], calls[0]);
  publish([other, { ...original, admission_id: "edited", text: "updated" }]);
  await rows.nth(1).getByText("updated").waitFor();
  await action(rows.nth(1), "Withdraw").click();
  await page.waitForLoadState("networkidle");
  const target = { profile: "writer", session_id: "runtime", admission_id: "edited" };
  assert.deepEqual(calls.slice(2), [["prompt.receipt", target], ["prompt.cancel", target]]);
  publish([other]);
  await rows.nth(1).waitFor({ state: "detached" });
  assert.equal(await draft.inputValue(), "Separate draft\nupdated");
  assert.ok(await draft.evaluate(el => el.selectionStart === el.value.length && el.selectionEnd === el.value.length));
  const composer = page.locator(".tl-composer");
  assert.ok(await action(composer, "Queue").isVisible());
  assert.equal(await action(composer, "Stop").count(), 0);
  await draft.fill("  ");
  await action(composer, "Stop").locator(".tl-stop-square").waitFor();
  assert.equal(await action(composer, "Queue").count(), 0);
  await draft.fill("New message");
  await action(composer, "Queue").locator("svg").waitFor();
  await draft.fill("");
  await action(composer, "Stop").click();
  await page.waitForLoadState("networkidle");
  assert.equal(calls.at(-1)[0], "session.interrupt");
});

test("withdraw waits for confirmation and preserves text typed while cancelling", async t => {
  const cancel = deferred();
  const { page, rows, publish } = await openQueue(t, undefined, cancel);
  const draft = page.locator(".tl-composer textarea");
  await action(rows.nth(1), "Withdraw").click();
  const acknowledge = await cancel.promise;
  publish([original]);
  await rows.nth(1).waitFor({ state: "detached" });
  assert.equal(await draft.inputValue(), "");
  await draft.fill("new draft");
  acknowledge({ result: { status: "cancelled" } });
  await page.waitForFunction(() => document.querySelector(".tl-composer textarea").value === "new draft\nsame");
});

test("a failed withdrawal leaves the draft alone", async t => {
  const cancel = deferred();
  const { page, rows } = await openQueue(t, undefined, cancel);
  const draft = page.locator(".tl-composer textarea");
  await draft.fill("keep");
  await action(rows.first(), "Withdraw").click();
  (await cancel.promise)({ error: { code: 4090, message: "Withdrawal failed" } });
  await page.locator(".tl-note.tl-error").first().waitFor();
  assert.equal(await draft.inputValue(), "keep");
});

test("a claimed admission cannot be withdrawn from a stale list", async t => {
  const { page, rows, calls } = await openQueue(t, { status: "started" });
  await action(rows.first(), "Withdraw").click();
  await page.getByText(/chat changed meanwhile/).waitFor();
  assert.deepEqual(calls.map(([method]) => method), ["prompt.receipt"]);
  assert.equal(await page.locator(".tl-composer textarea").inputValue(), "");
});

test("an old queued receipt cannot authorize a withdrawn row after a live update", async t => {
  const { page, rows, publish, calls } = await openQueue(t, held);
  await action(rows.first(), "Withdraw").click();
  const resume = await held.promise;
  publish([other]);
  await rows.nth(1).waitFor({ state: "detached" });
  resume({ result: { status: "queued" } });
  await page.getByText(/chat changed meanwhile/).waitFor();
  assert.deepEqual(calls.map(([method]) => method), ["prompt.receipt"]);
  assert.equal(await page.locator(".tl-composer textarea").inputValue(), "");
});

test("local queue edits restore text to the composer and withdraw sends no RPC", async t => {
  const calls = [];
  const { page } = await openSite(t, { lastChat: true,
    rpc(method) {
      if (method === "session.resume") return { result: { session_id: "runtime", stored_session_id: "example", running: true } };
      if (method.startsWith("prompt.") || method === "session.interrupt") calls.push(method);
    },
  });
  const composer = page.locator(".tl-composer");
  const draft = composer.locator("textarea");
  await action(composer, "Stop").waitFor();
  await draft.fill("local");
  await action(composer, "Queue").click();
  const row = page.locator(".tl-queue-item");
  await action(row, "Edit").click();
  assert.equal(await draft.inputValue(), "local");
  await draft.fill("updated");
  await action(composer, "Queue").click();
  await row.getByText("updated").waitFor();
  await action(row, "Withdraw").click();
  await row.waitFor({ state: "detached" });
  assert.equal(await draft.inputValue(), "updated");
  assert.ok(await draft.evaluate(el => el.selectionStart === el.value.length && el.selectionEnd === el.value.length));
  assert.deepEqual(calls, []);
});

test("withdrawing into a full draft preserves all photos but cannot queue an oversized batch", async t => {
  const { page } = await openSite(t, { lastChat: true, rpc(method) {
    if (method === "session.resume") return { result: { session_id: "runtime", stored_session_id: "example", running: true } };
  } });
  const composer = page.locator(".tl-composer");
  const pick = composer.locator("input[type=file]");
  const photo = name => ({ name: name + ".png", mimeType: "image/png", buffer: Buffer.from(png.split(",")[1], "base64") });
  const draft = composer.locator(".tl-pending-item");
  const row = page.locator(".tl-queue-item");
  await action(composer, "Stop").waitFor();
  await pick.setInputFiles(photo("original"));
  await draft.first().waitFor();
  await action(composer, "Queue").click();
  await row.waitFor();
  await pick.setInputFiles(["a", "b", "c", "d"].map(photo));
  await draft.nth(3).waitFor();
  await action(row, "Withdraw").click();
  await draft.nth(4).waitFor();
  assert.ok(await action(composer, "Queue").isDisabled());
  await composer.getByText(/Remove extra attachments/).waitFor();
  await composer.locator("textarea").press("Enter");
  assert.equal(await draft.count(), 5);
  assert.equal(await row.count(), 0);
  await draft.first().locator(".tl-pending-remove").click();
  assert.ok(await action(composer, "Queue").isEnabled());
  await action(composer, "Queue").click();
  await row.waitFor();
  assert.equal(await draft.count(), 0);
});

test("Traditional Chinese reply controls and sent labels distinguish steer from redirect", async t => {
  const calls = [];
  const { page } = await openSite(t, {
    lastChat: true, locale: "zh-TW",
    rpc(method, params) {
      if (method === "session.resume") return { result: { session_id: "runtime", stored_session_id: "example", running: true } };
      if (method === "session.steer" || method === "session.redirect") {
        calls.push([method, params.text]);
        return { result: { status: method === "session.steer" ? "queued" : "redirected" } };
      }
    },
  });
  const composer = page.locator(".tl-composer");
  await action(composer, "停止").waitFor();
  for (const [label, text] of [["補充", "Add details"], ["改做", "Change tasks"]]) {
    await composer.locator("textarea").fill(text);
    await action(composer, "排隊").waitFor();
    await action(composer, label).click();
    await page.getByText("已" + label, { exact: true }).waitFor();
  }
  assert.deepEqual(calls, [["session.steer", "Add details"], ["session.redirect", "Change tasks"]]);
});

test("steering targets one supported admission without cancel or submit", async t => {
  const { page, rows, calls, publish } = await openQueue(t);
  const draft = page.locator(".tl-composer textarea");
  await draft.fill("Draft");
  assert.equal(await action(rows.nth(1), "Steer now").count(), 0);
  assert.ok(await action(rows.nth(1), "Withdraw").isEnabled());
  await action(rows.first(), "Steer now").click();
  await page.locator(".tl-user").filter({ hasText: "same" }).waitFor();
  assert.deepEqual(calls, [["prompt.steer_queued", { session_id: "runtime", admission_id: "first", profile: "writer" }]]);
  publish([other]);
  await rows.nth(1).waitFor({ state: "detached" });
  assert.equal(await draft.inputValue(), "Draft");
});

test("steering a local item preserves the draft and waits for acceptance before removal", async t => {
  const calls = [], ack = deferred();
  const { page } = await openSite(t, { lastChat: true,
    rpc(method, params, respond) {
      if (method === "session.resume") return { result: { session_id: "runtime", stored_session_id: "example", running: true } };
      if (method.startsWith("prompt.") || method === "session.interrupt") calls.push(method);
      if (method === "session.steer") {
        calls.push(params.text);
        if (calls.length === 1) return { result: { status: "rejected" } };
        ack.resolve(respond);
        return null;
      }
    },
  });
  const composer = page.locator(".tl-composer"), draft = composer.locator("textarea");
  await action(composer, "Stop").waitFor();
  await draft.fill("Queued text");
  await action(composer, "Queue").click();
  const row = page.locator(".tl-queue-item");
  await draft.fill("Other draft");
  await action(row, "Steer now").click();
  await page.locator(".tl-toast").waitFor();
  await action(row, "Steer now").click();
  const accept = await ack.promise;
  assert.ok(await action(row, "Withdraw").isDisabled());
  accept({ result: { status: "queued" } });
  await row.waitFor({ state: "detached" });
  assert.equal(await draft.inputValue(), "Other draft");
  assert.deepEqual(calls, ["Queued text", "Queued text"]);
});

test("resuming after a steer and more tools never repeats the first prompt", async t => {
  const messages = [
    { role: "user", content: "Add it" },
    { role: "assistant", content: "Starting", tool_calls: [{ id: "a", type: "function", function: { name: "terminal", arguments: "{}" } }] },
    { role: "tool", content: "First result", tool_call_id: "a" },
    { role: "user", content: "Use the test workflow", display_kind: "steer" },
    { role: "assistant", content: "Testing", tool_calls: [{ id: "b", type: "function", function: { name: "terminal", arguments: "{}" } }] },
    { role: "tool", content: "Next result", tool_call_id: "b" },
  ].map((row, i) => ({ ...row, id: i + 1, timestamp: 1_700_000_000 + i }));
  const { page } = await openSite(t, { lastChat: true, messages,
    rpc(method) {
      if (method === "session.resume") return { result: {
        session_id: "runtime", stored_session_id: "example", running: true, execution_generation: 3,
        pending: [{ admission_id: "original", status: "started", text: "Add it", execution_generation: 3 }],
      } };
    },
  });
  await action(page.locator(".tl-composer"), "Stop").waitFor();
  const prompts = page.locator(".tl-user");
  await prompts.filter({ hasText: "Use the test workflow" }).waitFor();
  assert.equal(await prompts.filter({ hasText: "Add it" }).count(), 1);
  assert.equal(await prompts.count(), 2);
});

test("changing the default agent holds the old chat's local queue and restores its draft on return", async t => {
  const submits = [];
  const { page } = await openSite(t, { profile: "default", lastChat: true,
    rpc(method, params) {
      if (method === "profiles.list") return { result: { profiles: [{ name: "default", is_default: true }, { name: "writer" }] } };
      if (method === "session.resume") return { result: { session_id: "runtime", stored_session_id: "example", running: true } };
      if (method === "prompt.submit") submits.push(params.profile);
    },
  });
  const composer = page.locator(".tl-composer"), draft = composer.locator("textarea");
  await action(composer, "Stop").waitFor();
  await draft.fill("Pending");
  await action(composer, "Queue").click();
  await draft.fill("Later");
  await page.locator('.tl-mode button[title="Settings"]').click();
  const agent = page.getByRole("combobox", { name: "Default agent" });
  await agent.selectOption("writer");
  assert.equal(await page.locator(".tl-queue").count(), 0);
  assert.equal(await draft.inputValue(), "");
  await agent.selectOption("default");
  await page.locator(".tl-mgmt-close").click();
  await page.locator(".tl-queue-head").getByText("Waiting — not sent automatically").waitFor();
  await page.locator(".tl-queue-item").getByText("Pending", { exact: true }).waitFor();
  assert.equal(await draft.inputValue(), "Later");
  assert.deepEqual(submits, []);
});

for (const server of [true, false]) test((server ? "server" : "local") + " queue previews match the exact submission and leave the draft alone", async t => {
  const submissions = [], ready = [deferred(), deferred()];
  const { page, state } = await openSite(t, { lastChat: true, rpc(method, params) {
    if (method === "session.resume") return { result: { session_id: "runtime", stored_session_id: "example",
      running: true, ...(server && { queue_held: false, pending: [] }) } };
    if (method === "prompt.receipt") return { result: { status: "queued" } };
    if (method === "prompt.cancel") return { result: { status: "cancelled" } };
    if (method === "image.attach_bytes") return { result: { path: "/pictures/" + params.filename } };
    if (method === "prompt.submit") {
      submissions.push({ ...other, admission_id: params.submission_id, input_id: params.submission_id });
      ready[submissions.length - 1].resolve();
      return { result: { status: "queued", admission_id: params.submission_id } };
    }
  } });
  const composer = page.locator(".tl-composer"), draft = composer.locator("textarea");
  await action(composer, "Stop").waitFor();
  const rows = page.locator(".tl-queue-item");
  for (const [index, name] of ["first", "second"].entries()) {
    await composer.locator("input[type=file]").setInputFiles({ name: name + ".png", mimeType: "image/png",
      buffer: Buffer.from(png.split(",")[1], "base64") });
    await composer.locator(".tl-pending-item img").waitFor();
    await draft.fill("same");
    await action(composer, "Queue").click();
    if (server) {
      await ready[index].promise;
      state.socket.send(JSON.stringify({ jsonrpc: "2.0", method: "event", params: {
        type: "session.info", session_id: "runtime", payload: { running: true, queue_held: false, pending: [...submissions].reverse() },
      } }));
    }
    await rows.nth(index).waitFor();
  }
  await draft.fill("other draft");
  const target = rows.nth(server ? 0 : 1);
  await target.locator("img").click();
  const gallery = page.locator(".tl-draft-gallery");
  await gallery.waitFor();
  assert.equal(await gallery.locator("img").getAttribute("alt"), "second.jpg");
  await page.mouse.click(30, 150);
  await gallery.waitFor({ state: "hidden" });
  assert.equal(await draft.inputValue(), "other draft");
  assert.equal(await rows.count(), 2);
  assert.equal(submissions.length, server ? 2 : 0);
  await action(target, "Withdraw").click();
  await composer.locator('.tl-pending-item img[alt="second.jpg"]').waitFor();
  assert.equal(await draft.inputValue(), "other draft\nsame");
});

for (const mode of ["allowed", "unavailable", "started"]) test("recheck steering for queued text with missing controls: " + mode, async t => {
  let resumes = 0;
  const check = deferred(), calls = [];
  const row = { admission_id: "target", status: "queued", text: "還有其他類似可以提交的搜尋引擎嗎" };
  const session = { session_id: "runtime", stored_session_id: "example", running: true, queue_held: false, execution_generation: 3 };
  const { page, state } = await openSite(t, { lastChat: true, locale: "zh-TW",
    rpc(method, params, respond) {
      if (method === "session.resume") {
        if (++resumes === 1) return { result: { ...session, pending: [row] } };
        check.resolve({ respond, params });
        return null;
      }
      if (method.startsWith("prompt.") || method === "session.steer") calls.push([method, params.admission_id]);
      if (method === "prompt.steer_queued") return { result: { status: "started", admission_id: params.admission_id } };
    },
  });
  const item = page.locator(".tl-queue-item");
  const draft = page.locator(".tl-composer textarea");
  await action(item, "插隊").waitFor();
  await draft.fill("保留草稿");
  await action(item, "插隊").click();
  const { respond, params } = await check.promise;
  assert.equal(params.session_id, "example");
  assert.equal(params.omit_messages, true);
  assert.ok(await action(item, "撤銷").isDisabled());
  if (mode === "started") {
    state.socket.send(JSON.stringify({ jsonrpc: "2.0", method: "event", params: { type: "session.info",
      session_id: "runtime", payload: { running: true, pending: [{ ...row, status: "started" }] } } }));
    await item.waitFor({ state: "detached" });
  }
  respond({ result: { ...session, pending: [{ ...row, controls: mode === "unavailable" ? [] : ["steer"] }] } });
  if (mode === "allowed") {
    await page.getByText("已補充", { exact: true }).waitFor();
    assert.deepEqual(calls, [["prompt.steer_queued", "target"]]);
  } else {
    await page.getByText(mode === "unavailable" ? /仍在排隊/ : /對話在這期間有了變化/).waitFor();
    if (mode === "unavailable") {
      assert.ok(await action(item, "撤銷").isEnabled());
      assert.equal(await action(item, "插隊").count(), 0);
    }
    assert.deepEqual(calls, []);
  }
  assert.equal(await draft.inputValue(), "保留草稿");
});

test("a running resume shows an accepted steer before it reaches history without sending it again", async t => {
  const calls = [];
  const { page } = await openSite(t, {
    lastChat: true, messages: [{ role: "user", content: "Start the job" }],
    rpc(method) {
      if (method === "session.resume") return { result: {
        session_id: "runtime", stored_session_id: "example", running: true, execution_generation: 1,
        pending: [{ status: "started", steering: true, text: "Check the result", admission_id: "s", execution_generation: 1 }],
      } };
      if (method.startsWith("prompt.") || method === "session.steer") calls.push(method);
    },
  });
  const extra = page.locator(".tl-user").filter({ hasText: "Check the result" });
  await extra.waitFor();
  assert.equal(await extra.count(), 1);
  assert.deepEqual(calls, []);
});

test("a late history read cannot erase a completed queued turn", { timeout: 15000 }, async t => {
  const pending = { admission_id: "next", status: "queued", text: "Queued question" };
  const first = [{ id: 1, role: "user", content: "First question" },
    { id: 2, role: "assistant", content: "First answer" }];
  const complete = [...first, { id: 3, role: "user", content: pending.text },
    { id: 4, role: "assistant", content: "Stored second answer" }];
  const delayed = deferred(), release = deferred();
  let phase = "initial";
  const { page, state } = await openSite(t, {
    lastChat: true,
    rpc(method) {
      if (method === "session.resume") return { result: {
        session_id: "runtime", stored_session_id: "example", running: true, pending: [pending], queue_held: false,
      } };
    },
    async intercept(method, path) {
      if (path !== "/api/sessions/example/messages") return;
      if (phase === "initial") return { json: { messages: first.slice(0, 1) } };
      if (phase === "first") {
        delayed.resolve();
        await release.promise;
        return { json: { messages: first } };
      }
      return { json: { messages: complete } };
    },
  });
  await page.locator(".tl-queue-item").waitFor();
  await page.waitForLoadState("networkidle");
  const emit = (type, payload) => state.socket.send(JSON.stringify({
    jsonrpc: "2.0", method: "event", params: { type, session_id: "runtime", payload },
  }));
  phase = "first";
  emit("message.complete", { status: "complete", text: "First answer" });
  await delayed.promise;
  phase = "second";
  emit("message.start", {});
  emit("session.info", { running: true, pending: [{ ...pending, status: "started" }] });
  emit("message.complete", { status: "complete", text: "Second answer" });
  emit("session.info", { running: false, pending: [] });
  await page.getByText("Stored second answer", { exact: true }).waitFor();
  const late = page.waitForResponse(r => new URL(r.url()).pathname === "/api/sessions/example/messages");
  release.resolve();
  await (await late).finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.deepEqual(await page.locator(".tl-user").allTextContents(), ["First question", pending.text]);
  assert.equal(await page.getByText("Stored second answer", { exact: true }).count(), 1);
  assert.equal(await page.locator(".tl-queue-item").count(), 0);
});

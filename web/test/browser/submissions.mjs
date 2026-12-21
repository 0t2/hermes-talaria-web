import { test } from "node:test";
import assert from "node:assert/strict";
import { button, openHistory, deferred, noProxyBody, openSite, png, proxyPage } from "./site.mjs";

// Gate the first matching request so the test can type, change chats or drop the socket
// at a specific point in a submission. Later requests run normally, including any retry.
async function openComposer(t, { hold, messages = [] } = {}) {
  const paused = deferred();
  const submitted = deferred();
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
  return { ...site, box, pick, send, history, paused: paused.promise, submitted: submitted.promise, uploads, images, detached, prompts };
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
  await openHistory(page);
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

test("streaming text keeps the reader's place even one line above the bottom", async (t) => {
  const { page, send, submitted, state, history } = await openComposer(t);
  await send("Write a long reply");
  await submitted;
  const box = page.locator(".tl-scroll");
  let received = "";
  const append = async (text, marker) => {
    received += text + marker;
    state.socket.send(JSON.stringify({ jsonrpc: "2.0", method: "event", params: {
      type: "message.delta", session_id: "run-1", payload: { text: text + marker },
    } }));
    await page.locator(".tl-streaming").filter({ hasText: marker }).waitFor();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  await append("第一行\n\n".repeat(40), "part one");
  const atBottom = () => page.waitForFunction(() => {
    const el = document.querySelector(".tl-scroll");
    return el.scrollHeight - el.clientHeight - el.scrollTop < 0.5;
  });
  await atBottom();
  const jump = button(page, "Jump to latest message");
  const reading = await box.evaluate(el => {
    el.scrollTop -= 36;
    return el.scrollTop;
  });
  assert.ok(reading > 0);
  await jump.waitFor();
  await append("\n\nmore text\n\n", "part two");
  assert.ok(Math.abs(await box.evaluate(el => el.scrollTop) - reading) <= 1);

  await jump.click();
  await atBottom();
  await box.evaluate(el => {
    window.positions = [el.scrollTop];
    el.addEventListener("scroll", () => window.positions.push(el.scrollTop));
  });
  await append("\n\nNext paragraph.\n\n".repeat(8), "part three");
  await atBottom();
  const positions = await page.evaluate(() => window.positions);
  assert.ok(new Set(positions).size > 2, "growth should scroll through intermediate positions");
  assert.ok(positions.every((y, i) => !i || y >= positions[i - 1]));

  // Interrupt an in-flight scroll. No queued frame may pull the reader back.
  await append("\n\nMore.\n\n".repeat(30), "part four");
  const stopped = await box.evaluate(el => {
    el.scrollTop -= 24;
    return el.scrollTop;
  });
  await jump.waitFor();
  await append("\n\n", "part five");
  assert.equal(await box.evaluate(el => el.scrollTop), stopped);
  await box.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await jump.waitFor({ state: "hidden" });
  await append("\n\n", "part six");
  await atBottom();

  await page.emulateMedia({ reducedMotion: "reduce" });
  await box.evaluate(el => { window.positions = [el.scrollTop]; });
  await append("\n\nReduced motion.\n\n".repeat(6), "part seven");
  await atBottom();
  const reduced = await page.evaluate(() => window.positions);
  assert.ok(new Set(reduced).size <= 2, JSON.stringify(reduced));

  await box.evaluate(el => { el.scrollTop -= 120; });
  await jump.waitFor();
  const beforeReceipt = await box.evaluate(el => el.scrollTop);
  history.push(
    { id: 1, role: "user", content: "Write a long reply", timestamp: Date.now() / 1000 },
    { id: 2, role: "assistant", content: received + "\n\nDone.", timestamp: Date.now() / 1000 },
  );
  state.socket.send(JSON.stringify({ jsonrpc: "2.0", method: "event", params: {
    type: "message.complete", session_id: "run-1", payload: { text: history[1].content },
  } }));
  await page.locator(".tl-streaming").waitFor({ state: "detached" });
  await page.locator(".tl-assistant").filter({ hasText: "Done." }).waitFor();
  assert.equal(await box.evaluate(el => el.scrollTop), beforeReceipt);
});

test("a failed turn in a hidden tab announces one terminal result, even with a duplicate end", async (t) => {
  const { page, send, submitted, state } = await openComposer(t);
  await send("Check progress");
  await submitted;
  await page.evaluate(() => {
    localStorage.setItem("talaria:notify", "1");
    window.alerts = [];
    window.Notification = class {
      static permission = "granted";
      constructor(title, options) { window.alerts.push([options.tag, options.body]); }
    };
    Object.defineProperty(document, "hidden", { value: true });
    Object.defineProperty(document, "visibilityState", { value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const emit = (type, payload) => state.socket.send(JSON.stringify({ jsonrpc: "2.0", method: "event", params: {
    type, session_id: "run-1", payload,
  } }));
  const approval = { prompt_id: "allow-once", execution_generation: 1, kind: "approval", command: "example" };
  emit("approval.request", approval);
  emit("approval.request", approval);
  emit("approval.settled", { prompt_id: approval.prompt_id });
  emit("tool.start", { name: "terminal", id: "step" });
  emit("tool.complete", { id: "step", is_error: true });
  emit("message.complete", { status: "error", text: "private failure details" });
  emit("message.complete", { status: "error", text: "private failure details" });
  await page.waitForFunction(() => window.alerts.length >= 2);
  await page.waitForLoadState("networkidle");
  const alerts = await page.evaluate(() => window.alerts);
  assert.deepEqual(alerts.map(([tag]) => tag), ["talaria-ask-allow-once", "talaria-chat-run-1"]);
  assert.equal(alerts[1][1], "Failed");
});

test("draft photo gallery browses and zooms without uploading, removing or changing the draft", async (t) => {
  const { page, pick, box, images, uploads, prompts } = await openComposer(t);
  const photo = name => ({ name, mimeType: "image/png", buffer: Buffer.from(png.split(",")[1], "base64") });
  await box.fill("Keep this draft");
  await pick(photo("one.png"), notes, photo("two.png"));
  const thumbs = page.locator(".tl-pending-item img");
  await thumbs.last().click();
  const gallery = page.locator(".tl-draft-gallery");
  const picture = gallery.locator("img");
  await gallery.waitFor();
  assert.equal(await picture.getAttribute("alt"), "two.jpg");
  await page.keyboard.press("ArrowLeft");
  assert.equal(await picture.getAttribute("alt"), "one.jpg");
  await picture.dblclick();
  assert.match(await picture.getAttribute("style"), /scale\(2\)/);
  await page.locator(".tl-draft-next").click();
  assert.match(await picture.getAttribute("style"), /scale\(1\)/);
  await page.keyboard.press("Escape");
  await gallery.waitFor({ state: "hidden" });
  assert.equal(await box.inputValue(), "Keep this draft");
  assert.equal(await thumbs.count(), 2);
  await page.locator(".tl-pending-remove").first().click();
  assert.equal(await thumbs.count(), 1);
  assert.equal(await gallery.count(), 0);
  assert.deepEqual([images, uploads, prompts], [[], [], []]);
});

test("sent photo tiles adapt to the number of images", async t => {
  const messages = [1, 2, 3, 4].map((count, i) => ({
    id: i + 1, timestamp: 1720000000 + i, role: "user", content: Array.from({ length: count }, (_, n) => "@image: /upload-" + i + "-" + n + ".png").join("\n"),
  }));
  const { page } = await openSite(t, { messages, lastChat: true,
    intercept: (_, path) => path === "/api/fs/read-data-url" ? { json: { dataUrl: png } } : undefined });
  const groups = page.locator(".tl-turn-user .tl-attachments");
  await groups.nth(3).waitFor();
  for (let i = 0; i < 4; i++) {
    const tiles = groups.nth(i).locator(".tl-thumb-slot");
    assert.equal(await tiles.count(), i + 1);
    if (i === 0) continue;
    const boxes = await tiles.evaluateAll(elements => elements.map(e => e.getBoundingClientRect().toJSON()));
    assert.ok(boxes[0].right <= boxes[1].left);
    if (i === 2) assert.ok(boxes[0].height > boxes[1].height && boxes[1].bottom <= boxes[2].top);
    if (i === 3) assert.ok(boxes[1].bottom <= boxes[3].top);
  }
});

test("draft and expanded chat images close on the backdrop but stay open on the photo", async t => {
  const { page, pick } = await openComposer(t);
  await pick({ name: "one.png", mimeType: "image/png", buffer: Buffer.from(png.split(",")[1], "base64") });
  await page.locator(".tl-pending-item img").click();
  const gallery = page.locator(".tl-draft-gallery");
  await gallery.locator("img").click();
  assert.ok(await gallery.isVisible());
  await page.mouse.move(20, 155);
  await page.mouse.down();
  await page.mouse.move(20, 235);
  await page.mouse.move(20, 155);
  await page.mouse.up();
  assert.ok(await gallery.isVisible());
  await page.mouse.click(20, 155);
  await gallery.waitFor({ state: "hidden" });
  assert.equal(await page.locator(".tl-pending-item img").count(), 1);

  const { page: chat } = await openSite(t, { lastChat: true,
    messages: [{ role: "user", content: "@image: /sample.png" }],
    intercept: (_, path) => path === "/api/fs/read-data-url" ? { json: { dataUrl: png } } : undefined });
  await chat.setViewportSize({ width: 1200, height: 600 });
  await chat.locator(".tl-thumb-slot img").click();
  const modal = chat.locator(".tl-visual-image");
  await modal.locator("img").click();
  await chat.locator(".tl-visual-expanded").waitFor();
  const box = await modal.locator("img").boundingBox();
  await chat.mouse.click(box.x + 18, box.y + box.height / 2);
  await modal.waitFor({ state: "hidden" });
});

async function interruptSite(t, hasTouch = false) {
  const submitted = deferred(), stopped = deferred(), rewound = deferred(), resent = deferred();
  const prompts = [], interrupts = [], mutations = [], messages = [];
  const session = { session_id: "rt", stored_session_id: "example", execution_generation: 4 };
  const { page, state } = await openSite(t, {
    hasTouch, lastChat: hasTouch, messages,
    rpc(method, params) {
      switch (method) {
        case "session.create": return { result: session };
        case "prompt.submit":
          prompts.push(params);
          (prompts.length === 1 ? submitted : resent).resolve();
          return { result: { status: "queued" } };
        case "file.attach": return { result: { ref_text: "@file:" + params.name } };
        case "image.attach_bytes": return { result: { path: "/staged.jpg" } };
        case "session.interrupt":
          interrupts.push(params);
          stopped.resolve();
          return { result: {} };
        case "session.resume": return { result: { ...session, revision: 12, messages, running: false, pending: [] } };
        case "session.mutate":
          mutations.push(params);
          messages.length = 0;
          rewound.resolve();
          return { result: { rewound_count: 2 } };
      }
    },
  });
  const emit = (type, payload) => state.socket.send(JSON.stringify({ method: "event", params: { ...session, type, payload } }));
  const box = page.locator(".tl-composer textarea");
  const start = async () => {
    await submitted.promise;
    const id = prompts[0].submission_id;
    messages.push({ role: "user", row_id: 10, content: "expanded text", display_metadata: { submission_id: id } });
    emit("message.start", {});
    emit("session.info", { running: true, pending: [{ status: "started", input_id: id, admission_id: "a" }] });
  };
  const complete = async (status = "interrupted") => {
    await stopped.promise;
    emit("message.complete", { status });
    emit("session.info", { running: false, pending: [] });
  };
  return { page, box, prompts, interrupts, mutations, messages, start, complete, rewound: rewound.promise, resent: resent.promise };
}

test("Escape edits the exact sent turn, keeping quotes, line breaks, images, files and a new draft", { timeout: 15_000 }, async t => {
  const { page, box, prompts, interrupts, mutations, start, complete, rewound, resent } = await interruptSite(t);
  const composer = page.locator(".tl-composer");
  await box.fill("> first\n\n> second\n\n  first line\nsecond line ");
  await composer.locator("input[type=file]").setInputFiles([notes, {
    name: "photo.png", mimeType: "image/png", buffer: Buffer.from(png.split(",")[1], "base64"),
  }]);
  await composer.locator(".tl-pending-item").nth(1).waitFor();
  await box.press("Enter");
  await start();
  await box.fill("> new\n\nkeep me");
  await box.dispatchEvent("keydown", { key: "Escape", isComposing: true });
  await box.dispatchEvent("keydown", { key: "Escape", keyCode: 229 });
  await box.dispatchEvent("keydown", { key: "Escape", repeat: true });
  await box.press("Shift+Escape");
  await page.waitForLoadState("networkidle");
  assert.deepEqual(interrupts, []);
  await box.press("Escape");
  await box.press("Escape");
  await complete();
  await rewound;
  await button(page, "Send").waitFor();
  assert.deepEqual(interrupts, [{ session_id: "rt", execution_generation: 4 }]);
  assert.equal(mutations.length, 1);
  assert.equal(mutations[0].operation, "rewind");
  assert.equal(mutations[0].payload.target_message_id, 10);
  assert.equal(mutations[0].expected_revision, 12);
  assert.equal(await box.inputValue(), "  first line\nsecond line \n\nkeep me");
  assert.equal(await composer.locator(".tl-quote").count(), 3);
  assert.equal(await composer.locator(".tl-pending-item").count(), 2);
  assert.ok(await box.evaluate(el => document.activeElement === el && el.selectionEnd === el.value.length));
  assert.equal(prompts.length, 1);
  await box.fill("updated");
  await button(page, "Send").click();
  await button(page, "Stop").waitFor();
  await resent;
  assert.equal(prompts[1].text, "> first\n\n> second\n\n> new\n\nupdated\n@file:notes.txt");
  assert.equal(prompts[1].attachments.length, 1);
});

test("the phone menu edits without a keyboard and never rewinds across a newer row", { timeout: 15_000 }, async t => {
  const { page, box, start, complete, messages, mutations, interrupts } = await interruptSite(t, true);
  await page.setViewportSize({ width: 375, height: 740 });
  await box.fill("original");
  await box.press("Enter");
  await start();
  const add = page.locator(".tl-chat-tools > button");
  await add.tap();
  await button(page, "Stop and edit").waitFor();
  await page.keyboard.press("Escape");
  await button(page, "Stop and edit").waitFor({ state: "hidden" });
  assert.deepEqual(interrupts, []);
  await add.tap();
  await button(page, "Stop and edit").tap();
  messages.push({ role: "user", row_id: 12, content: "original" });
  await complete();
  await page.locator(".tl-note.tl-error").first().waitFor();
  assert.equal(await box.inputValue(), "original");
  assert.deepEqual(mutations, []);
});

test("Stop keeps history and a late Escape cannot take back a completed reply", { timeout: 15_000 }, async t => {
  for (const plain of [true, false]) {
    const { page, box, start, complete, mutations } = await interruptSite(t);
    await box.fill("leave in history");
    await box.press("Enter");
    if (plain) {
      await start();
      await button(page, "Stop").click();
    } else {
      await box.press("Escape");
      await start();
    }
    await complete(plain ? "interrupted" : "complete");
    await button(page, "Send").waitFor();
    assert.equal(await box.inputValue(), "");
    assert.deepEqual(mutations, []);
  }
});

test("an image-only turn comes back without server-generated text and Escape first dismisses slash suggestions", { timeout: 15_000 }, async t => {
  const { page, box, interrupts, start, complete, rewound } = await interruptSite(t);
  const composer = page.locator(".tl-composer");
  await composer.locator("input[type=file]").setInputFiles({
    name: "photo.png", mimeType: "image/png", buffer: Buffer.from(png.split(",")[1], "base64"),
  });
  await composer.locator(".tl-pending-item").waitFor();
  await button(page, "Send").click();
  await start();
  await box.fill("/re");
  await composer.locator(".tl-slash").waitFor();
  await box.press("Escape");
  await composer.locator(".tl-slash").waitFor({ state: "hidden" });
  await box.fill("");
  await page.waitForLoadState("networkidle");
  assert.deepEqual(interrupts, []);
  await box.press("Escape");
  await complete();
  await rewound;
  await composer.locator(".tl-pending-item img").waitFor();
  assert.equal(await box.inputValue(), "");
  await page.locator(".tl-turn-user").waitFor({ state: "detached" });
});

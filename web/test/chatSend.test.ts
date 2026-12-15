import { test } from "node:test";
import assert from "node:assert/strict";
import { submitPrompt } from "../src/chatSend";
import { ConnectionLost } from "../src/gateway";
import type { Pending } from "../src/attachments";

const image: Pending = { id: "p", name: "photo.jpg", size: 1, kind: "image", dataUrl: "data:image/jpeg;base64,YQ==" };
const prompt = () => ({
  session: "run", current: () => true, progress: { id: "unique", submitted: false },
  text: "See photo", attachments: [image], queued: true,
});

test("queued attachments name their own submission and the returned server paths", async () => {
  const input = prompt();
  const calls: string[] = [];
  const result = await submitPrompt(async (method, params) => {
    calls.push(method);
    if (method === "image.attach_bytes") {
      assert.equal(input.progress.submitted, false);
      assert.deepEqual(params, { session_id: "run", content_base64: "YQ==", filename: "photo.jpg" });
      return { path: "/staged.jpg" };
    }
    assert.equal(input.progress.submitted, true);
    assert.deepEqual(params, {
      session_id: "run", submission_id: "unique", text: "See photo", queued: true,
      attachments: [{ path: "/staged.jpg", mime: "image/jpeg" }],
    });
    return { execution_generation: 6 };
  }, input);
  assert.deepEqual(calls, ["image.attach_bytes", "prompt.submit"]);
  assert.equal(result.execution_generation, 6);
});

test("switching chats mid-upload detaches from the original session without sending or staging more", async () => {
  const input = prompt();
  const calls: string[] = [];
  let current = true;
  input.current = () => current;
  input.attachments.push(image);
  await assert.rejects(submitPrompt(async (method, params) => {
    calls.push(method);
    current = false;
    if (method === "image.detach") assert.deepEqual(params, { session_id: "run", path: "/old.jpg" });
    return { path: "/old.jpg" };
  }, input), ConnectionLost);
  assert.deepEqual(calls, ["image.attach_bytes", "image.detach"]);
  assert.equal(input.progress.submitted, false);
});

test("a failed restaging after a forgotten session is distinguishable from a lost submit reply", async () => {
  const input = prompt();
  await assert.rejects(submitPrompt(async (method) => {
    if (method === "image.attach_bytes") return { path: "/photo.jpg" };
    throw new ConnectionLost("lost reply");
  }, input), ConnectionLost);
  assert.equal(input.progress.submitted, true);
  input.session = "resumed";
  await assert.rejects(submitPrompt(async () => { throw new ConnectionLost("upload failed"); }, input), ConnectionLost);
  assert.equal(input.progress.submitted, false);
  assert.equal(input.progress.id, "unique");
});

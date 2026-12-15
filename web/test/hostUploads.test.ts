import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_FILE_BYTES, MAX_HOST_BYTES, prepare } from "../src/attachments";
import { dockerMount, uploadForChat, uploadName } from "../src/hostUploads";

test("large videos stay as handles and share the four file limit", async () => {
  const video = (size: number) => ({ name: "sample.mp4", type: "video/mp4", size } as File);
  const first = video(MAX_FILE_BYTES + 1);
  const result = await prepare([first, video(MAX_HOST_BYTES), video(MAX_HOST_BYTES + 1)], []);
  assert.deepEqual(result.tooLarge, ["sample.mp4"]);
  assert.deepEqual(result.added.map((a) => a.kind), ["host", "host"]);
  assert.ok(result.added[0].kind === "host" && result.added[0].source === first);
  assert.deepEqual((await prepare([first], [...result.added, ...result.added])).refused, ["sample.mp4"]);
});

test("only writable bind mounts reach the agent, preferring its workspace", () => {
  assert.equal(dockerMount(["named:/workspace", "/bad:/workspace:ro", "/bad:/foo:ro,z"]), undefined);
  assert.equal(dockerMount("bad"), undefined);
  assert.deepEqual(dockerMount(JSON.stringify(["/x:/x", "/home/test:/workspace:rw"])), { host: "/home/test", agent: "/workspace" });
  assert.equal(uploadName("../test.mov", 0), ".._test.mov");
  assert.equal(uploadName("video.mp4", 2), "video (2).mp4");
});

test("host uploads use the chat profile, never overwrite, and retries reuse the mapped path", async () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalFetch = globalThis.fetch;
  const paths: string[] = [];
  Object.defineProperty(globalThis, "window", { configurable: true, value: {} });
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (url === "/api/config?profile=writer") {
      return Response.json({ terminal: { backend: "docker", docker_volumes: ["/home/test:/workspace"] } });
    }
    if (url === "/api/config?profile=other") return Response.json({ terminal: { backend: "ssh" } });
    if (url === "/api/files/mkdir") {
      assert.equal(JSON.parse(String(init.body)).path, "/home/test/talaria-uploads");
      return Response.json({ ok: true });
    }
    assert.equal(url, "/api/files/upload-stream");
    const body = init.body as FormData;
    assert.equal(body.get("overwrite"), "false");
    paths.push(String(body.get("path")));
    return Response.json({}, { status: paths.length === 1 ? 409 : 200 });
  }) as typeof fetch;
  try {
    const file = new File(["video"], "clip.mp4", { type: "video/mp4" });
    const path = await uploadForChat(file, "writer");
    assert.equal(path, "/workspace/talaria-uploads/clip (1).mp4");
    assert.equal(await uploadForChat(file, "writer"), path);
    await assert.rejects(uploadForChat(file, "other"));
    assert.deepEqual(paths, ["/home/test/talaria-uploads/clip.mp4", "/home/test/talaria-uploads/clip (1).mp4"]);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

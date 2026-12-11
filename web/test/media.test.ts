import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { looksLikePdf, mediaFailure, mediaKind, streamQuery, streamsFromSsh } from "../src/media";
import { readFileBytes, streamAddress, streamStatus, TooLargeError } from "../src/ops";

const realFetch = globalThis.fetch;
afterEach(() => void (globalThis.fetch = realFetch));

test("audio, video and PDFs are told by the file type, as /api/files/stream serves them", () => {
  for (const path of ["/w/clip.mp4", "out/a.MOV", "x.webm", "/w/b.mkv", "c.avi"]) assert.equal(mediaKind(path), "video", path);
  for (const path of ["/w/voice.ogg", "a.opus", "b.MP3", "c.m4a", "d.wav", "e.flac"]) assert.equal(mediaKind(path), "audio", path);
  assert.equal(mediaKind("/w/report.PDF"), "pdf");
  assert.equal(mediaKind("file:///tmp/report.pdf"), "pdf");
  for (const path of ["/w/a.png", "/w/notes.md", "/w/.mp4", "/w/mp4", "/w.mp4/readme", "/w/a.mp4.txt"]) {
    assert.equal(mediaKind(path), null, path);
  }
});

test("a stream address names the file, the bot and the chat, and leaves out what is not given", () => {
  assert.equal(streamQuery("/w/a b.mp4").toString(), "path=%2Fw%2Fa+b.mp4");
  assert.equal(streamQuery("a.mp3", { profile: "coder", sessionId: "s1" }).toString(), "path=a.mp3&profile=coder&session_id=s1");
  assert.equal(streamQuery("a.mp3", { profile: "", sessionId: null }).toString(), "path=a.mp3");
});

test("a player's address carries the cookie alone, and changes with the file", () => {
  assert.equal(streamAddress("/w/a.mp4", { profile: "coder" }), "/api/files/stream?path=%2Fw%2Fa.mp4&profile=coder");
  assert.equal(streamAddress("/w/a.mp4", { version: "1700000000-42" }), "/api/files/stream?path=%2Fw%2Fa.mp4&v=1700000000-42");
  assert.equal(streamQuery("a.ogg", { sessionId: "s1", version: "" }).toString(), "path=a.ogg&session_id=s1");
});

test("only an SSH terminal makes the stream read another machine than the host's disk", () => {
  for (const backend of ["ssh", " SSH ", "Ssh"]) assert.equal(streamsFromSsh(backend), true, backend);
  for (const backend of [undefined, null, "", "local", "docker", "modal", "daytona", "singularity", 1]) {
    assert.equal(streamsFromSsh(backend), false, String(backend));
  }
});

test("why a player stopped follows Hermes's answer to the same address", async () => {
  assert.equal(mediaFailure(200), "unplayable");
  assert.equal(mediaFailure(206), "unplayable");
  assert.equal(mediaFailure(404), "gone");
  assert.equal(mediaFailure(415), "type");
  assert.equal(mediaFailure(403), "refused");
  assert.equal(mediaFailure(null), "unreachable");
  // A connection that broke while Hermes still serves the file is not the browser's to play.
  assert.equal(mediaFailure(200, true), "unreachable");
  assert.equal(mediaFailure(404, true), "gone");

  const asked: string[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    asked.push(`${init?.method} ${url} ${init?.cache}`);
    return new Response(null, { status: 415 });
  }) as typeof fetch;
  assert.equal(await streamStatus("/api/files/stream?path=a.txt"), 415);
  assert.deepEqual(asked, ["HEAD /api/files/stream?path=a.txt no-store"]);
  globalThis.fetch = (async () => {
    throw new TypeError("offline");
  }) as typeof fetch;
  assert.equal(await streamStatus("/api/files/stream?path=a.mp4"), null);
});

test("only a PDF is shown from a blob: address", () => {
  const bytes = (text: string) => new TextEncoder().encode(text);
  assert.equal(looksLikePdf(bytes("%PDF-1.7\n...")), true);
  assert.equal(looksLikePdf(bytes(`${" ".repeat(500)}%PDF-1.4`)), true);
  assert.equal(looksLikePdf(bytes(`${" ".repeat(1100)}%PDF-1.4`)), false);
  assert.equal(looksLikePdf(bytes("<html><script>alert(1)</script>")), false);
  assert.equal(looksLikePdf(new Uint8Array()), false);
});

test("a PDF is read from the host's disk in the Files tab, and as the chat names it elsewhere", async () => {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    asked.push(`${url} ${init?.cache}`);
    return url.includes("missing") ? new Response(JSON.stringify({ detail: "File not found" }), { status: 404 }) : new Response("%PDF-1.7");
  }) as typeof fetch;
  assert.equal(new TextDecoder().decode(await readFileBytes("/w/a.pdf", { host: true })), "%PDF-1.7");
  await readFileBytes("out/a.pdf", { profile: "coder", sessionId: "s1" });
  await assert.rejects(readFileBytes("/w/missing.pdf", { host: true }), (e: { status?: number }) => e.status === 404);
  assert.deepEqual(asked, [
    "/api/files/download?path=%2Fw%2Fa.pdf no-store",
    "/api/fs/download?path=out%2Fa.pdf&profile=coder&session_id=s1 no-store",
    "/api/files/download?path=%2Fw%2Fmissing.pdf no-store",
  ]);
});

test("a PDF past the limit is not read into the page, whether Hermes says its length or not", async () => {
  globalThis.fetch = (async () => new Response("%PDF-1.7 0123456789", { headers: { "Content-Length": "19" } })) as typeof fetch;
  await assert.rejects(readFileBytes("/w/a.pdf", { host: true }, 10), TooLargeError);
  assert.equal((await readFileBytes("/w/a.pdf", { host: true }, 19)).length, 19);
  // A file on an SSH machine comes without a length: the read stops once it has too much.
  globalThis.fetch = (async () => {
    const chunks = ["%PDF-1.7 ", "0123456789", "0123456789"].map((text) => new TextEncoder().encode(text));
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        const next = chunks.shift();
        if (next) controller.enqueue(next);
        else controller.close();
      },
    });
    return new Response(body);
  }) as typeof fetch;
  await assert.rejects(readFileBytes("x.pdf", { sessionId: "s1" }, 20), TooLargeError);
});

test("closing a PDF stops its read", async () => {
  let seen: AbortSignal | undefined;
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    seen = init?.signal ?? undefined;
    if (seen?.aborted) throw new DOMException("aborted", "AbortError");
    return new Response("%PDF-1.7");
  }) as typeof fetch;
  const reading = new AbortController();
  await readFileBytes("/w/a.pdf", { host: true }, 100, reading.signal);
  assert.equal(seen, reading.signal);
  reading.abort();
  await assert.rejects(readFileBytes("/w/a.pdf", { host: true }, 100, reading.signal), { name: "AbortError" });
});

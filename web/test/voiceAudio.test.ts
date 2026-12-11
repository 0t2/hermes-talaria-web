// The sockets and the audio of voiceAudio.ts, against stand-ins for WebSocket, the Web Audio API and
// the microphone: what Hermes's speak-stream and transcribe-stream send, in the order it sends it.
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { t } from "../src/strings";
import { readAloud, readingKey, startDictation, stopReading } from "../src/voiceAudio";

class FakeSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static all: FakeSocket[] = [];
  readyState = FakeSocket.CONNECTING;
  binaryType = "";
  sent: unknown[] = [];
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: unknown) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  send(data: unknown) {
    this.sent.push(data);
  }
  close() {
    if (this.readyState === FakeSocket.CLOSED) return;
    this.readyState = FakeSocket.CLOSED;
    queueMicrotask(() => this.onclose?.({}));
  }
  open() {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.({});
  }
  message(data: unknown) {
    this.onmessage?.({ data });
  }
  /** Hermes closes its side. */
  hangUp() {
    this.readyState = FakeSocket.CLOSED;
    this.onclose?.({});
  }
  texts() {
    return this.sent.filter((frame): frame is string => typeof frame === "string").map((frame) => JSON.parse(frame));
  }
}

interface FakeSource {
  buffer: { length: number } | null;
  onended: (() => void) | null;
  at: number;
  stopped: boolean;
}

class FakeContext {
  static all: FakeContext[] = [];
  currentTime = 0;
  sampleRate = 48000;
  destination = {};
  closed = false;
  sources: FakeSource[] = [];
  tap: { onaudioprocess: ((event: unknown) => void) | null } | null = null;
  constructor() {
    FakeContext.all.push(this);
  }
  resume() {
    return Promise.resolve();
  }
  close() {
    this.closed = true;
    return Promise.resolve();
  }
  createBuffer(_channels: number, length: number, rate: number) {
    const data = new Float32Array(length);
    return { length, duration: length / rate, getChannelData: () => data };
  }
  createBufferSource() {
    const source = {
      buffer: null,
      onended: null,
      at: -1,
      stopped: false,
      connect() {},
      start(at = 0) {
        this.at = at;
      },
      stop() {
        this.stopped = true;
      },
    };
    this.sources.push(source);
    return source;
  }
  decodeAudioData() {
    return Promise.resolve(this.createBuffer(1, 8, 8000));
  }
  createMediaStreamSource() {
    return { connect() {}, disconnect() {} };
  }
  createScriptProcessor() {
    this.tap = { onaudioprocess: null, connect() {}, disconnect() {} } as never;
    return this.tap;
  }
  createGain() {
    return { gain: { value: 1 }, connect() {}, disconnect() {} };
  }
}

const realFetch = globalThis.fetch;
const calls: { url: string; body: Record<string, unknown> }[] = [];
let answers: Record<string, unknown> = {};
let tracksStopped = 0;

Object.assign(globalThis, { WebSocket: FakeSocket, AudioContext: FakeContext, isSecureContext: true });
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: {
    mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => void tracksStopped++ }] }) },
  },
});
// A session token signs the sockets in without asking Hermes for a ticket.
(globalThis as { __HERMES_SESSION_TOKEN__?: string }).__HERMES_SESSION_TOKEN__ = "test";

beforeEach(() => {
  FakeSocket.all = [];
  FakeContext.all = [];
  calls.length = 0;
  tracksStopped = 0;
  answers = { "/api/audio/stt-lease": { ok: true } };
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const path = url.split("?")[0];
    calls.push({ url, body: JSON.parse(String(init?.body ?? "{}")) });
    return path in answers ? Response.json(answers[path]) : new Response("Not Found", { status: 404 });
  }) as typeof fetch;
});
afterEach(() => {
  stopReading();
  globalThis.fetch = realFetch;
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const lastSocket = () => FakeSocket.all[FakeSocket.all.length - 1];
const lastContext = () => FakeContext.all[FakeContext.all.length - 1];
const START = JSON.stringify({ type: "start", sample_rate: 24000, channels: 1 });
const END = JSON.stringify({ type: "end" });
const pcm = (bytes: number) => new Uint8Array(bytes).buffer;

test("a reading that ends and is closed plays to the end", async () => {
  const done = readAloud("r1", "Hello there. How are you today?", "kai");
  await settle();
  const ws = lastSocket();
  assert.match(ws.url, /\/api\/audio\/speak-stream\?profile=kai&token=test$/);
  ws.open();
  assert.deepEqual(ws.texts(), [{ text: "Hello there. How are you today?", done: true }]);
  ws.message(START);
  ws.message(pcm(4800));
  ws.message(pcm(4800));
  ws.message(END);
  // Hermes closes right after `end`, while the audio still plays.
  ws.hangUp();
  await settle();
  const context = lastContext();
  assert.equal(context.sources.length, 2);
  assert.ok(context.sources.every((source) => !source.stopped));
  assert.ok(context.sources[1].at > context.sources[0].at, "the second piece follows the first");
  assert.equal(readingKey(), "r1");
  context.sources.forEach((source) => source.onended?.());
  await done;
  assert.equal(readingKey(), null);
  assert.ok(context.closed);
  assert.equal(calls.filter((call) => call.url.startsWith("/api/audio/speak")).length, 0, "no second synthesis");
});

test("PCM frames that split a sample are joined, not given up", async () => {
  const done = readAloud("r2", "Hi.", undefined);
  await settle();
  const ws = lastSocket();
  ws.open();
  ws.message(START);
  ws.message(pcm(3));
  ws.message(pcm(3));
  ws.message(pcm(1));
  ws.message(END);
  ws.hangUp();
  const context = lastContext();
  assert.deepEqual(context.sources.map((source) => source.buffer?.length), [1, 2]);
  context.sources.forEach((source) => source.onended?.());
  await done;
  assert.equal(calls.length, 0);
});

test("a stream that closes before any sound falls back to the whole file", async () => {
  answers["/api/audio/speak"] = { ok: true, data_url: "data:audio/mpeg;base64,SUQz" };
  const done = readAloud("r3", "Hi.", "kai");
  await settle();
  const ws = lastSocket();
  ws.open();
  ws.message(JSON.stringify({ type: "fallback" }));
  await settle();
  await settle();
  assert.deepEqual(calls.map((call) => [call.url, call.body]), [["/api/audio/speak?profile=kai", { text: "Hi." }]]);
  const context = lastContext();
  assert.equal(context.sources.length, 1);
  context.sources[0].onended?.();
  await done;
});

test("a stream that breaks after sound lets what came play, then says it was cut", async () => {
  const done = readAloud("r4", "Hi.", undefined);
  const failed = done.then(
    () => null,
    (e: Error) => e.message,
  );
  await settle();
  const ws = lastSocket();
  ws.open();
  ws.message(START);
  ws.message(pcm(4800));
  ws.hangUp();
  await settle();
  const context = lastContext();
  assert.equal(context.sources[0].stopped, false);
  assert.equal(readingKey(), "r4");
  context.sources[0].onended?.();
  assert.equal(await failed, t.readCut);
  assert.equal(calls.length, 0, "the same words are not started again");
});

test("Stop tells Hermes and silences what is queued", async () => {
  const done = readAloud("r5", "Hi.", undefined);
  await settle();
  const ws = lastSocket();
  ws.open();
  ws.message(START);
  ws.message(pcm(4800));
  stopReading();
  await done;
  assert.deepEqual(ws.texts().at(-1), { stop: true });
  assert.equal(lastContext().sources[0].stopped, true);
  assert.equal(readingKey(), null);
});

test("a reply that is only code is not sent to be read", async () => {
  await readAloud("r6", "```sh\nls -la\n```", undefined);
  assert.equal(FakeSocket.all.length, 0);
  assert.equal(calls.length, 0);
});

const speech = (context: FakeContext) =>
  context.tap?.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(4800).fill(0.25) } });

test("an empty live transcript sends the recording instead", async () => {
  answers["/api/audio/transcribe"] = { ok: true, transcript: " buy milk " };
  const heard: string[] = [];
  const dictation = await startDictation({ profile: "kai", live: true, onPartial: (text) => heard.push(text) });
  await settle();
  const ws = lastSocket();
  assert.match(ws.url, /\/api\/audio\/transcribe-stream\?profile=kai/);
  ws.open();
  assert.deepEqual(ws.texts(), [{ sample_rate: 48000 }]);
  const context = lastContext();
  speech(context);
  assert.ok(ws.sent[1] instanceof Int16Array, "PCM goes to the stream as it is recorded");
  ws.message(JSON.stringify({ type: "partial", text: "buy" }));
  const words = dictation.finish();
  await settle();
  assert.deepEqual(ws.texts().at(-1), { eos: true });
  ws.message(JSON.stringify({ type: "final", transcript: "" }));
  assert.equal(await words, "buy milk");
  assert.deepEqual(heard, ["buy"]);
  const upload = calls.find((call) => call.url.startsWith("/api/audio/transcribe"));
  assert.equal(upload?.url, "/api/audio/transcribe?profile=kai");
  assert.equal(upload?.body.mime_type, "audio/wav");
  assert.match(String(upload?.body.data_url), /^data:audio\/wav;base64,UklGR/);
  assert.equal(tracksStopped, 1);
  assert.ok(context.closed);
});

test("a live transcript with words is used as it is", async () => {
  const dictation = await startDictation({ live: true, onPartial: () => {} });
  await settle();
  const ws = lastSocket();
  ws.open();
  speech(lastContext());
  const words = dictation.finish();
  await settle();
  ws.message(JSON.stringify({ type: "final", transcript: "hello" }));
  assert.equal(await words, "hello");
  assert.equal(calls.filter((call) => call.url.startsWith("/api/audio/transcribe")).length, 0);
});

test("a discarded recording closes the microphone and the stream, and sends nothing", async () => {
  const dictation = await startDictation({ live: true, onPartial: () => {} });
  await settle();
  const ws = lastSocket();
  ws.open();
  speech(lastContext());
  dictation.cancel();
  await settle();
  assert.equal(ws.readyState, FakeSocket.CLOSED);
  assert.ok(!ws.texts().some((frame) => frame.eos), "no end: closing is how the stream is cancelled");
  assert.equal(tracksStopped, 1);
  assert.equal(calls.filter((call) => call.url.startsWith("/api/audio/transcribe")).length, 0);
});

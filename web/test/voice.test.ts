import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { t } from "../src/strings";
import {
  audioOfDataUrl,
  concatS16,
  downsample,
  floatToS16,
  forgetVoiceOffers,
  micProblem,
  onVoiceOffersForgotten,
  SpeakFrames,
  speakable,
  offerFrom,
  readHeard,
  readSpeak,
  readVoiceConfig,
  recordingTime,
  s16ToFloat,
  sttSwitchedOff,
  toBase64,
  voiceOffer,
  wavFile,
  withDictation,
} from "../src/voice";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  forgetVoiceOffers();
});

// What Hermes 0.23.6 and 1.0.0 answer a browser beside the gateway's Webapp: relay, keys never given.
const RELAY = { ok: true, stt: { mode: "relay", reason: "browser surface", streaming: false }, tts: { mode: "relay", reason: "browser surface" } };

test("voice-config is read for live dictation only", () => {
  assert.deepEqual(readVoiceConfig(RELAY), { liveDictation: false });
  assert.deepEqual(readVoiceConfig({ ok: true, stt: { mode: "relay", streaming: true }, tts: {} }), { liveDictation: true });
  // A direct verdict for another surface carries a key; nothing of it is kept.
  const direct = readVoiceConfig({ ok: true, stt: { mode: "direct", api_key: "sk-x", base_url: "https://x" }, tts: { mode: "direct", api_key: "sk-y" } });
  assert.deepEqual(direct, { liveDictation: false });
  for (const raw of [null, "x", {}, { stt: "relay" }]) assert.equal(readVoiceConfig(raw), null);
});

test("speech-to-text switched off hides dictation, not reading aloud", () => {
  const off = [{ name: "tts", enabled: false }, { name: "stt", enabled: false }];
  assert.equal(sttSwitchedOff(off), true);
  assert.equal(sttSwitchedOff([{ name: "stt", enabled: true }]), false);
  assert.equal(sttSwitchedOff(null), false);
  assert.deepEqual(offerFrom({ liveDictation: true }, off), { dictation: false, liveDictation: false, readAloud: true });
  // The tts toolset is the agent's tool; the read-aloud route does not depend on it.
  assert.deepEqual(offerFrom({ liveDictation: true }, [{ name: "tts", enabled: false }]), { dictation: true, liveDictation: true, readAloud: true });
  assert.equal(offerFrom(null, []), null);
});

test("the offer is asked of the open chat's bot and kept for a while", async () => {
  const seen: string[] = [];
  globalThis.fetch = (async (url: string) => {
    seen.push(url);
    return Response.json(url.startsWith("/api/audio/voice-config") ? RELAY : [{ name: "stt", enabled: true }]);
  }) as typeof fetch;
  assert.deepEqual(await voiceOffer("kai", 0), { dictation: true, liveDictation: false, readAloud: true });
  assert.deepEqual(await voiceOffer("kai", 1000), { dictation: true, liveDictation: false, readAloud: true });
  assert.deepEqual(seen, ["/api/audio/voice-config?profile=kai", "/api/tools/toolsets?profile=kai"]);
  await voiceOffer(undefined, 1000);
  assert.deepEqual(seen.slice(2), ["/api/audio/voice-config", "/api/tools/toolsets"]);
  // Asked again once it is old.
  await voiceOffer("kai", 10 * 60_000);
  assert.equal(seen.length, 6);
});

test("a server without the audio routes offers nothing, and is not asked again soon", async () => {
  let calls = 0;
  globalThis.fetch = (async () => (calls++, new Response("Not Found", { status: 404 }))) as typeof fetch;
  assert.equal(await voiceOffer("kai", 0), null);
  assert.equal(await voiceOffer("kai", 1), null);
  assert.equal(calls, 1);
});

test("a server that fails to answer offers nothing now and is asked again", async () => {
  let calls = 0;
  globalThis.fetch = (async () => (calls++, new Response("boom", { status: 500 }))) as typeof fetch;
  assert.equal(await voiceOffer("kai", 0), null);
  assert.equal(await voiceOffer("kai", 1), null);
  assert.equal(calls, 2);
});

test("a toolset list that cannot be read leaves dictation on", async () => {
  globalThis.fetch = (async (url: string) =>
    url.startsWith("/api/audio/") ? Response.json({ ...RELAY, stt: { ...RELAY.stt, streaming: true } }) : new Response("", { status: 500 })) as typeof fetch;
  assert.deepEqual(await voiceOffer("kai", 0), { dictation: true, liveDictation: true, readAloud: true });
});

test("samples become 16-bit PCM and back", () => {
  assert.deepEqual(Array.from(floatToS16(new Float32Array([0, 1, -1, 2, -2, 0.5]))), [0, 32767, -32768, 32767, -32768, 16384]);
  const bytes = new Uint8Array([0x00, 0x40, 0x00, 0xc0, 0xff]).buffer;
  assert.deepEqual(Array.from(s16ToFloat(bytes)), [0.5, -0.5]);
  assert.deepEqual(Array.from(concatS16([new Int16Array([1, 2]), new Int16Array([3])])), [1, 2, 3]);
});

test("a recording is lowered to the upload rate by averaging", () => {
  const input = new Int16Array([0, 3, 6, 9, 12, 15]);
  const { samples, rate } = downsample(input, 48000, 16000);
  assert.equal(rate, 16000);
  assert.deepEqual(Array.from(samples), [3, 12]);
  // 44.1 kHz does not divide evenly; the length still follows the ratio.
  assert.equal(downsample(new Int16Array(44100), 44100, 16000).samples.length, 16000);
  // A rate at or under the target is kept.
  const low = downsample(input, 16000, 16000);
  assert.equal(low.samples, input);
  assert.equal(downsample(input, 8000, 16000).rate, 8000);
});

test("the upload is a mono 16-bit WAV", () => {
  const wav = wavFile(new Int16Array([1, -2]), 16000);
  const view = new DataView(wav.buffer);
  const text = (at: number, n: number) => String.fromCharCode(...wav.subarray(at, at + n));
  assert.equal(wav.length, 48);
  assert.equal(text(0, 4), "RIFF");
  assert.equal(view.getUint32(4, true), 40);
  assert.equal(text(8, 8), "WAVEfmt ");
  assert.equal(view.getUint16(20, true), 1);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(24, true), 16000);
  assert.equal(view.getUint32(28, true), 32000);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(text(36, 4), "data");
  assert.equal(view.getUint32(40, true), 4);
  assert.equal(view.getInt16(44, true), 1);
  assert.equal(view.getInt16(46, true), -2);
});

test("base64 covers long recordings in pieces", () => {
  const bytes = new Uint8Array(100_000).map((_, i) => i % 251);
  assert.equal(toBase64(bytes), Buffer.from(bytes).toString("base64"));
});

test("the spoken file is read from its data URL", () => {
  const audio = audioOfDataUrl("data:audio/mpeg;base64,SUQz");
  assert.equal(audio?.mime, "audio/mpeg");
  assert.deepEqual(Array.from(audio!.bytes), [0x49, 0x44, 0x33]);
  assert.equal(audioOfDataUrl("data:audio/ogg;codecs=opus;base64,T2dn")?.mime, "audio/ogg");
  for (const url of [null, "", "data:text/html;base64,PGI+", "data:audio/wav,raw", "https://x/a.mp3", "data:audio/wav;base64,"]) {
    assert.equal(audioOfDataUrl(url), null, String(url));
  }
});

test("dictated words join what is in the box", () => {
  assert.equal(withDictation("", " hello "), "hello");
  assert.equal(withDictation("Note:", "buy milk"), "Note: buy milk");
  assert.equal(withDictation("Line\n", "next"), "Line\nnext");
  assert.equal(withDictation("kept", "   "), "kept");
  assert.equal(recordingTime(0), "0:00");
  assert.equal(recordingTime(7.9), "0:07");
  assert.equal(recordingTime(120), "2:00");
});

test("the live transcription stream's messages", () => {
  assert.deepEqual(readHeard('{"type":"partial","text":"hel"}'), { type: "partial", text: "hel" });
  assert.deepEqual(readHeard('{"type":"final","transcript":" hello ","provider":"x"}'), { type: "final", transcript: "hello" });
  assert.deepEqual(readHeard('{"type":"error","message":"no live STT for the configured provider"}'), { type: "error" });
  for (const frame of ["{", '{"type":"other"}', 7, null]) assert.equal(readHeard(frame), null);
});

test("the speech stream's messages, and a start it cannot play is a fallback", () => {
  assert.deepEqual(readSpeak('{"type":"start","sample_rate":24000,"channels":1}'), { type: "start", rate: 24000 });
  assert.deepEqual(readSpeak('{"type":"end"}'), { type: "end" });
  assert.deepEqual(readSpeak('{"type":"fallback"}'), { type: "fallback" });
  for (const start of ['{"type":"start","sample_rate":24000,"channels":2}', '{"type":"start","sample_rate":4000,"channels":1}', '{"type":"start","channels":1}']) {
    assert.deepEqual(readSpeak(start), { type: "fallback" }, start);
  }
  assert.equal(readSpeak("not json"), null);
});

test("a microphone that cannot open says why", () => {
  const named = (name: string) => Object.assign(new Error(name), { name });
  assert.equal(micProblem(named("NotAllowedError"), true), t.micDenied);
  assert.equal(micProblem(named("NotFoundError"), true), t.micMissing);
  assert.equal(micProblem(named("NotReadableError"), true), t.micBusy);
  assert.equal(micProblem(named("Weird"), true), t.micFailed);
  assert.equal(micProblem(null, true), t.micFailed);
  // Plain HTTP on another address has no microphone at all.
  assert.equal(micProblem(null, false), t.micNeedsHttps);
  assert.equal(micProblem(named("NotAllowedError"), false), t.micNeedsHttps);
});

test("the speech stream: a close after `end` is the normal ending", () => {
  const frames = new SpeakFrames();
  assert.deepEqual(frames.text('{"type":"start","sample_rate":24000,"channels":1}'), { kind: "wait" });
  const step = frames.binary(new Uint8Array([1, 0, 2, 0]).buffer);
  assert.equal(step.kind, "play");
  assert.deepEqual(frames.text('{"type":"end"}'), { kind: "drain" });
  assert.deepEqual(frames.broke(), { kind: "wait" });
  assert.deepEqual(frames.binary(new Uint8Array(2).buffer), { kind: "wait" });
});

test("the speech stream: a break before sound falls back, after sound is a cut", () => {
  const before = new SpeakFrames();
  assert.deepEqual(before.broke(), { kind: "fallback" });
  const fallback = new SpeakFrames();
  fallback.text('{"type":"start","sample_rate":24000,"channels":1}');
  assert.deepEqual(fallback.text('{"type":"fallback"}'), { kind: "fallback" });
  // PCM before `start` names its rate cannot be played.
  assert.deepEqual(new SpeakFrames().binary(new Uint8Array(4).buffer), { kind: "fallback" });
  const after = new SpeakFrames();
  after.text('{"type":"start","sample_rate":24000,"channels":1}');
  after.binary(new Uint8Array(4).buffer);
  assert.deepEqual(after.broke(), { kind: "cut" });
  assert.deepEqual(after.broke(), { kind: "wait" });
});

test("the speech stream: a frame that splits a sample keeps the odd byte for the next", () => {
  const frames = new SpeakFrames();
  frames.text('{"type":"start","sample_rate":24000,"channels":1}');
  const bytes = (step: ReturnType<SpeakFrames["binary"]>) => (step.kind === "play" ? Array.from(new Uint8Array(step.pcm)) : step.kind);
  assert.deepEqual(bytes(frames.binary(new Uint8Array([1, 2, 3]).buffer)), [1, 2]);
  assert.deepEqual(bytes(frames.binary(new Uint8Array([4]).buffer)), [3, 4]);
  assert.deepEqual(bytes(frames.binary(new Uint8Array([5]).buffer)), "wait");
  assert.deepEqual(bytes(frames.binary(new Uint8Array([6, 7, 8]).buffer)), [5, 6, 7, 8]);
  assert.deepEqual(bytes(frames.binary(new Uint8Array(0).buffer)), "wait");
});

test("code is left out of what is read aloud", () => {
  const reply = "Before.\n\n```python\ndef a():\n    pass\n\ndef b():\n    return 1.5\n```\n\nAfter.";
  assert.equal(speakable(reply), "Before.\n\nAfter.");
  assert.equal(speakable("~~~\ncode\n~~~\nok"), "ok");
  assert.equal(speakable("````\n```\ninner\n```\n````\nend"), "end");
  assert.equal(speakable("Open:\n```\nnever closed. Really."), "Open:");
  // Inline code is not a fence.
  assert.equal(speakable("Text ```x``` and `a.b` stay."), "Text ```x``` and `a.b` stay.");
  assert.equal(speakable("```sh\nls\n```"), "");
});

test("turning speech-to-text on or off in Talaria asks again at once", async () => {
  let asked = 0;
  const off = onVoiceOffersForgotten(() => asked++);
  let enabled = false;
  globalThis.fetch = (async (url: string) =>
    Response.json(url.startsWith("/api/audio/") ? RELAY : [{ name: "stt", enabled }])) as typeof fetch;
  assert.equal((await voiceOffer("kai", 0))?.dictation, false);
  enabled = true;
  forgetVoiceOffers();
  assert.equal(asked, 1);
  assert.equal((await voiceOffer("kai", 1))?.dictation, true);
  off();
});

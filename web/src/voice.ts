// Speech in a chat: dictating into the message box and reading a reply aloud, both through the
// Hermes dashboard's own audio routes. Which provider listens or speaks is the host's
// configuration; the page holds no key and talks to no other site. This file is the part with no
// browser in it (what the server offers, the audio formats, the stream messages); voiceAudio.ts
// drives the microphone, the sockets and the speakers.
import { sdk } from "./sdk";
import { t } from "./strings";
import { httpStatus } from "./util";

/** What the open chat's bot can do with speech, as far as Hermes says. */
export interface VoiceOffer {
  /** Turn a recording into words (`POST /api/audio/transcribe`). */
  dictation: boolean;
  /** Words arrive while the user speaks (`WS /api/audio/transcribe-stream`). */
  liveDictation: boolean;
  /** Read text aloud (`WS /api/audio/speak-stream`, else `POST /api/audio/speak`). */
  readAloud: boolean;
}

/** The longest recording, as on Android: two minutes. */
export const MAX_RECORDING_SECONDS = 120;
/** The rate of the WAV a recording is uploaded as: what every transcription provider takes. */
export const UPLOAD_RATE = 16000;

function query(profile: string | undefined): string {
  return profile ? `?${new URLSearchParams({ profile })}` : "";
}

/**
 * Reads `GET /api/audio/voice-config`. A browser beside the gateway's Webapp is always told to
 * relay (`mode: "relay"`), so the only thing used from it is `stt.streaming`: whether the host has
 * a live wire for its speech-to-text provider. Keys that another surface may be handed are never
 * kept. Null when the answer is not the route's.
 */
export function readVoiceConfig(raw: unknown): { liveDictation: boolean } | null {
  if (!raw || typeof raw !== "object") return null;
  const stt = (raw as { stt?: unknown }).stt;
  if (!stt || typeof stt !== "object") return null;
  return { liveDictation: (stt as { streaming?: unknown }).streaming === true };
}

/** Whether `GET /api/tools/toolsets` says speech-to-text is switched off (`stt.enabled: false`). */
export function sttSwitchedOff(toolsets: unknown): boolean {
  return Array.isArray(toolsets) && toolsets.some((row) => row?.name === "stt" && row?.enabled === false);
}

/** What to offer from the two answers. No voice-config (a 404 or 405, an older server): nothing. */
export function offerFrom(config: { liveDictation: boolean } | null, toolsets: unknown): VoiceOffer | null {
  if (!config) return null;
  const dictation = !sttSwitchedOff(toolsets);
  return { dictation, liveDictation: dictation && config.liveDictation, readAloud: true };
}

interface Asked {
  at: number;
  offer: Promise<VoiceOffer | null>;
}
const asked = new Map<string, Asked>();
/** How long an answer is kept. A switch turned in Talaria's own settings is seen at once
 * (`forgetVoiceOffers`); one turned elsewhere, the next time the box asks after this long. */
const OFFER_TTL = 5 * 60_000;
const offerListeners = new Set<() => void>();

/**
 * What the bot can do with speech, asked once in a while per bot. A server without the audio
 * routes, or one that does not answer, gets no voice controls.
 */
export function voiceOffer(profile: string | undefined, now = Date.now()): Promise<VoiceOffer | null> {
  const key = profile ?? "";
  const cached = asked.get(key);
  if (cached && now - cached.at < OFFER_TTL) return cached.offer;
  const entry: Asked = { at: now, offer: Promise.resolve(null) };
  entry.offer = (async () => {
    let config: { liveDictation: boolean } | null;
    try {
      config = readVoiceConfig(await sdk.fetchJSON(`/api/audio/voice-config${query(profile)}`));
    } catch (e) {
      // Only "no such route" is a lasting answer; anything else is asked again next time.
      const status = httpStatus(e);
      if (status !== 404 && status !== 405 && asked.get(key) === entry) asked.delete(key);
      return null;
    }
    // Only a switch that is off hides dictation; a list that cannot be read changes nothing.
    const toolsets = await sdk.fetchJSON(`/api/tools/toolsets${query(profile)}`).catch(() => null);
    return offerFrom(config, toolsets);
  })();
  asked.set(key, entry);
  return entry.offer;
}

/** Forgets what was asked, and has what shows voice controls ask again. */
export function forgetVoiceOffers() {
  asked.clear();
  offerListeners.forEach((listener) => listener());
}

export function onVoiceOffersForgotten(listener: () => void): () => void {
  offerListeners.add(listener);
  return () => offerListeners.delete(listener);
}

// ---- Audio formats ------------------------------------------------------------------------------

/** Float samples (-1..1) as signed 16-bit, the PCM the streams speak. */
export function floatToS16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const sample = Math.max(-1, Math.min(1, input[i]));
    out[i] = sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff);
  }
  return out;
}

/** Little-endian signed 16-bit PCM as float samples, ready for an AudioBuffer. */
export function s16ToFloat(bytes: ArrayBuffer): Float32Array {
  const view = new DataView(bytes);
  const out = new Float32Array(Math.floor(bytes.byteLength / 2));
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * 2, true) / 0x8000;
  return out;
}

/** Joins recorded chunks into one. */
export function concatS16(chunks: Int16Array[]): Int16Array {
  const out = new Int16Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

/**
 * Lowers the sample rate by averaging each step's samples, which is enough for speech to be made
 * out. A rate at or below the target is left as it is.
 */
export function downsample(input: Int16Array, from: number, to: number): { samples: Int16Array; rate: number } {
  if (!(from > to) || to <= 0) return { samples: input, rate: from };
  const ratio = from / to;
  const out = new Int16Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    out[i] = Math.round(sum / (end - start));
  }
  return { samples: out, rate: to };
}

/** A mono 16-bit WAV file: what the upload route and every provider behind it accept. */
export function wavFile(samples: Int16Array, rate: number): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i));
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, samples[i], true);
  return bytes;
}

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** The audio in a `data:audio/...;base64,` URL, as `POST /api/audio/speak` returns it. */
export function audioOfDataUrl(url: unknown): { mime: string; bytes: Uint8Array<ArrayBuffer> } | null {
  if (typeof url !== "string") return null;
  const match = /^data:(audio\/[\w.+-]+)(?:;[^,;]*)*;base64,([A-Za-z0-9+/=\s]+)$/.exec(url);
  if (!match) return null;
  try {
    const binary = atob(match[2].replace(/\s/g, ""));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.length ? { mime: match[1], bytes } : null;
  } catch {
    return null;
  }
}

/** The words a dictation adds to what is already in the box, with one space between. */
export function withDictation(draft: string, words: string): string {
  const said = words.trim();
  if (!said) return draft;
  if (!draft) return said;
  return /\s$/.test(draft) ? draft + said : `${draft} ${said}`;
}

/** Minutes and seconds of a recording, as `0:07`. */
export function recordingTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

// ---- Stream messages ----------------------------------------------------------------------------

/** A text frame of `/api/audio/transcribe-stream`. */
export type HeardMessage = { type: "partial"; text: string } | { type: "final"; transcript: string } | { type: "error" };

export function readHeard(frame: unknown): HeardMessage | null {
  if (typeof frame !== "string") return null;
  let message: { type?: unknown; text?: unknown; transcript?: unknown };
  try {
    message = JSON.parse(frame);
  } catch {
    return null;
  }
  if (message?.type === "partial") return { type: "partial", text: typeof message.text === "string" ? message.text : "" };
  if (message?.type === "final") return { type: "final", transcript: typeof message.transcript === "string" ? message.transcript.trim() : "" };
  if (message?.type === "error") return { type: "error" };
  return null;
}

/**
 * A text frame of `/api/audio/speak-stream`. `start` names the rate of the PCM that follows, which
 * must be mono at a rate an AudioBuffer takes; anything else is `fallback`, the same as the
 * server's own, so the reply is fetched whole instead.
 */
export type SpeakMessage = { type: "start"; rate: number } | { type: "end" } | { type: "fallback" };

export function readSpeak(frame: unknown): SpeakMessage | null {
  if (typeof frame !== "string") return null;
  let message: { type?: unknown; sample_rate?: unknown; channels?: unknown };
  try {
    message = JSON.parse(frame);
  } catch {
    return null;
  }
  switch (message?.type) {
    case "start": {
      const rate = message.sample_rate;
      const fine = typeof rate === "number" && Number.isInteger(rate) && rate >= 8000 && rate <= 96000 && message.channels === 1;
      return fine ? { type: "start", rate } : { type: "fallback" };
    }
    case "end":
      return { type: "end" };
    case "fallback":
    case "error":
      return { type: "fallback" };
  }
  return null;
}

/** What the page does after one event of the speech stream. */
export type SpeakStep =
  | { kind: "wait" }
  | { kind: "play"; rate: number; pcm: ArrayBuffer }
  /** The stream is over: what is queued plays out, and that is the end. */
  | { kind: "drain" }
  /** Nothing has played: the whole file is asked for instead. */
  | { kind: "fallback" }
  /** It broke after sound: what is queued plays out, then the reader is told it was cut. */
  | { kind: "cut" };

/**
 * The speech stream (`/api/audio/speak-stream`) as it arrives, one event at a time. Hermes sends
 * `start`, PCM, `end`, and closes the socket at once; the close after `end` is the normal ending,
 * not a break, even while the audio still plays. Hermes passes the provider's chunks on as they
 * come, which need not hold whole samples: an odd byte waits for the next frame.
 */
export class SpeakFrames {
  private rate = 0;
  private played = false;
  private over = false;
  private carry: number | null = null;

  /** A text frame. */
  text(frame: unknown): SpeakStep {
    if (this.over) return { kind: "wait" };
    const message = readSpeak(frame);
    if (message?.type === "start") this.rate = message.rate;
    else if (message?.type === "end") return this.finish({ kind: "drain" });
    else if (message?.type === "fallback") return this.broke();
    return { kind: "wait" };
  }

  /** A binary frame: 16-bit little-endian mono PCM at the rate `start` named. */
  binary(bytes: ArrayBuffer): SpeakStep {
    if (this.over) return { kind: "wait" };
    if (!this.rate) return this.broke();
    const input = new Uint8Array(bytes);
    const extra = this.carry === null ? 0 : 1;
    const joined = new Uint8Array(input.length + extra);
    if (this.carry !== null) joined[0] = this.carry;
    joined.set(input, extra);
    const whole = joined.length - (joined.length % 2);
    this.carry = whole < joined.length ? joined[whole] : null;
    if (!whole) return { kind: "wait" };
    this.played = true;
    return { kind: "play", rate: this.rate, pcm: joined.slice(0, whole).buffer };
  }

  /** The socket closed or failed, or nothing came for too long. Nothing, once `end` came. */
  broke(): SpeakStep {
    if (this.over) return { kind: "wait" };
    return this.finish(this.played ? { kind: "cut" } : { kind: "fallback" });
  }

  private finish(step: SpeakStep): SpeakStep {
    this.over = true;
    return step;
  }
}

/**
 * The part of a reply worth reading aloud: fenced code is left out. The speech stream cuts the
 * text into sentences before Hermes cleans each one, so a block with a blank line or a full stop
 * inside would otherwise be read out piece by piece. An unclosed fence runs to the end.
 */
export function speakable(text: string): string {
  return text
    .replace(/^[ \t]{0,3}(`{3,}|~{3,})[^`\n]*(?:\n|(?![\s\S]))[\s\S]*?(?:^[ \t]{0,3}\1[`~]*[ \t]*$|(?![\s\S]))/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ---- Microphone problems ------------------------------------------------------------------------

/** What to tell the reader when the microphone cannot be opened, from the browser's error. */
export function micProblem(error: unknown, secure: boolean): string {
  if (!secure) return t.micNeedsHttps;
  switch ((error as { name?: unknown } | null)?.name) {
    case "NotAllowedError":
    case "SecurityError":
      return t.micDenied;
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
      return t.micMissing;
    case "NotReadableError":
    case "TrackStartError":
    case "AbortError":
      return t.micBusy;
  }
  return t.micFailed;
}

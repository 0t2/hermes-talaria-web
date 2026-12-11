// The browser half of speech in a chat (voice.ts has the rest): the microphone, the two audio
// sockets and the speakers. Everything goes to the Hermes gateway this page is served beside, through
// `sdk`: the upload routes with the sign-in cookie, the sockets with a one-use ticket.
//
// The microphone is read as PCM through the Web Audio API, the same in Chrome, Firefox and Safari,
// so no recorder codec matters: the PCM streams to `/api/audio/transcribe-stream` as it is spoken
// where the host has a live wire, and is uploaded as a 16 kHz WAV otherwise. A reply is played from
// the PCM `/api/audio/speak-stream` sends, or from the file `/api/audio/speak` returns.
//
// Browsers let a page make sound, and open the microphone, only after a click: both start from one,
// and the AudioContext is made before anything is awaited so that the click still counts.
import { sdk } from "./sdk";
import { t } from "./strings";
import {
  audioOfDataUrl,
  concatS16,
  downsample,
  floatToS16,
  MAX_RECORDING_SECONDS,
  micProblem,
  readHeard,
  s16ToFloat,
  SpeakFrames,
  type SpeakStep,
  speakable,
  toBase64,
  UPLOAD_RATE,
  wavFile,
} from "./voice";

type AudioContextClass = typeof AudioContext;

function audioContextClass(): AudioContextClass | undefined {
  return window.AudioContext ?? (window as Window & { webkitAudioContext?: AudioContextClass }).webkitAudioContext;
}

function query(profile: string | undefined): string {
  return profile ? `?${new URLSearchParams({ profile })}` : "";
}

function postJSON<T>(path: string, profile: string | undefined, body: unknown, signal?: AbortSignal): Promise<T> {
  return sdk.fetchJSON<T>(`${path}${query(profile)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
}

/** Waits for `promise`, or gives up after `ms` with `fallback`. */
function within<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(fallback), ms);
    promise.then(
      (value) => (window.clearTimeout(timer), resolve(value)),
      () => (window.clearTimeout(timer), resolve(fallback)),
    );
  });
}

// ---- Dictation ----------------------------------------------------------------------------------

/** A failure whose message is written for the reader, shown as it is. */
export class VoiceError extends Error {}

export interface Dictation {
  /** Ends the recording and returns its words, empty when none were heard. */
  finish(): Promise<string>;
  /** Ends the recording and throws it away. */
  cancel(): void;
}

// The name Hermes's own clients give the warm-up of speech-to-text.
const LEASE = "talaria:voice-input";
// How long the upload may take: the route waits as long as the provider works.
const UPLOAD_MILLIS = 90_000;
// How long a live transcript may take after the recording ends.
const FINAL_MILLIS = 30_000;
// How long the stream may take to open; the words spoken meanwhile are kept for it.
const OPEN_MILLIS = 5_000;

/**
 * Opens the microphone and starts recording. Call it from a click. `live` opens the live stream
 * beside the recording (`stt.streaming` in voice-config); its words come to `onPartial`.
 */
export async function startDictation(options: { profile?: string; live: boolean; onPartial: (text: string) => void }): Promise<Dictation> {
  const secure = window.isSecureContext;
  const Context = audioContextClass();
  if (!navigator.mediaDevices?.getUserMedia || !Context) throw new VoiceError(micProblem(null, secure));
  stopReading();
  const context = new Context();
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
  } catch (e) {
    void context.close().catch(() => {});
    throw new VoiceError(micProblem(e, secure));
  }
  await context.resume().catch(() => {});
  const rate = context.sampleRate;
  const limit = rate * MAX_RECORDING_SECONDS;
  const chunks: Int16Array[] = [];
  let recorded = 0;
  // The microphone is closed; `dropped` when the recording was thrown away.
  let ended = false;
  let dropped = false;

  // The host warms its speech-to-text up while the user speaks (a local model loads only once
  // asked); the upload waits for that, so the load is not counted against the transcription.
  const warm = postJSON("/api/audio/stt-lease", options.profile, { lease: LEASE, active: true }).catch(() => null);

  // The live stream: what is recorded before it opens waits for it. The server takes 8 to 48 kHz.
  let socket: WebSocket | null = null;
  let open = false;
  const waiting: Int16Array[] = [];
  let settle: (words: string | null) => void = () => {};
  const final = new Promise<string | null>((resolve) => (settle = resolve));
  if (options.live && rate >= 8000 && rate <= 48000) {
    void sdk
      .buildWsUrl("/api/audio/transcribe-stream", options.profile ? { profile: options.profile } : undefined)
      .then((url) => {
        if (dropped || (ended && !chunks.length)) return settle(null);
        const ws = new WebSocket(url);
        socket = ws;
        ws.binaryType = "arraybuffer";
        const timer = window.setTimeout(() => ws.readyState !== WebSocket.OPEN && ws.close(), OPEN_MILLIS);
        ws.onopen = () => {
          window.clearTimeout(timer);
          ws.send(JSON.stringify({ sample_rate: rate }));
          for (const chunk of waiting.splice(0)) ws.send(chunk);
          open = true;
          if (ended) ws.send(JSON.stringify({ eos: true }));
        };
        ws.onmessage = (event) => {
          const message = readHeard(event.data);
          if (message?.type === "partial") options.onPartial(message.text);
          else if (message?.type === "final") settle(message.transcript);
          else if (message?.type === "error") settle(null);
        };
        ws.onclose = () => {
          window.clearTimeout(timer);
          open = false;
          settle(null);
        };
      })
      .catch(() => settle(null));
  } else settle(null);

  // A ScriptProcessor rather than an AudioWorklet: it needs no module file beside app.js, and it
  // runs in every browser. It only fires while connected through to the output, which is muted.
  let source: MediaStreamAudioSourceNode;
  let tap: ScriptProcessorNode;
  try {
    source = context.createMediaStreamSource(stream);
    tap = context.createScriptProcessor(4096, 1, 1);
  } catch {
    stream.getTracks().forEach((track) => track.stop());
    void context.close().catch(() => {});
    dropped = ended = true;
    settle(null);
    throw new VoiceError(t.micFailed);
  }
  const mute = context.createGain();
  mute.gain.value = 0;
  tap.onaudioprocess = (event) => {
    if (ended || recorded >= limit) return;
    const pcm = floatToS16(event.inputBuffer.getChannelData(0).subarray(0, limit - recorded));
    recorded += pcm.length;
    chunks.push(pcm);
    if (open && socket?.readyState === WebSocket.OPEN) socket.send(pcm);
    else if (!open && options.live && waiting.length < 256) waiting.push(pcm);
  };
  source.connect(tap);
  tap.connect(mute);
  mute.connect(context.destination);

  const stopMicrophone = () => {
    ended = true;
    tap.onaudioprocess = null;
    source.disconnect();
    tap.disconnect();
    mute.disconnect();
    stream.getTracks().forEach((track) => track.stop());
    void context.close().catch(() => {});
  };

  return {
    async finish() {
      if (ended) return "";
      stopMicrophone();
      if (!recorded) {
        (socket as WebSocket | null)?.close();
        return "";
      }
      const live = socket as WebSocket | null;
      if (open && live?.readyState === WebSocket.OPEN) live.send(JSON.stringify({ eos: true }));
      // Still opening: its `onopen` sends the end once it has sent what was recorded.
      const heard = options.live ? await within(final, FINAL_MILLIS, null) : null;
      live?.close();
      // An empty live transcript is not the last word: some providers drop a short take they
      // were still holding when it ended. The recording is here, so it is sent as a whole.
      if (heard) return heard;
      await within(warm, 60_000, null);
      const { samples, rate: wavRate } = downsample(concatS16(chunks), rate, UPLOAD_RATE);
      const abort = new AbortController();
      const timer = window.setTimeout(() => abort.abort(), UPLOAD_MILLIS);
      try {
        const reply = await postJSON<{ transcript?: unknown }>(
          "/api/audio/transcribe",
          options.profile,
          { mime_type: "audio/wav", data_url: `data:audio/wav;base64,${toBase64(wavFile(samples, wavRate))}` },
          abort.signal,
        );
        return typeof reply?.transcript === "string" ? reply.transcript.trim() : "";
      } catch (e) {
        throw abort.signal.aborted ? new VoiceError(t.voiceTimedOut) : e;
      } finally {
        window.clearTimeout(timer);
      }
    },
    cancel() {
      if (ended) return;
      stopMicrophone();
      dropped = true;
      // Closing the stream without its end is how it is cancelled.
      (socket as WebSocket | null)?.close();
      settle(null);
    },
  };
}

// ---- Reading aloud ------------------------------------------------------------------------------

interface Reading {
  key: string;
  context: AudioContext;
  stopped: boolean;
  /** What to undo when it stops: the socket, the sounds, a waiting promise. */
  undo: Set<() => void>;
}

let reading: Reading | null = null;
const listeners = new Set<() => void>();

function changed() {
  listeners.forEach((listener) => listener());
}

/** The key of the reply being read, or null. */
export function readingKey(): string | null {
  return reading?.key ?? null;
}

export function onReadingChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Stops whatever is being read. */
export function stopReading() {
  const current = reading;
  if (!current) return;
  reading = null;
  current.stopped = true;
  current.undo.forEach((undo) => undo());
  current.undo.clear();
  void current.context.close().catch(() => {});
  changed();
}

/** Whether this page can play speech at all. */
export function canPlay(): boolean {
  return !!audioContextClass();
}

// How long the speech stream may stay silent before it is given up.
const FRAME_MILLIS = 60_000;

/**
 * Reads `text` aloud, the reply `key`, for the open chat's bot. Call it from a click. Resolves when
 * it has been read or stopped; throws when it could not be.
 */
export async function readAloud(key: string, reply: string, profile: string | undefined): Promise<void> {
  stopReading();
  const text = speakable(reply);
  if (!text) return;
  const Context = audioContextClass();
  if (!Context) throw new VoiceError(t.readFailed);
  const current: Reading = { key, context: new Context(), stopped: false, undo: new Set() };
  reading = current;
  changed();
  void current.context.resume().catch(() => {});
  try {
    const streamed = await speakStream(current, text, profile);
    if (!streamed && !current.stopped) await speakFile(current, text, profile);
  } finally {
    if (reading === current) stopReading();
  }
}

/** Plays `buffer` and resolves when it has played or the reading stopped. */
function play(current: Reading, buffer: AudioBuffer, at = 0): Promise<void> {
  return new Promise((resolve) => {
    const node = current.context.createBufferSource();
    node.buffer = buffer;
    node.connect(current.context.destination);
    const undo = () => {
      try {
        node.stop();
      } catch {
        // Not started, or already over.
      }
      resolve();
    };
    current.undo.add(undo);
    node.onended = () => {
      current.undo.delete(undo);
      resolve();
    };
    node.start(at);
  });
}

/**
 * The speech stream: PCM as each sentence is made. False when it gave nothing to play (an older
 * server, a provider it cannot stream, no socket), so the whole file is asked for instead. Once
 * something has played, a broken stream is an error, after what arrived has played: the same
 * words are not started again. What each frame means is `SpeakFrames` in voice.ts.
 */
async function speakStream(current: Reading, text: string, profile: string | undefined): Promise<boolean> {
  let url: string;
  try {
    url = await sdk.buildWsUrl("/api/audio/speak-stream", profile ? { profile } : undefined);
  } catch {
    return false;
  }
  if (current.stopped) return true;
  const { context } = current;
  return new Promise<boolean>((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.binaryType = "arraybuffer";
    const frames = new SpeakFrames();
    let settled = false;
    let ending = false;
    let next = 0;
    let last: Promise<void> = Promise.resolve();
    let timer = 0;
    const settle = (outcome: boolean | Error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      current.undo.delete(stop);
      if (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN) ws.close();
      if (outcome instanceof Error) reject(outcome);
      else resolve(outcome);
    };
    // Stopping by hand: Hermes is told, and stops making the rest.
    const stop = () => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ stop: true }));
      settle(true);
    };
    current.undo.add(stop);
    const act = (step: SpeakStep) => {
      if (settled || ending) return;
      switch (step.kind) {
        case "play": {
          const samples = s16ToFloat(step.pcm);
          const buffer = context.createBuffer(1, samples.length, step.rate);
          buffer.getChannelData(0).set(samples);
          // Each piece starts where the one before ends, a moment ahead so that none is clipped.
          next = Math.max(next, context.currentTime + 0.05);
          last = play(current, buffer, next);
          next += buffer.duration;
          quiet();
          return;
        }
        case "drain":
        case "cut":
          // What has arrived plays out; the socket closing meanwhile changes nothing.
          ending = true;
          window.clearTimeout(timer);
          void last.then(() => settle(step.kind === "drain" ? true : new VoiceError(t.readCut)));
          return;
        case "fallback":
          settle(false);
          return;
        case "wait":
          quiet();
      }
    };
    const quiet = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => act(frames.broke()), FRAME_MILLIS);
    };
    quiet();
    ws.onopen = () => ws.send(JSON.stringify({ text, done: true }));
    ws.onmessage = (event) => act(typeof event.data === "string" ? frames.text(event.data) : frames.binary(event.data as ArrayBuffer));
    ws.onerror = () => act(frames.broke());
    ws.onclose = () => act(frames.broke());
  });
}

/** The whole reply as one file, `POST /api/audio/speak`. */
async function speakFile(current: Reading, text: string, profile: string | undefined): Promise<void> {
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), UPLOAD_MILLIS);
  const cancel = () => abort.abort();
  current.undo.add(cancel);
  let reply: { data_url?: unknown };
  try {
    reply = await postJSON<{ data_url?: unknown }>("/api/audio/speak", profile, { text }, abort.signal);
  } catch (e) {
    if (current.stopped) return;
    throw abort.signal.aborted ? new VoiceError(t.voiceTimedOut) : e;
  } finally {
    window.clearTimeout(timer);
    current.undo.delete(cancel);
  }
  if (current.stopped) return;
  const audio = audioOfDataUrl(reply?.data_url);
  if (!audio) throw new VoiceError(t.readFailed);
  let buffer: AudioBuffer | null = null;
  try {
    buffer = await current.context.decodeAudioData(audio.bytes.slice().buffer);
  } catch {
    // A format this browser's decoder does not take; its media element may.
  }
  if (current.stopped) return;
  if (buffer) return play(current, buffer);
  const link = URL.createObjectURL(new Blob([audio.bytes], { type: audio.mime }));
  const element = new Audio(link);
  try {
    await new Promise<void>((resolve, reject) => {
      const stop = () => (element.pause(), resolve());
      current.undo.add(stop);
      element.onended = () => resolve();
      element.onerror = () => reject(new VoiceError(t.readFailed));
      element.play().catch(reject);
    });
  } finally {
    URL.revokeObjectURL(link);
  }
}

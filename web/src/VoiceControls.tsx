// The voice controls of a chat: the microphone in the message box and "Read aloud" under a reply.
// They show only where Hermes offers speech (voice.ts `voiceOffer`); voiceAudio.ts does the work.
import React, { useCallback, useEffect, useRef, useState } from "./react";
import { Icon } from "./Icon";
import { chatProfile } from "./sdk";
import { t } from "./strings";
import type { Chat } from "./useChat";
import { errorText } from "./util";
import { escapeAction } from "./dialog";
import { MAX_RECORDING_SECONDS, onVoiceOffersForgotten, recordingTime, speakable, voiceOffer, withDictation, type VoiceOffer } from "./voice";
import { canPlay, onReadingChange, readAloud, readingKey, startDictation, stopReading, VoiceError, type Dictation } from "./voiceAudio";

/** What the bot can do with speech; null until known, and where it can do nothing. */
export function useVoiceOffer(profile: string | undefined): VoiceOffer | null {
  const [offer, setOffer] = useState<VoiceOffer | null>(null);
  // Bumped when Talaria's own settings change what the bot offers.
  const [asked, setAsked] = useState(0);
  useEffect(() => onVoiceOffersForgotten(() => setAsked((n) => n + 1)), []);
  useEffect(() => {
    let current = true;
    void voiceOffer(profile).then((value) => current && setOffer(value));
    return () => {
      current = false;
    };
  }, [profile, asked]);
  return offer;
}

/** A failure in words: the reader's own sentence, or `lead` and what Hermes said. */
function voiceFailure(e: unknown, lead: string): string {
  return e instanceof VoiceError ? e.message : `${lead} ${errorText(e)}`;
}

type Phase = "idle" | "starting" | "recording" | "transcribing";

export interface DictationState {
  /** Hermes takes recordings for this bot. */
  offered: boolean;
  phase: Phase;
  seconds: number;
  /** What the live stream has made out so far. */
  heard: string;
  /** Starts, or ends and adds the words. */
  toggle: () => void;
  /** Ends and throws the recording away, and returns to the box. */
  cancel: () => void;
  /** For the message box and what is around it: Escape there throws the recording away. */
  onKeyDown: (event: React.KeyboardEvent) => void;
}

/** Whether the box may take the caret back: not from another field or an open dialog. */
function focusIsFree(): boolean {
  const active = document.activeElement;
  return !active || active === document.body || !!active.closest(".tl-composer-wrap");
}

/** One dictation into the message box at a time; `focus` returns to the box when it ends. */
export function useDictation(chat: Chat, focus: () => void): DictationState {
  const profile = chatProfile();
  const offer = useVoiceOffer(profile);
  const [phase, setPhase] = useState<Phase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [heard, setHeard] = useState("");
  const handle = useRef<Dictation | null>(null);
  // Bumped whenever a dictation ends, so that what an old one settles late is dropped.
  const generation = useRef(0);
  const { setDraft, setNotice } = chat;

  const cancel = useCallback(() => {
    generation.current++;
    handle.current?.cancel();
    handle.current = null;
    setPhase("idle");
    setHeard("");
  }, []);

  useEffect(() => {
    if (chat.composerPaused) cancel();
  }, [chat.composerPaused, cancel]);

  // Another chat, or the box going away, ends it.
  useEffect(() => cancel, [chat.selected, profile, cancel]);

  const finish = useCallback(async () => {
    const recording = handle.current;
    if (!recording) return;
    handle.current = null;
    const own = generation.current;
    setPhase("transcribing");
    try {
      const words = await recording.finish();
      if (own !== generation.current) return;
      if (words) setDraft((draft) => withDictation(draft, words));
      else setNotice(t.dictateNothing);
    } catch (e) {
      if (own === generation.current) setNotice(voiceFailure(e, t.dictateFailed));
    } finally {
      if (own === generation.current) {
        generation.current++;
        setPhase("idle");
        setHeard("");
        // The words may come long after the click: the caret stays wherever the reader went.
        if (focusIsFree()) focus();
      }
    }
  }, [setDraft, setNotice, focus]);

  const start = () => {
    if (!offer?.dictation) return;
    const own = ++generation.current;
    setPhase("starting");
    setHeard("");
    setSeconds(0);
    startDictation({ profile, live: offer.liveDictation, onPartial: (text) => own === generation.current && setHeard(text) }).then(
      (recording) => {
        if (own !== generation.current) return recording.cancel();
        handle.current = recording;
        setPhase("recording");
      },
      (e) => {
        if (own !== generation.current) return;
        setPhase("idle");
        setNotice(voiceFailure(e, t.micFailed));
      },
    );
  };

  // The clock, and the end of the longest recording.
  useEffect(() => {
    if (phase !== "recording") return;
    const began = Date.now();
    const timer = window.setInterval(() => {
      const elapsed = (Date.now() - began) / 1000;
      setSeconds(elapsed);
      if (elapsed >= MAX_RECORDING_SECONDS) void finish();
    }, 250);
    return () => window.clearInterval(timer);
  }, [phase, finish]);

  // Discard, and Escape in the message box: the recording is thrown away and the caret goes back to
  // the box (the Discard button goes away with the strip). An Escape a menu or an input method
  // already used, or one pressed anywhere else on the page, leaves the recording alone.
  const discard = () => {
    cancel();
    focus();
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (phase !== "recording" && phase !== "starting") return;
    const key = { key: e.key, isComposing: e.nativeEvent.isComposing, keyCode: e.keyCode, defaultPrevented: e.defaultPrevented };
    if (escapeAction(key, false, false) !== "close") return;
    e.preventDefault();
    discard();
  };

  const toggle = () => {
    if (phase === "idle") start();
    else if (phase === "recording") void finish();
    else if (phase === "starting") cancel();
  };

  return { offered: !!offer?.dictation, phase, seconds, heard, toggle, cancel: discard, onKeyDown };
}

/** The microphone button beside the message box. */
export function DictateButton({ dictation }: { dictation: DictationState }) {
  if (!dictation.offered) return null;
  const { phase } = dictation;
  const on = phase === "recording" || phase === "starting";
  const label = phase === "transcribing" ? t.dictateWorking : on ? t.dictateStop : t.dictate;
  return (
    <button
      className={`tl-icon-button tl-dictate${on ? " tl-dictate-on" : ""}`}
      aria-label={label}
      title={label}
      disabled={phase === "transcribing"}
      onClick={dictation.toggle}
    >
      <Icon name={on ? "stop" : "microphone"} />
    </button>
  );
}

/** The line above the box while a dictation runs: the time, the words so far, and a way out. */
export function DictationStrip({ dictation }: { dictation: DictationState }) {
  const { phase } = dictation;
  if (phase === "idle") return null;
  const state = phase === "transcribing" ? t.dictateWorking : t.dictateListening;
  return (
    <div className="tl-dictation">
      <span className={`tl-dictation-dot${phase === "recording" ? " tl-pulse" : ""}`} aria-hidden />
      <span className="tl-dictation-state" role="status">{state}</span>
      {phase === "recording" && <span className="tl-dictation-time">{recordingTime(dictation.seconds)}</span>}
      <span className="tl-dictation-heard">{dictation.heard}</span>
      {phase !== "transcribing" && (
        <button className="tl-inline-action" onClick={dictation.cancel} title={t.dictateCancelHint}>
          {t.dictateCancel}
        </button>
      )}
    </div>
  );
}

/** Whether replies can be read aloud for the open chat's bot, and how. Undefined when they cannot. */
export function useReadAloud(notice: (text: string) => void): ((key: string, text: string) => void) | undefined {
  const offer = useVoiceOffer(chatProfile());
  const read = useCallback(
    (key: string, text: string) => {
      readAloud(key, text, chatProfile()).catch((e) => notice(voiceFailure(e, t.readFailed)));
    },
    [notice],
  );
  return offer?.readAloud && canPlay() ? read : undefined;
}

/** "Read aloud" under a reply, "Stop reading" while it is read. */
export function ReadAloudButton({ id, text, read }: { id: string; text: string; read: (key: string, text: string) => void }) {
  const [current, setCurrent] = useState(readingKey);
  useEffect(() => onReadingChange(() => setCurrent(readingKey())), []);
  // A reply that leaves the screen stops being read.
  useEffect(() => () => void (readingKey() === id && stopReading()), [id]);
  const on = current === id;
  // A reply that is all code has nothing to read.
  if (!on && !speakable(text)) return null;
  return (
    <button className="tl-action" onClick={() => (on ? stopReading() : read(id, text))}>
      {on ? t.readStop : t.readAloud}
    </button>
  );
}

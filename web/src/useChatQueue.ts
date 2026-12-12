// The composer and its local waiting list own the selected files until Hermes takes them.
// A queue advertised by the gateway takes priority over releasing another local message.
import { useCallback, useRef, useState } from "./react";
import type { Pending } from "./attachments";
import { afterRelease, queueAction, readServerQueue, type SendOutcome, type ServerQueue } from "./chatFlow";
import type { Gateway } from "./gateway";
import type { ChatSession } from "./chatSession";
import { message } from "./util";

export interface Waiting {
  id: string;
  text: string;
  attachments: Pending[];
}

export function useChatQueue(
  gateway: Gateway, chatCall: (method: string, params: Record<string, unknown>) => Promise<unknown>,
  chatSession: ChatSession, openToken: { current: number }, setError: (error: string | null) => void,
) {
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<Pending[]>([]);
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [waitingHeld, setWaitingHeld] = useState(false);
  const [serverQueue, setServerQueue] = useState<ServerQueue>({ pending: [] });
  const queueRef = useRef(serverQueue);
  const [actingOnQueue, setActingOnQueue] = useState(false);
  const lostInput = serverQueue.pending.find((input) => input.status === "unknown");
  const nextId = useRef(0);

  const applyQueue = useCallback((value: Record<string, unknown>, reset = false) => {
    if (!gateway.sessionAuthority) return;
    const next = readServerQueue(reset ? { pending: [] } : queueRef.current, value);
    queueRef.current = next;
    setServerQueue(next);
  }, [gateway]);

  const resetQueue = useCallback(() => {
    setWaiting([]);
    setWaitingHeld(false);
    queueRef.current = { pending: [] };
    setServerQueue(queueRef.current);
    setActingOnQueue(false);
  }, []);

  /**
   * Puts a message that did not go back in the composer, text and files together: into an empty
   * composer as it was, else its text below the draft and its files after the pending ones. Never
   * one half alone, which would pair old files with an unrelated draft or drop them.
   */
  const giveBack = useCallback((text: string, attachments: Pending[]) => {
    if (text) setDraft((current) => (current.trim() ? `${current}\n${text}` : text));
    if (attachments.length) setPending((current) => [...current, ...attachments]);
  }, []);

  const queueLocal = useCallback((text: string, attachments: Pending[]) => {
    const id = "wx" + nextId.current++;
    setWaiting((list) => [...list, { id, text, attachments }]);
  }, []);

  // A refusal puts the message back in front. A lost reply is decided by recovery.
  const sendNext = useCallback((send: (text: string, files: Pending[]) => Promise<SendOutcome>) => {
    const [head, ...rest] = waiting;
    if (!head) return;
    const token = openToken.current;
    setWaiting(rest);
    send(head.text, head.attachments).then((outcome) => {
      if (token !== openToken.current) return;
      const { requeue, hold } = afterRelease(outcome);
      if (requeue) setWaiting((list) => [head, ...list]);
      if (hold) setWaitingHeld(true);
    });
  }, [openToken, waiting]);

  const removeWaiting = useCallback((id: string) => setWaiting((list) => list.filter((w) => w.id !== id)), []);
  const editWaiting = useCallback(
    (id: string) => {
      const item = waiting.find((w) => w.id === id);
      if (!item) return;
      setWaiting((list) => list.filter((w) => w.id !== id));
      setDraft((current) => (current ? `${current}\n${item.text}` : item.text));
      setPending((current) => [...current, ...item.attachments]);
    },
    [waiting],
  );
  const releaseWaiting = useCallback(() => setWaitingHeld(false), []);
  const actOnQueue = useCallback(async (input?: typeof lostInput) => {
    const id = chatSession.runtimeId;
    if (!id || gateway.state !== "open") return;
    const token = openToken.current;
    const { method, params } = queueAction(id, input);
    setActingOnQueue(true);
    setError(null);
    try {
      await chatCall(method, params);
    } catch (e) {
      if (token === openToken.current) setError(message(e));
    } finally {
      if (token === openToken.current) setActingOnQueue(false);
    }
  }, [chatCall, chatSession, gateway, openToken, setError]);

  return {
    draft, setDraft, pending, setPending, giveBack, waiting, waitingHeld, sendNext, queueLocal,
    removeWaiting, editWaiting, releaseWaiting, queueRef, serverQueue, applyQueue, resetQueue,
    lostInput, actingOnQueue, actOnQueue,
  };
}

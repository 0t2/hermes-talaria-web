// The gateway queue belongs to the current runtime. Local drafts and waiting
// messages stay with their chat in useDrafts and Outboxes across switches.
import { useCallback, useRef, useState } from "./react";
import { admittedSubmissions, queueAction, readServerQueue, type PendingInput, type ServerQueue } from "./chatFlow";
import type { Outbox, QueuedPhotos } from "./outboxes";
import type { Gateway } from "./gateway";
import type { ChatSession } from "./chatSession";
import { t } from "./strings";
import { message, uuid } from "./util";

export function useChatQueue(
  gateway: Gateway, chatCall: (method: string, params: Record<string, unknown>) => Promise<unknown>,
  chatSession: ChatSession, storedId: { current: string | null }, openToken: { current: number }, setError: (error: string | null) => void,
  restore: (text: string, images?: QueuedPhotos["images"]) => void, currentBox: () => Outbox,
) {
  const admitted = useRef(new Set<string>());
  const [serverQueue, setServerQueue] = useState<ServerQueue>({ pending: [] });
  const queueRef = useRef(serverQueue);
  const [actingOnQueue, setActingOnQueue] = useState(false);
  const lostInput = serverQueue.pending.find((input) => input.status === "unknown");
  const applyQueue = useCallback((value: Record<string, unknown>, reset = false) => {
    if (!gateway.sessionAuthority) return;
    // A resume may be followed by a newer, empty session.info before the history read finishes.
    for (const id of admittedSubmissions(value)) admitted.current.add(id);
    const next = readServerQueue(reset ? { pending: [] } : queueRef.current, value);
    if (Array.isArray(value.pending)) {
      const photos = currentBox().photos;
      const visible = new Set(next.pending.map(row => row.inputId));
      for (const [id, entry] of photos) {
        // Other queue snapshots can arrive while a photo is still uploading.
        if (visible.has(id)) entry.submitted = true;
        else if (entry.submitted) photos.delete(id);
      }
    }
    queueRef.current = next;
    setServerQueue(next);
  }, [gateway, currentBox]);

  const resetQueue = useCallback(() => {
    admitted.current.clear();
    replacement.current = null;
    queueRef.current = { pending: [] };
    setServerQueue(queueRef.current);
    setActingOnQueue(false);
  }, []);

  const replacement = useRef<{ id: string; text: string; submission_id: string } | null>(null);
  const actOnQueue = useCallback(async (input?: PendingInput, change?: { text: string } | "steer") => {
    const id = chatSession.runtimeId;
    if (!id || gateway.state !== "open" || actingOnQueue) return;
    const token = openToken.current;
    setActingOnQueue(true);
    setError(null);
    try {
      if (input?.status !== "queued") {
        const { method, params } = queueAction(id, input);
        await chatCall(method, params);
        return;
      }
      const target = { session_id: id, admission_id: input.id };
      const current = () => openToken.current === token && chatSession.runtimeId === id &&
        queueRef.current.pending.some(row => row.id === input.id && row.status === "queued");
      if (!current()) throw Error(t.historyChanged);
      if (change === "steer") {
        const blocked = () => queueRef.current.held || queueRef.current.pending.some(row => row.status === "unknown");
        if (!input.text.trim() || blocked() || (input.inputId && currentBox().photos.has(input.inputId))) return;
        if (!input.steerable) {
          // Recheck only this admission. A queue update may arrive while the snapshot is in flight.
          const before = queueRef.current;
          const generation = chatSession.generation;
          const snapshot = await chatCall("session.resume", {
            session_id: storedId.current || id, omit_messages: true,
          }) as Record<string, unknown>;
          if (token !== openToken.current || chatSession.runtimeId !== id) return;
          chatSession.sawResume(snapshot);
          if (!current() || blocked() || snapshot.session_id !== id || snapshot.running !== true ||
              chatSession.generation !== generation ||
              (typeof snapshot.execution_generation === "number" && generation && snapshot.execution_generation !== generation))
            throw Error(t.historyChanged);
          const queue = readServerQueue({ pending: [] }, snapshot);
          const refreshed = queue.pending.find(row => row.id === input.id);
          if (queue.held || queue.pending.some(row => row.status === "unknown") || refreshed?.status !== "queued" ||
              refreshed.text !== input.text) throw Error(t.historyChanged);
          if (queueRef.current === before && refreshed.steerable === false) {
            // Keep other admissions intact. Only this row was checked for identity and text.
            queueRef.current = { ...before, pending: before.pending.map(row =>
              row === input ? { ...input, steerable: false } : row) };
            setServerQueue(queueRef.current);
          }
          const latest = queueRef.current.pending.find(row => row.id === input.id);
          if (!refreshed.steerable || (queueRef.current !== before && (latest?.status !== "queued" || !latest.steerable)))
            throw Error(t.steerUnavailable);
        }
        // Only the gateway can atomically move an admission into the running turn.
        const receipt = await chatCall("prompt.steer_queued", target) as { status?: string; admission_id?: string };
        if (token !== openToken.current || chatSession.runtimeId !== id) return;
        if (receipt?.status !== "started" || receipt.admission_id !== input.id) throw Error(t.historyChanged);
        return true;
      } else if (!change) {
        // prompt.cancel would interrupt a started admission. Never send it for a stale row.
        const images = input.inputId ? currentBox().photos.get(input.inputId)?.images : undefined;
        const receipt = await chatCall("prompt.receipt", target) as { status?: string };
        if (receipt.status !== "queued" || !current()) throw Error(t.historyChanged);
        await chatCall("prompt.cancel", target);
        // The queue update can arrive before this acknowledgement. Restore to the
        // draft bound at click time, even if the user has switched conversations.
        restore(input.text, images);
      } else {
        const { text } = change;
        if (!input.editable || !text.trim() || text === input.text) return;
        const previous = replacement.current;
        const submission_id = previous?.id === input.id && previous.text === text ? previous.submission_id : uuid();
        replacement.current = { id: input.id, text, submission_id };
        await chatCall("prompt.replace_queued", { ...target, text, submission_id });
        if (token === openToken.current) replacement.current = null;
      }
      // The gateway publishes the entire pending list, including the replacement's new id.

    } catch (e) {
      if (token === openToken.current) setError(message(e));
    } finally {
      if (token === openToken.current) setActingOnQueue(false);
    }
  }, [actingOnQueue, chatCall, chatSession, gateway, openToken, setError, restore, currentBox, storedId]);

  return { admitted, queueRef, serverQueue, applyQueue, resetQueue, lostInput, actingOnQueue, actOnQueue };
}

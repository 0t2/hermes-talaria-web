// The gateway queue belongs to the current runtime. Local drafts and waiting
// messages stay with their chat in useDrafts and Outboxes across switches.
import { useCallback, useRef, useState } from "./react";
import { admittedSubmissions, queueAction, readServerQueue, type PendingInput, type ServerQueue } from "./chatFlow";
import type { Gateway } from "./gateway";
import type { ChatSession } from "./chatSession";
import { t } from "./strings";
import { message, uuid } from "./util";

export function useChatQueue(
  gateway: Gateway, chatCall: (method: string, params: Record<string, unknown>) => Promise<unknown>,
  chatSession: ChatSession, openToken: { current: number }, setError: (error: string | null) => void,
  restoreText: (text: string) => void,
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
    queueRef.current = next;
    setServerQueue(next);
  }, [gateway]);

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
        if (!input.steerable || queueRef.current.held) return;
        // Only the gateway can atomically move an admission into the running turn.
        const receipt = await chatCall("prompt.steer_queued", target) as { status?: string; admission_id?: string };
        if (token !== openToken.current || chatSession.runtimeId !== id) return;
        if (receipt?.status !== "started" || receipt.admission_id !== input.id) throw Error(t.historyChanged);
        return true;
      } else if (!change) {
        // prompt.cancel would interrupt a started admission. Never send it for a stale row.
        const receipt = await chatCall("prompt.receipt", target) as { status?: string };
        if (receipt.status !== "queued" || !current()) throw Error(t.historyChanged);
        await chatCall("prompt.cancel", target);
        // The queue update can arrive before this acknowledgement. Restore to the
        // draft bound at click time, even if the user has switched conversations.
        restoreText(input.text);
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
  }, [actingOnQueue, chatCall, chatSession, gateway, openToken, setError, restoreText]);

  return { admitted, queueRef, serverQueue, applyQueue, resetQueue, lostInput, actingOnQueue, actOnQueue };
}

// The gateway queue belongs to the current runtime. Local drafts and waiting
// messages stay with their chat in useDrafts and Outboxes across switches.
import { useCallback, useRef, useState } from "./react";
import { admittedSubmissions, queueAction, readServerQueue, type ServerQueue } from "./chatFlow";
import type { Gateway } from "./gateway";
import type { ChatSession } from "./chatSession";
import { message } from "./util";

export function useChatQueue(
  gateway: Gateway, chatCall: (method: string, params: Record<string, unknown>) => Promise<unknown>,
  chatSession: ChatSession, openToken: { current: number }, setError: (error: string | null) => void,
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
    queueRef.current = { pending: [] };
    setServerQueue(queueRef.current);
    setActingOnQueue(false);
  }, []);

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

  return { admitted, queueRef, serverQueue, applyQueue, resetQueue, lostInput, actingOnQueue, actOnQueue };
}

// Cards waiting for the user's answer. A turn prompt is answered by prompt_id and generation,
// a direct server request by its request id on the socket that delivered it.
import { useCallback, useState } from "./react";
import { ConnectionLost, type Gateway, type ServerRequest } from "./gateway";
import { readOpenRequests } from "./chatFlow";
import type { ChatSession } from "./chatSession";
import { canAnswer } from "./credentials";
import { t } from "./strings";
import { message } from "./util";

const isString = (value: unknown): value is string => typeof value === "string";
const isNumber = (value: unknown): value is number => typeof value === "number";

/**
 * An approval or a question the gateway is waiting on, as the card for it reads one. It is answered
 * by its `prompt_id` for the turn (`generation`) that asked: never for another turn.
 */
export function promptRequest(payload: Record<string, any>, eventGeneration?: number): ServerRequest | null {
  const id = payload.prompt_id;
  const generation = isNumber(payload.execution_generation) ? payload.execution_generation : eventGeneration;
  if (!isString(id) || !id || !isNumber(generation)) return null;
  const choices = Array.isArray(payload.choices) ? payload.choices.filter(isString) : [];
  if (payload.kind === "approval") {
    return { id, method: "approval", params: { prompt_id: id, generation, command: payload.command, description: payload.description, choices } };
  }
  if (payload.kind === "clarify") {
    const question = { qid: id, question: isString(payload.question) ? payload.question : "", choices: choices.length ? choices : null, multi_select: payload.multi_select === true };
    return { id, method: "clarify", params: { prompt_id: id, generation, questions: [question] } };
  }
  return null;
}

export function resumeRequests(snapshot: { open_requests?: unknown; prompts?: unknown }): ServerRequest[] {
  const prompts = Array.isArray(snapshot.prompts) ? snapshot.prompts : [];
  const asked = prompts.map((row) => promptRequest(row ?? {})).filter((r): r is ServerRequest => !!r);
  return [...readOpenRequests(snapshot.open_requests), ...asked];
}

export function useChatPrompts(
  gateway: Gateway, chatCall: (method: string, params: Record<string, unknown>) => Promise<unknown>,
  chatSession: ChatSession, openToken: { current: number }, setError: (message: string) => void,
  trackAnswer: (work: Promise<unknown>) => void,
) {
  const [requests, setRequests] = useState<ServerRequest[]>([]);
  const removeRequest = useCallback((id: string) => setRequests((list) => list.filter((r) => r.id !== id)), []);

  /** An answer that never left: the card comes back, so the request is not left waiting with no way to answer it. */
  const keepRequest = useCallback((request: ServerRequest, token = openToken.current) => {
    // Another chat is open now: the card is not its.
    if (token !== openToken.current) return;
    setRequests((list) => (list.some((r) => r.id === request.id) ? list : [...list, request]));
    setError(t.answerNotSent);
  }, [openToken, setError]);

  /** After a call that answers a prompt failed: only a lost connection means the answer may not have arrived. */
  const answerFailed = useCallback(
    (request: ServerRequest, e: unknown, token: number) => {
      if (e instanceof ConnectionLost) keepRequest(request, token);
      else if (token === openToken.current) setError(message(e));
    },
    [keepRequest, openToken, setError],
  );

  const answerApproval = useCallback(
    (request: ServerRequest, choice: string) => {
      const token = openToken.current;
      removeRequest(request.id);
      if (isString(request.params.prompt_id)) {
        trackAnswer(chatCall("approval.respond", {
          session_id: chatSession.runtimeId,
          prompt_id: request.params.prompt_id,
          execution_generation: request.params.generation,
          choice,
        }).catch((e) => answerFailed(request, e, token)));
        return;
      }
      const respond = () => {
        if (!gateway.respond(request.id, { choice })) keepRequest(request, token);
      };
      const queueId = request.params.request_id;
      if (isString(queueId) && queueId && chatSession.runtimeId) {
        trackAnswer(gateway.call("approval.respond", { session_id: chatSession.runtimeId, request_id: queueId, choice }).catch(respond));
      } else {
        respond();
      }
    },
    [answerFailed, trackAnswer, chatCall, chatSession, gateway, keepRequest, openToken, removeRequest],
  );

  const answerClarify = useCallback(
    (request: ServerRequest, answers: Record<string, string | null> | null) => {
      const token = openToken.current;
      removeRequest(request.id);
      if (isString(request.params.prompt_id)) {
        // One question per prompt; no answer (or a cancel) is the empty answer, which lets the agent go on.
        trackAnswer(chatCall("clarify.respond", {
          session_id: chatSession.runtimeId,
          prompt_id: request.params.prompt_id,
          execution_generation: request.params.generation,
          answer: answers?.[request.params.prompt_id] ?? "",
        }).catch((e) => answerFailed(request, e, token)));
        return;
      }
      if (!gateway.respond(request.id, answers ? { answers, outcome: "submitted" } : { outcome: "cancelled" })) keepRequest(request);
    },
    [answerFailed, trackAnswer, chatCall, chatSession, gateway, keepRequest, openToken, removeRequest],
  );

  /** A key the agent asked for. An empty value declines. The value is sent once and never kept. */
  const answerSecret = useCallback(
    (request: ServerRequest, value: string) => {
      if (!canAnswer(request, chatSession.runtimeId, requests)) return;
      removeRequest(request.id);
      if (!gateway.respond(request.id, { value })) keepRequest(request);
    },
    [gateway, keepRequest, removeRequest, chatSession, requests],
  );

  /** Declines a request Talaria does not answer, so the agent stops waiting for it. */
  const skipRequest = useCallback(
    (request: ServerRequest) => {
      removeRequest(request.id);
      if (!gateway.respondError(request.id, -32000, "skipped in Talaria")) keepRequest(request);
    },
    [gateway, keepRequest, removeRequest],
  );

  return { requests, setRequests, removeRequest, answerApproval, answerClarify, answerSecret, skipRequest };
}

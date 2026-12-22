// The live part of a reply, built from socket events and laid over the stored transcript until
// the turn is written. Rules: hermes-talaria docs/api/02-chat-streaming.md, chat/LiveTranscript.kt.
import { toolPreviews } from "./chatPreview";
import type { GatewayEvent } from "./gateway";
import type { AssistantItem, Item, SubagentItem, ToolItem, UserItem } from "./transcript";
import { summarizeArgs, toolFailed, toolResult } from "./transcript";
import { readSurface } from "./problemText";
import { t } from "./strings";
import { prettyJson } from "./util";

/** Only the subscribed chat has tool and text events. Never expose tool arguments in the sidebar. */
export function replyPhase(items: Item[], waiting: boolean) {
  if (waiting) return t.phaseWaiting;
  if (items.some(item => item.kind === "tool" && item.running)) return t.phaseTool;
  const last = items.at(-1);
  return last?.kind === "assistant" && last.streaming && last.text ? t.phaseWriting : t.phaseThinking;
}

export interface Todo {
  id: string;
  content: string;
  status: "pending" | "in_progress" | "completed" | "cancelled" | string;
}

export interface ReplyPrefix {
  piece: string;
  text: string;
}

export interface LiveState {
  /** Reuse only if the next delta confirms this exact turn and segment. */
  prefix?: ReplyPrefix;
  items: Item[];
  /** Characters received per `turn:segment`, for the delta offset rule. */
  received: Record<string, number>;
  /** `turn:segment` pairs an interim message sealed; their late chunks are dropped. */
  sealed: string[];
  status?: string;
  todos: Todo[];
  todoRevision: number;
  /**
   * The items of replies that ended (`message.complete` or `error`), by key: everything the overlay
   * held then except a bubble still waiting for its own reply. The rows hold them once read again,
   * so the next settle takes them away (chatFlow.ts `settleLive`), and nothing that came after.
   */
  ended: string[];
}

export const emptyLive = (): LiveState => ({ items: [], received: {}, sealed: [], todos: [], todoRevision: -1, ended: [] });

/** The overlay with the reply that just ended marked as ended. */
function endTurn(state: LiveState): LiveState {
  const done = new Set(state.ended);
  for (const item of state.items) if (!(item.kind === "user" && item.tag === "queued")) done.add(item.key);
  return { ...state, ended: [...done], prefix: undefined };
}

let counter = 0;
const nextKey = (prefix: string) => `${prefix}${counter++}`;

const str = (value: unknown) => (typeof value === "string" ? value : undefined);
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);

function streamingIndex(items: Item[]): number {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (item.kind === "assistant" && item.streaming) return i;
  }
  return -1;
}

function sealStreaming(items: Item[]): Item[] {
  return items
    .map((item) => (item.kind === "assistant" && item.streaming ? { ...item, streaming: false } : item))
    .filter((item) => !(item.kind === "assistant" && !item.text && !item.reasoning));
}

export function addLocalUser(state: LiveState, item: UserItem): LiveState {
  return { ...state, items: [...state.items, item] };
}

export function addItem(state: LiveState, item: Item): LiveState {
  return { ...state, items: [...state.items, item] };
}

/**
 * Events that only add text to the streaming bubble or the status line. They come many times a
 * second, so the chat gathers them and draws once a frame; any other event is drawn at once.
 */
export const BATCHED_EVENTS = new Set(["message.delta", "reasoning.delta", "thinking.delta"]);

/** Applies events in the order they came, as one update. */
export function applyEvents(state: LiveState, events: readonly GatewayEvent[]): LiveState {
  let next = state;
  for (const event of events) next = applyEvent(next, event);
  return next;
}

export function applyEvent(state: LiveState, event: GatewayEvent): LiveState {
  const p = (event.payload ?? {}) as Record<string, unknown>;
  switch (event.type) {
    case "message.start": {
      // Queued prompts are released as ordinary messages when the next reply begins.
      const items = sealStreaming(state.items).map((item) =>
        item.kind === "user" && item.tag === "queued" ? { ...item, tag: undefined } : item,
      );
      return { ...state, items, status: undefined, prefix: undefined };
    }

    case "message.delta": {
      let text = str(p.text) ?? "";
      if (!text) return state;
      const segmentKey = `${str(p.turn_id) ?? ""}:${num(p.segment) ?? 0}`;
      if (state.sealed.includes(segmentKey)) return state;
      const piece = typeof p.turn_id === "string" && p.turn_id && Number.isSafeInteger(p.segment) ? segmentKey : undefined;
      const offset = num(p.offset);
      const index = streamingIndex(state.items);
      const current = index >= 0 ? (state.items[index] as AssistantItem) : undefined;
      const continuing = current && index === state.items.length - 1 && (!current.text || !current.piece || !piece || current.piece === piece);
      const prefix = piece && state.prefix?.piece === piece && offset && offset > 0 ? state.prefix.text : "";
      const held = prefix.length || (state.received[segmentKey] ?? 0);
      const gap = offset !== undefined && offset > held;
      if (offset !== undefined && offset < held) {
        const overlap = held - offset;
        if (overlap >= text.length && !prefix) return state;
        text = text.slice(overlap);
      }
      // Offsets count UTF-16 units from the actual beginning, even when we joined late.
      const received = { ...state.received, [segmentKey]: (gap ? offset : held) + text.length };
      const previous = prefix || (continuing ? current.text : "");
      const body = previous + (gap && previous ? "\n\n[…]\n\n" : "") + text;
      const fields = { text: body, piece, incomplete: gap || (continuing && current.incomplete) || undefined };
      const items = state.items.slice();
      if (continuing) {
        items[index] = { ...current, ...fields };
      } else {
        const sealed = index >= 0 ? sealStreaming(items) : items;
        sealed.push({ kind: "assistant", key: nextKey("l"), streaming: true, ...fields });
        return { ...state, items: sealed, received, status: undefined, prefix: undefined };
      }
      return { ...state, items, received, status: undefined, prefix: undefined };
    }

    case "message.interim": {
      const segmentKey = `${str(p.turn_id) ?? ""}:${num(p.segment) ?? 0}`;
      if (state.sealed.includes(segmentKey)) return state;
      const text = str(p.text) ?? "";
      let items = state.items.slice();
      const index = streamingIndex(items);
      if (p.already_streamed === true && index >= 0) {
        if (text) items[index] = { ...(items[index] as AssistantItem), text, incomplete: false };
        items = sealStreaming(items);
      } else {
        items = sealStreaming(items);
        if (text) items.push({ kind: "assistant", key: nextKey("l"), text });
      }
      return { ...state, items, sealed: [...state.sealed, segmentKey] };
    }

    case "reasoning.delta":
    case "reasoning.available": {
      const text = str(p.text) ?? "";
      if (!text) return state;
      const items = state.items.slice();
      const index = streamingIndex(items);
      const current = index >= 0 ? (items[index] as AssistantItem) : undefined;
      if (current && !current.text && index === items.length - 1) {
        items[index] = { ...current, reasoning: (current.reasoning ?? "") + text };
        return { ...state, items };
      }
      const sealed = sealStreaming(items);
      sealed.push({ kind: "assistant", key: nextKey("l"), text: "", reasoning: text, streaming: true });
      return { ...state, items: sealed };
    }

    case "thinking.delta":
      return { ...state, status: str(p.text) || state.status };

    case "tool.generating":
      return { ...state, status: `${t.preparing} ${str(p.name) ?? ""}`.trim() };

    case "tool.start": {
      const id = str(p.tool_id);
      if (!id) return state;
      const labels = Array.isArray(p.labels) ? (p.labels as { text?: string }[]) : [];
      const card: ToolItem = {
        kind: "tool",
        key: `t${id}`,
        callId: id,
        name: str(p.name) ?? "tool",
        label: labels[0]?.text,
        summary: str(p.context) ?? str(p.preview) ?? summarizeArgs(p.args),
        args: p.args !== undefined ? prettyJson(p.args) : str(p.args_text),
        running: true,
      };
      const previews = toolPreviews(card.name, p.args ?? p.args_text);
      if (previews) card.previews = previews;
      const items = sealStreaming(state.items).filter((item) => item.key !== card.key);
      items.push(card);
      return { ...state, items, status: undefined };
    }

    case "tool.progress": {
      const id = str(p.tool_id);
      const text = str(p.message) ?? (num(p.percent) !== undefined ? `${Math.round(num(p.percent)!)}%` : undefined);
      const items = state.items.map((item) =>
        item.kind === "tool" && item.callId === id ? { ...item, progress: text } : item,
      );
      return { ...state, items, status: text ? `${str(p.name) ?? ""} ${text}`.trim() : state.status };
    }

    case "tool.complete": {
      const id = str(p.tool_id);
      if (!id) return state;
      const resultText = p.result !== undefined && p.result !== null ? prettyJson(p.result) : str(p.result_text) ?? str(p.summary);
      // Hermes says so in `is_error`; a server that does not is judged by the same rule as stored rows.
      const failed = p.is_error === true || toolFailed(str(p.name), p.result);
      const update = (card: ToolItem): ToolItem => ({
        ...card,
        name: str(p.name) ?? card.name,
        args: card.args ?? (p.args !== undefined ? prettyJson(p.args) : undefined),
        previews: card.previews ?? toolPreviews(str(p.name) ?? card.name, p.args),
        result: resultText ? toolResult(str(p.name) ?? card.name, resultText) : card.result,
        duration: num(p.duration_s),
        diff: str(p.inline_diff),
        running: false,
        failed,
        progress: undefined,
      });
      let found = false;
      let items = state.items.map((item) => {
        if (item.kind === "tool" && item.callId === id) {
          found = true;
          return update(item);
        }
        return item;
      });
      if (!found) {
        items = sealStreaming(items);
        items.push(update({ kind: "tool", key: `t${id}`, callId: id, name: str(p.name) ?? "tool" }));
      }
      let next: LiveState = { ...state, items };
      if (Array.isArray(p.todos)) next = applyTodos(next, p.todos, num(p.revision));
      return next;
    }

    case "todo.updated":
      return Array.isArray(p.todos) ? applyTodos(state, p.todos, num(p.revision)) : state;

    case "status.update": {
      const kind = str(p.kind);
      const text = str(p.text);
      if (kind === "status" && text === "ready") return { ...state, status: undefined };
      if (kind === "compressing") return { ...state, status: t.compressing };
      if (kind === "compacting" || kind === "compacted" || kind === "status" || kind === "process") {
        return { ...state, status: text || state.status };
      }
      return state;
    }

    case "message.complete": {
      const status = str(p.status);
      const text = str(p.text) ?? "";
      const alreadyShown = p.response_previewed === true || p.response_reused === true;
      let items = state.items.slice();
      const index = streamingIndex(items);
      const tail = items[items.length - 1];
      if (text && tail?.kind === "assistant" && tail.failed && index < 0) {
        // The `error` event already drew a card for this turn: show the final words in it.
        items[items.length - 1] = { ...tail, text };
      } else if (text && !alreadyShown) {
        if (index >= 0) {
          items[index] = { ...(items[index] as AssistantItem), text, incomplete: false };
        } else {
          const last = [...items].reverse().find((item) => item.kind === "assistant") as AssistantItem | undefined;
          if (last?.text !== text) items.push({ kind: "assistant", key: nextKey("l"), text });
        }
      }
      items = sealStreaming(items);
      if (status === "error") {
        const message = str(p.error) ?? t.failed;
        const surface = readSurface(p);
        const extra = surface ? { surface } : {};
        const lastIndex = items.length - 1;
        const last = items[lastIndex];
        if (last?.kind === "assistant") items[lastIndex] = { ...last, failed: true, text: last.text || message, ...extra };
        else items.push({ kind: "assistant", key: nextKey("l"), text: message, failed: true, ...extra });
      }
      if (status === "interrupted") {
        if (!p.paused) items.push({ kind: "notice", key: nextKey("n"), text: t.interrupted });
        items = items.map((item) => (item.kind === "user" && item.tag === "queued" ? { ...item, tag: "dropped" } : item));
      }
      return endTurn({ ...state, items, status: undefined });
    }

    case "error": {
      const items = sealStreaming(state.items);
      const surface = readSurface(p);
      items.push({ kind: "assistant", key: nextKey("l"), text: str(p.message) ?? t.failed, failed: true, ...(surface ? { surface } : {}) });
      return endTurn({ ...state, items, status: undefined });
    }

    default:
      if (event.type.startsWith("subagent.")) return applySubagent(state, event.type.slice(9), p);
      return state;
  }
}

function applyTodos(state: LiveState, todos: unknown[], revision: number | undefined): LiveState {
  const rev = revision ?? state.todoRevision + 1;
  if (rev < state.todoRevision) return state;
  const list = todos
    .filter((todo): todo is Record<string, unknown> => !!todo && typeof todo === "object")
    .map((todo) => ({ id: String(todo.id ?? ""), content: String(todo.content ?? ""), status: String(todo.status ?? "pending") }));
  return { ...state, todos: list, todoRevision: rev };
}

export function setTodos(state: LiveState, todos: unknown): LiveState {
  if (!todos || typeof todos !== "object") return { ...state, todos: [], todoRevision: -1 };
  const value = todos as { todos?: unknown[]; revision?: number };
  return applyTodos({ ...state, todoRevision: -1 }, value.todos ?? [], value.revision ?? 0);
}

function applySubagent(state: LiveState, phase: string, p: Record<string, unknown>): LiveState {
  const goal = str(p.goal) ?? "";
  const id = str(p.subagent_id) ?? `${str(p.delegation_id) ?? goal}#${num(p.task_index) ?? 0}`;
  const key = `s${id}`;
  const existing = state.items.find((item) => item.key === key) as SubagentItem | undefined;
  // A finished card is never revived by a late event.
  if (existing && (existing.status === "completed" || existing.status === "failed") && phase !== "complete") return state;
  const status =
    str(p.status) ?? (phase === "spawn_requested" ? "queued" : phase === "complete" ? "completed" : "running");
  const card: SubagentItem = {
    kind: "subagent",
    key,
    goal: goal || existing?.goal || "",
    status,
    model: str(p.model) ?? existing?.model,
    lastTool: str(p.tool_name) ?? existing?.lastTool,
    summary: str(p.summary) ?? existing?.summary,
    toolCount: num(p.tool_count) ?? existing?.toolCount,
  };
  const items = existing
    ? state.items.map((item) => (item.key === key ? card : item))
    : [...sealStreaming(state.items), card];
  return { ...state, items };
}

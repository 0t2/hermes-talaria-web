// What the conversation view draws, built from stored rows (REST, authoritative) or live events.
// Row shapes and rules: hermes-talaria docs/api/03-sessions-files.md, chat/Transcript.kt.
import type { MessageRow, Reaction, ToolCall } from "./api";
import type { ErrorSurface } from "./problemText";
import { parseReport } from "./reports";
import { toolPreviews, type PreviewMark } from "./chatPreview";
import { clip, prettyJson } from "./util";

export interface Attachment {
  kind: "image" | "file" | "marker";
  /** A host path for `image`, the `@file:` reference for `file`, the marker text otherwise. */
  ref: string;
}

export type UserTag = "steered" | "redirected" | "queued" | "dropped";

export interface UserItem {
  kind: "user";
  key: string;
  text: string;
  attachments: Attachment[];
  tag?: UserTag;
  rowId?: number;
  time?: number;
}

export interface AssistantItem {
  kind: "assistant";
  key: string;
  text: string;
  reasoning?: string;
  failed?: boolean;
  /** How Hermes classified a failure seen live; stored rows carry none. */
  surface?: ErrorSurface;
  streaming?: boolean;
  /** The gateway identifies each live piece by turn and segment. */
  piece?: string;
  incomplete?: boolean;
  rowId?: number;
  time?: number;
  reactions?: Reaction[];
}

// A multi-question result repeats the choices. Keep the JSON intact for longer
// answers without increasing the transcript budget of unrelated tools.
export function toolResult(name: string | null | undefined, text: string) {
  return clip(text, name === "clarify" ? 64000 : undefined);
}

export interface ToolItem {
  kind: "tool";
  key: string;
  callId: string;
  previews?: PreviewMark[];
  name: string;
  label?: string;
  summary?: string;
  args?: string;
  result?: string;
  running?: boolean;
  failed?: boolean;
  duration?: number;
  diff?: string;
  progress?: string;
  time?: number;
}

export interface NoticeItem {
  kind: "notice";
  background?: { source: "process" | "delegation" | "internal"; exitCode?: number };
  key: string;
  text: string;
  time?: number;
}

/** A slash command's answer. Local to this page: never stored, not part of the conversation. */
export interface OutputItem {
  kind: "output";
  key: string;
  command: string;
  text: string;
  warning?: string;
}

export interface SubagentItem {
  kind: "subagent";
  key: string;
  goal: string;
  status: "queued" | "running" | "completed" | "failed" | string;
  model?: string;
  lastTool?: string;
  summary?: string;
  toolCount?: number;
}

/** A scheduled job's report delivered into this chat. */
export interface ReportItem {
  kind: "report";
  key: string;
  job: string;
  body: string;
  time?: number;
}

export type Item = UserItem | AssistantItem | ToolItem | NoticeItem | OutputItem | SubagentItem | ReportItem;

/** Text of a stored `content`: a string, or the text parts of a multi-part message. */
/**
 * Whether a tool's result says the call failed, by Hermes's own rule (`agent/display.py`
 * `_detect_tool_failure`): a terminal command failed when it exited with a code other than 0 (a
 * stopped one exits with 130); another tool when its result object says `success: false` with an
 * `error` or `message`, carries a non-empty `error`, or has a `user_summary` (a denied approval).
 * Anything that is not a JSON object did not fail.
 */
export function toolFailed(name: string | undefined, result: unknown): boolean {
  let data: unknown = result;
  if (typeof result === "string") {
    try {
      data = JSON.parse(result);
    } catch {
      return false;
    }
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  const fields = data as Record<string, unknown>;
  if (fields.user_summary) return true;
  if (name === "terminal") return typeof fields.exit_code === "number" && fields.exit_code !== 0;
  const error = fields.error || fields.message;
  return !!error && (fields.success === false || "error" in fields);
}

export function contentText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object") {
          const p = part as Record<string, unknown>;
          if (typeof p.text === "string") return p.text;
          if (p.type === "image_url" || p.type === "image" || p.type === "input_image") return "[image]";
        }
        return "";
      })
      .filter(Boolean)
      .join("\n");
  }
  if (content && typeof content === "object") {
    const text = (content as Record<string, unknown>).text;
    if (typeof text === "string") return text;
  }
  return "";
}

const NOTICE_KINDS = new Set([
  "model_switch",
  "personality_switch",
  "auto_continue",
  "async_delegation_complete",
  "process_complete",
  "internal_notification",
]);
/** Only Hermes-labelled wake-ups qualify. Never infer success from a command or its output. */
function backgroundNotice(kind: string, text: string): NoticeItem["background"] {
  if (kind === "async_delegation_complete") return { source: "delegation" };
  if (kind !== "process_complete" && kind !== "internal_notification") return;
  const header = text.slice(0, 512).split(/[\r\n]/, 1)[0];
  if (!/^\[IMPORTANT: Background process\s/i.test(header)) {
    return { source: kind === "process_complete" ? "process" : "internal" };
  }
  const code = /\(exit code (-?\d{1,10})\)/i.exec(header);
  return code ? { source: "process", exitCode: Number(code[1]) } : { source: "process" };
}

const FAILED_KINDS = new Set(["failed_turn", "content_refused"]);
const FAILED_FINISH = new Set(["error", "agent_error", "content_filter"]);
export const failedReply = (row?: MessageRow) => row?.role === "assistant" &&
  (FAILED_KINDS.has(row.display_kind ?? "") || FAILED_FINISH.has(row.finish_reason ?? ""));

const ATTACHMENT_LINE =
  /^(?:@image:\s*(.+)|@file:\s*(.+)|\[Image attached at:\s*(.+)\]|(\[image\]|\[screenshot\]|\[audio\]))$/i;
const CONTEXT_MARK = "--- Attached Context ---";
const CONTEXT_REF = /@(file|folder|url|git):|@diff\b|@staged\b/;

const unquote = (value: string) => value.trim().replace(/^[`'"]|[`'"]$/g, "");

/** Splits the attachment lines and the server's pasted file context out of a user message. */
export function parseUserText(raw: string): { text: string; attachments: Attachment[] } {
  let body = raw;
  const mark = body.indexOf(CONTEXT_MARK);
  if (mark >= 0 && CONTEXT_REF.test(body.slice(0, mark))) {
    // Picture lines are written after the pasted file context, past its last code fence.
    const context = body.slice(mark);
    const lastFence = context.lastIndexOf("```");
    const tail = lastFence >= 0 ? context.slice(lastFence + 3) : "";
    const pictures = tail.split("\n").filter((line) => ATTACHMENT_LINE.test(line.trim()));
    body = [body.slice(0, mark), ...pictures].join("\n");
  }
  const attachments: Attachment[] = [];
  const kept: string[] = [];
  for (const line of body.split("\n")) {
    const match = ATTACHMENT_LINE.exec(line.trim());
    if (!match) {
      kept.push(line);
      continue;
    }
    if (match[1] || match[3]) attachments.push({ kind: "image", ref: unquote(match[1] ?? match[3]) });
    else if (match[2]) attachments.push({ kind: "file", ref: unquote(match[2]) });
    // A stored picture produces both an `@image:` line and a `[screenshot]` marker: keep one.
    else if (!attachments.some((a) => a.kind === "image")) attachments.push({ kind: "marker", ref: match[4] });
  }
  // Inline `@file:` references the composer added to the text are attachments too.
  let text = kept.join("\n");
  text = text.replace(/(^|\s)@file:`([^`]+)`/g, (_all, lead: string, ref: string) => {
    attachments.push({ kind: "file", ref });
    return lead;
  });
  return { text: text.trim(), attachments };
}

const SUMMARY_KEYS = ["command", "query", "url", "path", "file_path", "pattern", "prompt", "code", "name"];

export function summarizeArgs(args: unknown): string | undefined {
  if (!args || typeof args !== "object") return undefined;
  const record = args as Record<string, unknown>;
  for (const key of SUMMARY_KEYS) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim().split("\n")[0].slice(0, 160);
  }
  return undefined;
}

function parseArgs(call: ToolCall): unknown {
  const raw = call.function?.arguments;
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function reasoningOf(row: MessageRow): string | undefined {
  const value = row.display_reasoning ?? row.reasoning ?? row.reasoning_content;
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/** Stored rows (any order, possibly from several pages) to items, oldest first. */
export function buildTranscript(rows: MessageRow[]): Item[] {
  const sorted = [...rows].sort((a, b) => a.id - b.id);
  const items: Item[] = [];
  const cards = new Map<string, ToolItem>();
  for (const row of sorted) {
    if (row.display_kind === "hidden") continue;
    const notification = row.role === "user" && row.display_kind === "internal_notification";
    if (notification && row.display_metadata?.notification_category === "diagnostic") continue;
    const display = notification ? row.display_metadata?.display_text : undefined;
    const text = row.display_content ?? (typeof display === "string" ? display : contentText(row.content));
    const time = row.timestamp;
    if (row.role === "user" || row.role === "system") {
      const report = parseReport(text.trim());
      if (report) {
        items.push({ kind: "report", key: `m${row.id}`, job: report.job, body: report.body, time });
        continue;
      }
    }
    if (row.role === "system") continue;

    if (row.role === "user") {
      if (row.display_kind && NOTICE_KINDS.has(row.display_kind)) {
        const body = text.trim();
        const background = backgroundNotice(row.display_kind, body);
        items.push({ kind: "notice", key: `m${row.id}`, text: body, time, ...(background && { background }) });
        continue;
      }
      const parsed = parseUserText(text);
      if (!parsed.text && parsed.attachments.length === 0) continue;
      items.push({
        kind: "user",
        key: `m${row.id}`,
        text: parsed.text,
        attachments: parsed.attachments,
        tag: row.display_kind === "steer" ? "steered" : undefined,
        rowId: row.id,
        time,
      });
      continue;
    }

    if (row.role === "assistant") {
      (row.display_commentary ?? []).forEach((comment, index) => {
        if (comment?.trim()) {
          items.push({ kind: "assistant", key: `m${row.id}c${index}`, text: comment.trim(), rowId: row.id, time });
        }
      });
      const failed = failedReply(row);
      const reasoning = reasoningOf(row);
      if (text.trim() || reasoning || failed) {
        items.push({
          kind: "assistant",
          key: `m${row.id}`,
          text: text.trim(),
          reasoning,
          failed,
          rowId: row.id,
          time,
          reactions: row.display_metadata?.reactions,
        });
      }
      for (const call of row.tool_calls ?? []) {
        const args = parseArgs(call);
        const card: ToolItem = {
          kind: "tool",
          key: `t${call.id}`,
          callId: call.id,
          name: call.function?.name ?? "tool",
          label: row.tool_call_labels?.[call.id]?.[0]?.text,
          summary: summarizeArgs(args),
          args: args === undefined ? undefined : prettyJson(args),
          time,
        };
        const previews = toolPreviews(card.name, args);
        if (previews) card.previews = previews.map(mark => ({ ...mark, rowId: row.id }));
        cards.set(call.id, card);
        items.push(card);
      }
      continue;
    }

    if (row.role === "tool") {
      const raw = contentText(row.content) || row.content;
      const card = row.tool_call_id ? cards.get(row.tool_call_id) : undefined;
      const result = toolResult(card?.name ?? row.tool_name, prettyJson(raw));
      if (card) {
        card.result = result;
        if (toolFailed(card.name, raw)) card.failed = true;
      } else {
        items.push({
          kind: "tool",
          key: `m${row.id}`,
          callId: row.tool_call_id ?? String(row.id),
          name: row.tool_name ?? "tool",
          result,
          ...(toolFailed(row.tool_name ?? undefined, raw) ? { failed: true } : {}),
          time,
        });
      }
    }
  }
  return items;
}

/** The rows a branch starts from: user and assistant text up to and including `upTo`. */
export function branchSeeds(rows: MessageRow[], upTo: number): { role: "user" | "assistant"; content: string }[] {
  return [...rows]
    .filter((row) => row.id <= upTo && (row.role === "user" || row.role === "assistant"))
    .filter((row) => row.display_kind !== "hidden" && !(row.display_kind && NOTICE_KINDS.has(row.display_kind)))
    .sort((a, b) => a.id - b.id)
    .map((row) => ({
      role: row.role as "user" | "assistant",
      content: ((row.display_content ?? contentText(row.content)) || "").trim(),
    }))
    .filter((seed) => seed.content);
}

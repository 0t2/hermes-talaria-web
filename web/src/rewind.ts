// Editing an earlier message: Hermes takes back one of your messages and everything after it, and
// its words come back to the message box. `session.mutate` with operation `rewind` and payload
// `{target_message_id}` (persistence/authority/runtime.py `Rewind`), fenced by the revision and turn
// read in the same `session.resume` that listed the turns. The same on Hermes 0.23.6 and 1.0.0.
// Android: chat/ChatRewind.kt and ui/transcript/MessageHistoryAction.kt.
import { RpcError } from "./gateway";
import { parseUserText, type Item } from "./transcript";

export interface RewindTurn {
  id: number;
  /** The words a rewind gives back, as the row's content and its projected text read; empty when it holds more than text. */
  texts: string[];
  submission?: string;
}

export interface RewindSnapshot {
  /** The runtime session the snapshot is of. */
  sessionId: string;
  revision: number;
  generation: number;
  turns: RewindTurn[];
}

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

/**
 * The words of a stored user message, when they are all it holds: text parts only, no pictures and
 * no attached files. Anything else is not replayed, so nothing it held is lost without a word.
 */
export function rewindableText(content: unknown): string | null {
  const parts = typeof content === "string" ? [content] : Array.isArray(content) ? content : null;
  if (!parts) return null;
  let text = "";
  for (const part of parts) {
    if (typeof part === "string") text += part;
    else if (isObject(part) && ["text", "input_text", "output_text"].includes(String(part.type)) && typeof part.text === "string") text += part.text;
    else return null;
  }
  if (text.split("\n").some((line) => line.trimStart().startsWith("data:"))) return null;
  const parsed = parseUserText(text);
  return parsed.attachments.length === 0 && parsed.text ? parsed.text : null;
}

function metadataOf(row: Record<string, unknown>): Record<string, unknown> | null {
  const raw = row.display_metadata;
  if (isObject(raw)) return raw;
  if (typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw);
    return isObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** The turns a rewind can name, from a `session.resume` that carried its messages. */
export function readRewindSnapshot(value: unknown): RewindSnapshot | null {
  if (!isObject(value) || typeof value.session_id !== "string") return null;
  if (typeof value.revision !== "number" || typeof value.execution_generation !== "number") return null;
  const turns: RewindTurn[] = [];
  for (const row of Array.isArray(value.messages) ? value.messages : []) {
    if (!isObject(row) || row.archived === true || row.role !== "user" || row._compressed_summary === true) continue;
    // A notice, a delivered report or a completion note is a user row the person did not type.
    if (row.display_kind && row.display_kind !== "steer") continue;
    const meta = metadataOf(row);
    if (Array.isArray(meta?.completion_note) || (typeof meta?.completion_admission === "string" && meta.completion_admission)) continue;
    if (typeof row.row_id !== "number") continue;
    const texts = [rewindableText(row.content), rewindableText(row.text)].filter((t): t is string => t !== null);
    turns.push({ id: row.row_id, texts, submission: typeof meta?.submission_id === "string" ? meta.submission_id : undefined });
  }
  return { sessionId: value.session_id, revision: value.revision, generation: value.execution_generation, turns };
}

/** Whether the snapshot still holds the message as it is shown, so the rewind takes back what was meant. */
export function rewindMatches(snapshot: RewindSnapshot, rowId: number, shown: string): boolean {
  const turn = snapshot.turns.find((t) => t.id === rowId);
  return !!turn && turn.texts.some((text) => text.trim() === shown.trim());
}

/** Only the exact submission that was interrupted, and only if it is still the last turn.
 * Its stored text can contain expanded file contents or a generated image prompt. */
export function interruptedRow(snapshot: RewindSnapshot, submission: string, generation: number | undefined): number | undefined {
  const last = snapshot.turns[snapshot.turns.length - 1];
  return snapshot.generation === generation && last?.submission === submission ? last.id : undefined;
}

/** What the chat must be for its messages to be edited: connected, and nothing running, waiting or held. */
export interface EditState {
  open: boolean;
  running: boolean;
  compressing: boolean;
  requests: number;
  waiting: number;
  queued: number;
}

export function editAllowed(state: EditState): boolean {
  return state.open && !state.running && !state.compressing && state.requests === 0 && state.waiting === 0 && state.queued === 0;
}

/** A stored message of text alone can be edited. One with pictures or files cannot: they would not come back. */
export function editable(item: Item): boolean {
  return item.kind === "user" && item.rowId !== undefined && item.attachments.length === 0 && !!item.text.trim();
}

/** How many of your messages a rewind to `rowId` takes back: that one and every later one. */
export function turnsFrom(items: Item[], rowId: number): number {
  return items.filter((item) => item.kind === "user" && item.rowId !== undefined && item.rowId >= rowId).length;
}

/** The message box after a rewind: the words above what was being written, as Android puts them. */
export function withRestoredTurn(text: string, draft: string): string {
  if (!draft || !text) return text || draft;
  return `${text}\n\n${draft}`;
}

/** The gateway's word for a refusal (`data.reason`, or a bare code as the message); undefined when it is not a refusal. */
export function reasonOf(error: unknown): string | undefined {
  if (!(error instanceof RpcError)) return undefined;
  const data = isObject(error.data) ? error.data : {};
  return typeof data.reason === "string" ? data.reason : /^[a-z_]+$/.test(error.message) ? error.message : "";
}

/** Why a rewind was refused, as the key of its sentence; null for an error shown as it came. */
export function rewindRefusal(error: unknown): "historyChanged" | "editCompacted" | "busyChat" | null {
  const reason = reasonOf(error);
  if (reason === undefined) return null;
  const detail = (error as RpcError).data && isObject((error as RpcError).data) ? ((error as RpcError).data as { detail?: unknown }).detail : undefined;
  if (typeof detail === "string" && detail.startsWith("compacted:")) return "editCompacted";
  if (reason === "session_busy" || reason === "unknown_execution") return "busyChat";
  if (reason === "revision_conflict" || reason === "stale_generation" || reason === "invalid_params") return "historyChanged";
  return null;
}

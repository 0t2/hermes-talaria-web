// Files, scheduled jobs and the Kanban board: REST routes the Hermes gateway serves.
// Shapes: hermes-talaria docs/api/03-sessions-files.md (Files) and 05-tasks-ops.md (cron, Kanban).
import { base64OfBytes, decodeText, languageOf, TEXT_PREVIEW_MAX, totalSize } from "./fileText";
import { MAX_HOST_BYTES } from "./attachments";
import { streamQuery } from "./media";
import { terminalBackend } from "./mgmt";
import { sdk, selectedProfile } from "./sdk";
import { saveBlob } from "./util";

function query(params: Record<string, string | number | boolean | undefined | null>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

// ---- Files ------------------------------------------------------------------------------------
// The Files tab works on the Hermes host's disk through `/api/files/*` alone, so that listing,
// reading, saving, uploading and deleting all name the same file. `/api/fs/*` follows the profile:
// for a bot whose terminal is an SSH machine it answers from that machine, where no route uploads,
// makes folders or deletes. It is left to the files a chat names (agentFiles.ts, the chat's file
// panel) and to where the tab starts.

export interface FileEntry {
  name: string;
  path: string;
  is_directory: boolean;
  size: number | null;
  mtime: number | null;
  mime_type: string | null;
  broken_link?: boolean;
}

export interface Folder {
  path: string;
  parent: string | null;
  entries: FileEntry[];
  root: string | null;
  locked_root: string | null;
  can_change_path: boolean;
}

export const listFolder = (path?: string) => sdk.fetchJSON<Folder>(`/api/files${query({ path })}`);

/** A folder the Files tab opens once, the next time it shows ("Show in folder"). */
export const FILES_OPEN = "talaria:files-open";

/** Where new chats and the Files tab start: the bot's `terminal.cwd`, else the host's home folder. */
export const defaultFolder = (profile?: string | null) =>
  sdk.fetchJSON<{ cwd: string }>(`/api/fs/default-cwd${query({ profile: profile ?? undefined })}`).then((r) => r.cwd);

export interface TextFile {
  /** The bytes read: the whole file unless `truncated`. */
  bytes: Uint8Array;
  binary: boolean;
  byteSize: number;
  language: string;
  mimeType: string;
  text: string;
  truncated: boolean;
  /** Whether an edit can be saved without changing the rest of the file (fileText.ts `decodeText`). */
  editable: boolean;
}

/**
 * For every read of a file's bytes. The download routes send a Last-Modified and no Cache-Control,
 * so a browser keeps an answer for a while by its own rule of thumb (longer the older the file is),
 * and would hand back what the file held before it was saved, here or by the agent: to the editor,
 * to its check that nobody changed the file meanwhile, and to a copy or a move.
 */
const UNCACHED: RequestInit = { cache: "no-store" };

export type ChatText = Omit<TextFile, "bytes" | "editable">;

/** Chat paths belong to the terminal for this profile and session. Hermes returns at most 512 KiB. */
export function readChatText(path: string, origin: { profile?: string; sessionId?: string }, signal?: AbortSignal) {
  const params = query({ path, profile: origin.profile, session_id: origin.sessionId });
  return sdk.fetchJSON<ChatText>(`/api/fs/read-text${params}`, { ...UNCACHED, signal });
}

/** The start of a file as text: all of it up to 512 KiB. `size` is the listing's, to ask for only that much of a longer one. */
export async function readText(path: string, size?: number | null): Promise<TextFile> {
  const part = typeof size === "number" && size > TEXT_PREVIEW_MAX;
  const response = await sdk.authedFetch(
    `/api/files/download${query({ path })}`,
    part ? { ...UNCACHED, headers: { Range: `bytes=0-${TEXT_PREVIEW_MAX - 1}` } } : UNCACHED,
  );
  if (!response.ok) throw await httpError(response);
  const all = new Uint8Array(await response.arrayBuffer());
  // A server that ignored the range sent everything: keep the part that is shown.
  const bytes = all.length > TEXT_PREVIEW_MAX ? all.slice(0, TEXT_PREVIEW_MAX) : all;
  const byteSize = totalSize(response.status === 206 ? response.headers.get("Content-Range") : null, all.length);
  const truncated = byteSize > bytes.length;
  return {
    bytes,
    byteSize,
    truncated,
    language: languageOf(path),
    mimeType: response.headers.get("Content-Type")?.split(";")[0] ?? "",
    ...decodeText(bytes, truncated),
  };
}

/** Overwrites without asking: the caller checks the file did not change since it was read. The file keeps its mode and owner. */
export const writeText = (path: string, content: string) =>
  sdk.fetchJSON(
    "/api/files/upload",
    json("POST", { path, data_url: `data:text/plain;base64,${base64OfBytes(new TextEncoder().encode(content))}`, overwrite: true }),
  );

export const readDataUrl = (path: string) =>
  sdk.fetchJSON<{ data_url: string }>(`/api/files/read${query({ path })}`, UNCACHED).then((r) => r.data_url);

export const MAX_UPLOAD = MAX_HOST_BYTES;

/** `overwrite` defaults to true on the server; this sends false unless asked. 409 when it exists. */
export async function uploadFile(folder: string, file: File, overwrite = false) {
  const form = new FormData();
  form.append("file", file);
  form.append("path", `${folder.replace(/\/$/, "")}/${file.name}`);
  form.append("overwrite", overwrite ? "true" : "false");
  const response = await sdk.authedFetch("/api/files/upload-stream", { method: "POST", body: form });
  if (!response.ok) throw await httpError(response);
  return response.json();
}

export const createEmptyFile = (path: string) =>
  sdk.fetchJSON("/api/files/upload", json("POST", { path, data_url: "data:text/plain;base64,", overwrite: false }));

export const makeFolder = (path: string) => sdk.fetchJSON("/api/files/mkdir", json("POST", { path }));

/** Follows links: deleting a link deletes what it points at, so the Files tab does not offer it for one. There is no trash. */
export const deletePath = (path: string, recursive: boolean) =>
  sdk.fetchJSON("/api/files", json("DELETE", { path, recursive }));

/** Saves a file of the Hermes host's disk, as the Files tab lists it. */
export async function downloadHostFile(path: string) {
  const response = await sdk.authedFetch(`/api/files/download${query({ path })}`, UNCACHED);
  if (!response.ok) throw await httpError(response);
  saveBlob(await response.blob(), path);
}

/** A file a chat names. `sessionId` resolves `/workspace` and relative paths inside that chat's own folder. */
export async function downloadFile(path: string, opts: { sessionId?: string; profile?: string } = {}) {
  const response = await sdk.authedFetch(
    `/api/fs/download${query({ path, profile: opts.profile ?? selectedProfile(), session_id: opts.sessionId })}`,
    UNCACHED,
  );
  if (!response.ok) throw await httpError(response);
  saveBlob(await response.blob(), path);
}

// ---- Playing and previewing (media.ts) ----------------------------------------------------------

/**
 * Where an <audio> or <video> plays a file from: `/api/files/stream`. The player fetches it itself,
 * not through `sdk`: the page and Hermes are one origin, so the sign-in cookie goes with every range
 * it asks for, and that is the only sign-in Talaria has (behind Hermes's sign-in gate, the route's
 * `?ticket=` is never read). `version` changes with the file: Hermes sends no Cache-Control, so
 * the browser could answer the same address from what it kept of the file before it was rewritten.
 */
export function streamAddress(path: string, opts: { profile?: string; sessionId?: string; version?: string } = {}): string {
  return `/api/files/stream?${streamQuery(path, opts)}`;
}

/** What `HEAD` of a stream address answers, to say why it did not play; null when nothing answered. */
export async function streamStatus(address: string): Promise<number | null> {
  try {
    return (await sdk.authedFetch(address, { ...UNCACHED, method: "HEAD" })).status;
  } catch {
    return null;
  }
}

/** A file longer than a caller would read into the page. */
export class TooLargeError extends Error {}

/**
 * A PDF's bytes, read like a download: from the Hermes host's disk for the Files tab
 * (`/api/files/download`), or as a chat names it (`/api/fs/download`, which has no size cap).
 * Past `max` bytes the read stops with `TooLargeError`, by the length Hermes sends or, where it
 * sends none (a file on an SSH machine), as the bytes arrive.
 */
export async function readFileBytes(
  path: string,
  from: { host: true } | { profile?: string; sessionId?: string },
  max = Infinity,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const url =
    "host" in from
      ? `/api/files/download${query({ path })}`
      : `/api/fs/download${query({ path, profile: from.profile ?? selectedProfile(), session_id: from.sessionId })}`;
  const response = await sdk.authedFetch(url, { ...UNCACHED, signal });
  if (!response.ok) throw await httpError(response);
  const length = Number(response.headers.get("Content-Length"));
  if (response.headers.has("Content-Length") && length > max) {
    await response.body?.cancel().catch(() => {});
    throw new TooLargeError(`${length} bytes`);
  }
  if (!response.body) return new Uint8Array(await response.arrayBuffer());
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await reader.cancel().catch(() => {});
      throw new TooLargeError(`over ${max} bytes`);
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return bytes;
}

async function httpError(response: Response): Promise<Error> {
  let detail = response.statusText;
  try {
    const body = await response.json();
    if (typeof body?.detail === "string") detail = body.detail;
  } catch {
    // keep the status text
  }
  return Object.assign(new Error(detail || `HTTP ${response.status}`), { status: response.status });
}

// ---- Scheduled jobs ------------------------------------------------------------------------------

export interface Execution {
  id: string;
  status: string;
  started_at?: string | number | null;
}

export interface CronJob {
  id: string;
  name: string;
  prompt: string;
  skills?: string[];
  model?: string | null;
  provider?: string | null;
  reasoning_effort?: string | null;
  script?: string | null;
  no_agent?: boolean;
  schedule: { kind: string; expr?: string; minutes?: number; run_at?: string; display?: string };
  schedule_display: string;
  /** An IANA zone name when the job's clock times are pinned to one; otherwise they are the profile's. */
  timezone?: string | null;
  repeat?: { times: number | null; completed: number };
  enabled: boolean;
  state: "scheduled" | "paused" | "completed" | "error" | string;
  paused_reason?: string | null;
  created_at?: string;
  next_run_at?: string | null;
  last_run_at?: string | null;
  last_status?: string | null;
  last_error?: string | null;
  last_delivery_error?: string | null;
  failure_streak?: number;
  deliver: string;
  profile?: string;
  live_execution?: Execution | null;
  latest_execution?: Execution | null;
}

/** Trigger replies may precede completion. Job listings also expose the active execution. */
export const jobIsRunning = (job: Pick<CronJob, "state" | "live_execution">) =>
  job.state === "running" || !!job.live_execution;

export interface CronRun {
  id: string;
  title?: string | null;
  preview?: string | null;
  source: string;
  started_at: number;
  last_active?: number;
  ended_at?: number | null;
  is_active?: boolean;
  message_count?: number;
  profile?: string;
}

const job = (id: string) => `/api/cron/jobs/${encodeURIComponent(id)}`;
const hint = (j?: { profile?: string }) => query({ profile: j?.profile ?? selectedProfile() });

export const listJobs = () => sdk.fetchJSON<CronJob[]>(`/api/cron/jobs${query({ profile: selectedProfile() ?? "all" })}`);
export const jobRuns = (j: CronJob) =>
  sdk.fetchJSON<{ runs: CronRun[] }>(`${job(j.id)}/runs${query({ profile: j.profile ?? selectedProfile(), limit: 30 })}`);
export const deliveryTargets = () =>
  sdk.fetchJSON<{ targets: { id: string; name: string; home_target_set: boolean }[] }>(
    `/api/cron/delivery-targets${query({ profile: selectedProfile() })}`,
  );

export interface JobFields {
  name: string;
  schedule: string;
  prompt: string;
  deliver: string;
  repeat: string;
}

export const createJob = (fields: JobFields) =>
  sdk.fetchJSON<CronJob>(
    `/api/cron/jobs${query({ profile: selectedProfile() })}`,
    json("POST", { ...fields, repeat: fields.repeat || null }),
  );
export const updateJob = (j: CronJob, updates: Partial<JobFields> & Record<string, unknown>) =>
  sdk.fetchJSON<CronJob>(`${job(j.id)}${hint(j)}`, json("PUT", { updates }));
export const jobAction = (j: CronJob, action: "pause" | "resume" | "trigger" | "cancel") =>
  sdk.fetchJSON<CronJob & { cancelled?: boolean; detail?: string }>(`${job(j.id)}/${action}${hint(j)}`, { method: "POST" });
export const deleteJob = (j: CronJob) => sdk.fetchJSON(`${job(j.id)}${hint(j)}`, { method: "DELETE" });

// ---- Kanban ---------------------------------------------------------------------------------------

const KB = "/api/plugins/kanban";

export interface Task {
  id: string;
  title: string;
  body: string | null;
  assignee: string | null;
  status: string;
  priority: number;
  created_at: number;
  started_at?: number | null;
  completed_at?: number | null;
  result?: string | null;
  latest_summary?: string | null;
  last_failure_error?: string | null;
  comment_count?: number;
  progress?: { done: number; total: number } | null;
  link_counts?: { parents: number; children: number };
  current_run_id?: number | null;
  warnings?: { count: number; highest_severity: string } | null;
}

export interface BoardMeta {
  slug: string;
  name: string;
  description?: string;
  icon?: string;
  color?: string;
  archived: boolean;
  total: number;
  counts: Record<string, number>;
}

export interface BoardData {
  columns: { name: string; tasks: Task[] }[];
  assignees: string[];
  latest_event_id: number;
}

export interface Workflow {
  columns: { key: string; label: string; icon?: string; drag_target: boolean }[];
  manual: Record<string, string[]>;
}

export interface TaskDetail {
  task: Task;
  comments: { id: number; author: string; body: string; created_at: number }[];
  events: { id: number; kind: string; payload: Record<string, unknown> | null; created_at: number }[];
  links: { parents: string[]; children: string[] };
  link_tasks: { id: string; title: string; status: string }[];
  runs: { id: number; profile: string; status: string; started_at: number; ended_at: number | null; outcome: string | null; summary: string | null; error: string | null }[];
}

export const listBoards = () => sdk.fetchJSON<{ boards: BoardMeta[]; current: string }>(`${KB}/boards`);

// Boards themselves (hermes_cli/kanban_db_boards.py; the same in 0.23.6 and 1.0.0). The slug is the
// board's folder and never changes. POST is "mkdir -p": a slug in use answers with that board after
// writing the name and description sent over its own, so the page refuses a slug in its list first.
// DELETE without `?delete=true` archives, as Hermes's dashboard does: the folder moves to
// boards/_archived/ on the host and leaves a tombstone, no route brings it back, and `default`
// cannot go (400).

export interface BoardFields {
  name: string;
  description: string;
}

const boardPath = (slug: string) => `${KB}/boards/${encodeURIComponent(slug)}`;

export const createBoard = (slug: string, fields: BoardFields) =>
  sdk.fetchJSON<{ board: BoardMeta; current: string }>(`${KB}/boards`, json("POST", { slug, ...fields }));
export const updateBoard = (slug: string, fields: BoardFields) =>
  sdk.fetchJSON<{ board: BoardMeta }>(boardPath(slug), json("PATCH", fields));
/** `current`: the server's current board afterwards, `default` when the archived one was it. */
export const archiveBoard = (slug: string) =>
  sdk.fetchJSON<{ result: { slug: string; action: string }; current: string }>(boardPath(slug), { method: "DELETE" });
export const getWorkflow = () => sdk.fetchJSON<Workflow>(`${KB}/workflow`);
export const getBoard = (board: string, includeArchived: boolean) =>
  sdk.fetchJSON<BoardData>(`${KB}/board${query({ board, include_archived: includeArchived || undefined })}`);
export const getTask = (board: string, id: string) =>
  sdk.fetchJSON<TaskDetail>(`${KB}/tasks/${encodeURIComponent(id)}${query({ board })}`);

export interface NewTask {
  title: string;
  body?: string;
  assignee?: string | null;
  priority?: number;
}

export const createTask = (board: string, task: NewTask) =>
  sdk.fetchJSON<{ task: Task | null; warning?: string }>(`${KB}/tasks${query({ board })}`, json("POST", task));

export interface TaskPatch {
  status?: string;
  assignee?: string;
  priority?: number;
  title?: string;
  body?: string;
  summary?: string;
  result?: string;
  block_reason?: string;
}

export const updateTask = (board: string, id: string, patch: TaskPatch) =>
  sdk.fetchJSON<{ task: Task | null }>(`${KB}/tasks/${encodeURIComponent(id)}${query({ board })}`, json("PATCH", patch));
export const deleteTask = (board: string, id: string) =>
  sdk.fetchJSON(`${KB}/tasks/${encodeURIComponent(id)}${query({ board })}`, { method: "DELETE" });
export const addComment = (board: string, id: string, body: string) =>
  sdk.fetchJSON(`${KB}/tasks/${encodeURIComponent(id)}/comments${query({ board })}`, json("POST", { body, author: "dashboard" }));
export const reclaimTask = (board: string, id: string) =>
  sdk.fetchJSON(`${KB}/tasks/${encodeURIComponent(id)}/reclaim${query({ board })}`, json("POST", {}));
export const taskLog = (board: string, id: string) =>
  sdk.fetchJSON<{ exists: boolean; content: string; truncated: boolean }>(
    `${KB}/tasks/${encodeURIComponent(id)}/log${query({ board, tail: 200_000 })}`,
  );

/** Whether a path exists for a chat, and its size: `HEAD /api/fs/download`. 404 is "gone". */
export async function probeFile(path: string, opts: { sessionId?: string; profile?: string } = {}) {
  const response = await sdk.authedFetch(
    `/api/fs/download${query({ path, profile: opts.profile ?? selectedProfile(), session_id: opts.sessionId })}`,
    { ...UNCACHED, method: "HEAD" },
  );
  if (response.status === 404) return { exists: false as const };
  if (!response.ok) return { exists: null };
  const size = Number(response.headers.get("Content-Length"));
  return { exists: true as const, size: Number.isFinite(size) ? size : undefined };
}

/** What `HEAD /api/fs/download` says of a path a chat names: 200 a file, 400 a folder, 404 nothing there. */
export interface PathInfo {
  status: number;
  size?: number;
}

export async function pathInfo(path: string, opts: { sessionId?: string; profile?: string } = {}): Promise<PathInfo> {
  const response = await sdk.authedFetch(
    `/api/fs/download${query({ path, profile: opts.profile ?? selectedProfile(), session_id: opts.sessionId })}`,
    { ...UNCACHED, method: "HEAD" },
  );
  const size = Number(response.headers.get("Content-Length"));
  return { status: response.status, size: response.ok && Number.isFinite(size) ? size : undefined };
}

// No route moves or copies, and before Hermes 1.0.0 none renames (see "Rename in place" below).
// For one file up to 100 MiB the browser can: read it, write it under the new path without
// overwriting, check the size, and only then delete the original. The file's mode, owner and date
// are not kept.

const split = (path: string) => {
  const at = path.lastIndexOf("/");
  return { folder: path.slice(0, at) || "/", name: path.slice(at + 1) };
};

export async function copyFileTo(from: FileEntry, to: string) {
  if ((from.size ?? 0) > MAX_UPLOAD) throw new Error("too large");
  const response = await sdk.authedFetch(`/api/files/download${query({ path: from.path })}`, UNCACHED);
  if (!response.ok) throw await httpError(response);
  const blob = await response.blob();
  const target = split(to);
  await uploadFile(target.folder, new File([blob], target.name, { type: blob.type }), false);
  const listing = await listFolder(target.folder);
  const copy = listing.entries.find((e) => e.name === target.name);
  if (!copy || (from.size !== null && copy.size !== from.size)) throw new Error("copy check failed");
}

export async function moveFileTo(from: FileEntry, to: string) {
  await copyFileTo(from, to);
  await deletePath(from.path, false);
}

// ---- Rename in place ------------------------------------------------------------------------------
// Hermes 1.0.0 renames in place itself: `POST /api/fs/rename` (hermes_cli/web_fs_rename.py). One
// request keeps the date and mode, works on a folder, renames a link rather than what it points
// to, and never replaces a name that is taken (409). The route follows the bot's terminal backend,
// though: with an SSH backend it renames on that machine, not on the disk the Files tab lists. So
// it is used only where Hermes announces it (`fs_rename` in `/api/status`) and the bot's terminal
// is the Hermes host. Elsewhere a file is carried as above, and a folder or a link is not renamed.

export interface RenameSupport {
  /** `/api/status` says the route renames for this bot (`fs_rename`). Hermes 0.23.6 does not say it. */
  announced: boolean;
  /** The bot's terminal is the Hermes host; null when its config could not be read. */
  local: boolean | null;
}

/** Whether a `terminal.backend` value is the host itself, as Hermes reads it: unset, empty or "local". */
export function backendIsLocal(backend: unknown): boolean {
  if (!backend) return true;
  return String(backend).trim().toLowerCase() === "local";
}

let routeMissing = false;

/** The route answered as a Hermes without it does, once: later renames on this page do not ask. */
export const renameRouteMissing = () => routeMissing;

/** Whether a rename for this bot goes through Hermes's route. */
export function renameByRoute(support: RenameSupport | null, missing: boolean): boolean {
  return !missing && !!support?.announced && support.local === true;
}

/**
 * How an entry is renamed: by Hermes's route, by carrying the file through this browser, or not at
 * all. A folder cannot be carried, and carrying a link would delete what it points to.
 */
export function renamePlan(entry: { is_directory: boolean }, link: boolean, byRoute: boolean): "route" | "carry" | "none" {
  if (byRoute) return "route";
  return entry.is_directory || link ? "none" : "carry";
}

/** What the Files tab needs to know to offer the route for `profile`. A failed read counts as no. */
export async function renameSupport(profile?: string | null): Promise<RenameSupport> {
  const [status, local] = await Promise.all([
    sdk.fetchJSON<{ fs_rename?: unknown }>(`/api/status${query({ profile })}`).catch(() => null),
    terminalBackend(profile).then(backendIsLocal, () => null),
  ]);
  return { announced: status?.fs_rename === true, local };
}

/** The bot's terminal backend read now: a rename must not land on a machine it moved to meanwhile. */
export const terminalIsLocal = (profile?: string | null) => terminalBackend(profile).then(backendIsLocal, () => null);

export type RenameAnswer =
  | { kind: "done" }
  /** This Hermes has no such route. */
  | { kind: "missing" }
  /** 501: not for this backend, or no atomic rename on this filesystem. */
  | { kind: "unsupported" }
  | { kind: "refused"; status: number; detail: string; taken: boolean };

/**
 * What an answer to `POST /api/fs/rename` means. Hermes 0.23.6 has no such route: its page serves
 * any other path to GET only, so a POST answers 405; a Hermes serving no page answers 404 "Not
 * Found". The route's own 404s say what is missing ("Path not found", "Parent directory not found").
 */
export function renameAnswer(status: number, body: unknown): RenameAnswer {
  const fields = (body && typeof body === "object" ? body : {}) as { detail?: unknown; code?: unknown };
  const detail = typeof fields.detail === "string" ? fields.detail : "";
  if (status >= 200 && status < 300) return { kind: "done" };
  if (status === 405 || (status === 404 && (detail === "Not Found" || detail.startsWith("No such API endpoint")))) {
    return { kind: "missing" };
  }
  if (status === 501 && (fields.code === "rename_backend_unsupported" || fields.code === "atomic_rename_unsupported")) {
    return { kind: "unsupported" };
  }
  return { kind: "refused", status, detail: detail || `HTTP ${status}`, taken: status === 409 && detail === "Path already exists" };
}

/** Renames `path` to `name` in its own folder through Hermes's route. */
export async function renameInPlace(path: string, name: string, profile?: string | null): Promise<RenameAnswer> {
  const response = await sdk.authedFetch(`/api/fs/rename${query({ profile })}`, json("POST", { path, name }));
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // not JSON: the status says enough
  }
  const answer = renameAnswer(response.status, body);
  if (answer.kind === "missing") routeMissing = true;
  return answer;
}

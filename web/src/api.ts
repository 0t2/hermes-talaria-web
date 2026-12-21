// REST calls. History from REST is authoritative; the socket only supplies the live part of a reply.
// Shapes: hermes-talaria docs/api/03-sessions-files.md.
import { chatProfile, HttpError, sdk, selectedProfile } from "./sdk";
import { uuid } from "./util";
import { TOPIC_WINDOW_SECONDS } from "./feed";

export interface SessionRow {
  id: string;
  title: string | null;
  preview: string;
  source: string;
  model: string | null;
  last_active: number | null;
  started_at: number;
  message_count: number;
  pinned: boolean;
  archived?: boolean;
  /** List routes only: not ended, and active in the last five minutes. */
  is_active?: boolean;
  unread?: boolean;
  /** The read watermark; null until a client marks the chat read, and only then can it turn unread. */
  last_read_at?: number | null;
  /** Every id in the row's compression lineage; a live session may run under any of them. */
  _lineage_ids?: string[];
  profile?: string;
  input_tokens?: number;
  output_tokens?: number;
  reasoning_tokens?: number;
  cache_read_tokens?: number;
  cache_write_tokens?: number;
  api_call_count?: number;
  estimated_cost_usd?: number | null;
  actual_cost_usd?: number | null;
  cost_status?: string | null;
}

export interface SearchHit {
  session_id: string;
  id?: string;
  title?: string | null;
  snippet?: string;
  preview?: string;
  source?: string;
  last_active?: number | null;
  started_at?: number;
  archived?: boolean;
}

export interface ToolCall {
  id: string;
  function?: { name?: string; arguments?: string };
}

export interface Reaction {
  emoji: string;
  author: string;
  at?: number;
}

export interface MessageRow {
  id: number;
  role: "user" | "assistant" | "tool" | "system";
  content: unknown;
  timestamp: number;
  tool_calls?: ToolCall[] | null;
  tool_call_id?: string | null;
  tool_name?: string | null;
  reasoning?: string | null;
  reasoning_content?: string | null;
  display_reasoning?: string | null;
  display_commentary?: string[] | null;
  finish_reason?: string | null;
  display_kind?: string | null;
  display_content?: string | null;
  display_metadata?: { reactions?: Reaction[]; display_text?: string; notification_category?: string } | null;
  tool_call_labels?: Record<string, { text?: string }[]> | null;
}

/**
 * Sources of chats made in a Hermes client; everything else came in from a messaging platform.
 * `gui` is what a chat made here or in another app is stored as while its first reply is written;
 * Hermes files it as `local` once that reply ends.
 */
export const OWN_SOURCES = ["tui", "gui", "desktop", "cli", "local", "acp", "codex", "gateway"];
const HIDDEN_SOURCES = ["cron", "kanban", "oneshot", "tool"];

export type ListView = { kind: "own" } | { kind: "platforms"; source?: string } | { kind: "archived" };

function query(params: Record<string, string | number | boolean | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  return search.toString();
}

const sessionPath = (id: string) => `/api/sessions/${encodeURIComponent(id)}`;

export interface SessionPage {
  sessions: SessionRow[];
  total: number;
}

// Hermes Web's two chat sections. A platform can turn up in both (e.g. a new source);
// the title counts a (profile, id) only once. Reports have their own inbox.
const MESSAGING = [
  "telegram", "discord", "slack", "mattermost", "matrix", "signal", "whatsapp", "bluebubbles", "photon",
  "homeassistant", "email", "sms", "webhook", "api_server", "weixin", "wecom", "qqbot", "yuanbao", "dingtalk", "feishu",
];

export async function sidebarChats(): Promise<SessionRow[]> {
  const params = query({
    recents_profile: "all",
    recents_limit: 50,
    recents_exclude: [...HIDDEN_SOURCES, "acp", "subagent", ...MESSAGING].join(","),
    messaging_limit: 100,
    messaging_exclude: [...HIDDEN_SOURCES, ...OWN_SOURCES, "subagent"].join(","),
    cron_limit: 1,
  });
  type Slice = { sessions?: SessionRow[] };
  const reply = await sdk.fetchJSON<{ recents?: Slice; messaging?: Slice; errors?: unknown[] }>(
    `/api/profiles/sessions/sidebar?${params}`,
  );
  if (!Array.isArray(reply.recents?.sessions) || !Array.isArray(reply.messaging?.sessions) || reply.errors?.length) {
    throw new Error("Incomplete session sidebar");
  }
  return [...reply.recents.sessions, ...reply.messaging.sessions];
}

/** How many chats one read of the list asks for. */
export const LIST_PAGE = 100;

/** Pages of a list as one, each row once: pinned rows are appended past a page's window and can repeat. */
export function joinPages<T extends { id: string }>(pages: T[][]): T[] {
  const seen = new Set<string>();
  return pages.flat().filter((row) => !seen.has(row.id) && seen.add(row.id));
}

/**
 * The first `pages` pages of a view, as one list. A list that was scrolled further down is read
 * again as far as it had got, so that a refresh does not cut it back to its first page.
 */
export async function listSessionPages(view: ListView, pages: number | "all", profile?: string): Promise<SessionPage> {
  const read: SessionRow[][] = [];
  let total = 0;
  let requested = pages === "all" ? 1 : Math.max(1, pages);
  const cutoff = Date.now() / 1000 - TOPIC_WINDOW_SECONDS;
  for (let index = 0; index < requested; index++) {
    const page = await listSessions(view, index * LIST_PAGE, profile);
    read.push(page.sessions);
    total = page.total;
    if (pages === "all") {
      // Freeze the scan at the initial total. Pins outside a window can repeat.
      if (!index) requested = Math.ceil(total / LIST_PAGE);
      continue;
    }
    // Hermes can append pins past the page. Only the last regular slot tells
    // us whether the next page might still have chats from the last hour.
    const edge = page.sessions[LIST_PAGE - 1];
    if (!edge || (index + 1) * LIST_PAGE >= total) break;
    if (index + 1 === requested && view.kind === "own" && (edge.last_active ?? edge.started_at) >= cutoff) requested++;
  }
  return { sessions: joinPages(read), total };
}

/** `profile`: another bot's chats than the picked one's. */
export async function listSessions(view: ListView, offset = 0, profile?: string): Promise<SessionPage> {
  const params: Record<string, string | number | undefined> = {
    limit: LIST_PAGE,
    offset,
    min_messages: 1,
    archived: view.kind === "archived" ? "only" : "exclude",
    order: "recent",
    exclude_sources: HIDDEN_SOURCES.join(","),
    profile: profile ?? selectedProfile(),
  };
  if (view.kind === "own") params.sources = OWN_SOURCES.join(",");
  if (view.kind === "platforms") {
    if (view.source) params.source = view.source;
    else params.exclude_sources = [...HIDDEN_SOURCES, ...OWN_SOURCES].join(",");
  }
  const reply = await sdk.fetchJSON<{ sessions: SessionRow[]; total: number }>(
    `/api/sessions?${query(params)}`, { otherProfile: profile !== undefined },
  );
  return { sessions: reply.sessions, total: reply.total ?? reply.sessions.length };
}

export async function searchSessions(words: string, profile = selectedProfile()): Promise<SearchHit[]> {
  const reply = await sdk.fetchJSON<{ results?: SearchHit[]; sessions?: SearchHit[] }>(
    `/api/sessions/search?${query({
      q: words,
      limit: 100,
      exclude_sources: "kanban,oneshot,tool",
      profile,
    })}`,
  );
  return reply.results ?? reply.sessions ?? [];
}

export async function getSession(id: string, profile?: string): Promise<SessionRow> {
  return sdk.fetchJSON<SessionRow>(`${sessionPath(id)}?${query({ profile: profile ?? chatProfile() })}`);
}

export const PAGE_SIZE = 120;

/** One page counted back from the newest row; the page itself is oldest first. */
export async function loadMessages(
  sessionId: string,
  offset = 0,
  signal?: AbortSignal,
  profile = chatProfile(),
  limit = PAGE_SIZE,
): Promise<{ sessionId: string; messages: MessageRow[] }> {
  const reply = await sdk.fetchJSON<{ session_id: string; messages: MessageRow[] }>(
    `${sessionPath(sessionId)}/messages?${query({
      limit,
      offset,
      order: "latest",
      include_compacted: true,
      inline_images: false,
      profile,
    })}`,
    { signal },
  );
  return { sessionId: reply.session_id || sessionId, messages: reply.messages };
}

// ---- Fenced writes --------------------------------------------------------------------------

interface Snapshot {
  runtime_revision: number;
  runtime_generation: number | null;
}

async function snapshot(id: string, profile?: string | null): Promise<Snapshot> {
  return sdk.fetchJSON<Snapshot>(`${sessionPath(id)}/mutation-snapshot?${query({ profile: profile ?? selectedProfile() })}`);
}

/** Runs a fenced write, once more with a fresh snapshot if the fence moved meanwhile. */
async function fenced<T>(id: string, write: (snap: Snapshot) => Promise<T>, profile?: string | null): Promise<T> {
  try {
    return await write(await snapshot(id, profile));
  } catch (e) {
    if (e instanceof HttpError && e.movedFence) {
      return write(await snapshot(id, profile));
    }
    throw e;
  }
}

export type SessionChange = { title: string } | { pinned: boolean } | { archived: boolean } | { unread: boolean };

/** `profile`: the bot whose chat it is, when not the picked one. */
export function updateSession(id: string, change: SessionChange, profile?: string) {
  const whose = profile ?? selectedProfile();
  return fenced(id, (snap) =>
    sdk.fetchJSON(sessionPath(id), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        request_id: uuid(),
        expected_revision: snap.runtime_revision,
        ...(snap.runtime_generation !== null ? { expected_generation: snap.runtime_generation } : {}),
        ...(whose ? { profile: whose } : {}),
        ...change,
      }),
    }),
    whose,
  );
}

export function deleteSession(id: string, profile = selectedProfile()) {
  return fenced(id, (snap) =>
    sdk.fetchJSON(
      `${sessionPath(id)}?${query({
        request_id: uuid(),
        expected_revision: snap.runtime_revision,
        expected_generation: snap.runtime_generation ?? 0,
        profile,
      })}`,
      { method: "DELETE" },
    ),
    profile,
  );
}

// ---- Models ---------------------------------------------------------------------------------

export interface ModelCapabilities {
  reasoning?: boolean;
  can_disable_reasoning?: boolean;
  reasoning_efforts?: string[];
  fast?: boolean;
  ultrafast?: boolean;
}

export interface ProviderOption {
  slug: string;
  name: string;
  models: string[];
  capabilities?: Record<string, ModelCapabilities>;
  is_current?: boolean;
  aliases?: string[];
}

export interface ModelOptions {
  providers: ProviderOption[];
  model?: string;
  provider?: string;
}

export function modelOptions(refresh = false): Promise<ModelOptions> {
  return sdk.fetchJSON<ModelOptions>(
    `/api/model/options?${query({ profile: chatProfile(), explicit_only: true, refresh: refresh || undefined })}`,
  );
}

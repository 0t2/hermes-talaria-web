// Management for one named profile, and the host's status. Every call names its profile, so a
// request can never land on another one because the user switched meanwhile.
// Shapes: hermes-talaria docs/api/04-profiles-models-capabilities.md, 05-tasks-ops.md and
// docs/features/capabilities-and-providers.md. Stored secrets are never read: no /api/env/reveal,
// no /api/config/raw, and preview fields are not used. /api/config is read only by agentDefaults
// and terminalUploadSettings, which keep the fields they need and drop the rest at once, as the Android
// settings do.
import { RpcError, type Gateway } from "./gateway";
import { readIssues, type ConfigIssue } from "./problemText";
import { sdk } from "./sdk";
import { t } from "./strings";
import { httpStatus } from "./util";
import { forgetVoiceOffers } from "./voice";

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

const enc = encodeURIComponent;

// ---- Profile ----------------------------------------------------------------------------------

export const getSoul = (profile: string) =>
  sdk.fetchJSON<{ content: string; exists: boolean }>(`/api/profiles/${enc(profile)}/soul`);
export const putSoul = (profile: string, content: string) =>
  sdk.fetchJSON(`/api/profiles/${enc(profile)}/soul`, json("PUT", { content }));
export const putDescription = (profile: string, description: string) =>
  sdk.fetchJSON(`/api/profiles/${enc(profile)}/description`, json("PUT", { description }));
export const putModel = (profile: string, provider: string, model: string) =>
  sdk.fetchJSON(`/api/profiles/${enc(profile)}/model`, json("PUT", { provider, model }));

export interface ProviderModels {
  slug: string;
  name: string;
  models: string[];
  is_current?: boolean;
  capabilities?: Record<string, { reasoning?: boolean; fast?: boolean }>;
}

export const modelChoices = (profile: string) =>
  sdk.fetchJSON<{ providers: ProviderModels[]; model?: string; provider?: string }>(
    `/api/model/options${query({ profile, explicit_only: true })}`,
  );

// ---- Skills -----------------------------------------------------------------------------------

export interface Skill {
  name: string;
  description: string;
  category: string;
  enabled: boolean;
  locked: boolean;
  usage: number;
  provenance: "hub" | "bundled" | "external" | "agent" | string;
}

export const listSkills = (profile: string) => sdk.fetchJSON<Skill[]>(`/api/skills${query({ profile })}`);
export const skillContent = (profile: string, name: string) =>
  sdk.fetchJSON<{ name: string; content: string; path: string }>(`/api/skills/content${query({ name, profile })}`);
export const toggleSkill = (profile: string, name: string, enabled: boolean) =>
  sdk.fetchJSON(`/api/skills/toggle${query({ profile })}`, json("PUT", { name, enabled, profile }));

export interface HubSkill {
  name: string;
  description: string;
  source: string;
  identifier: string;
  trust_level: string;
  repo?: string | null;
  tags?: string[];
  category?: string;
  installed?: boolean;
}

export interface HubPreview extends HubSkill {
  skill_md?: string;
  files?: string[];
}

export interface Scan {
  verdict: string;
  summary?: string;
  policy: "allow" | "ask" | "block" | string;
  policy_reason?: string;
  findings: { severity: string; category: string; file: string; line?: number; description: string }[];
  severity_counts?: Record<string, number>;
}

export type Installed = Record<string, { name: string; trust_level?: string; scan_verdict?: string }>;

export const hubSources = (profile: string) =>
  sdk.fetchJSON<{ featured: HubSkill[]; installed: Installed }>(`/api/skills/hub/sources${query({ profile })}`);
export const hubOfficial = (profile: string) =>
  sdk.fetchJSON<{ skills: HubSkill[] }>(`/api/skills/hub/official${query({ profile })}`);
export const hubSearch = (profile: string, q: string) =>
  sdk.fetchJSON<{ results: HubSkill[]; timed_out?: string[]; installed?: Installed }>(
    `/api/skills/hub/search${query({ q, source: "all", limit: 20, profile })}`,
  );
export const hubPreview = (profile: string, identifier: string) =>
  sdk.fetchJSON<HubPreview>(`/api/skills/hub/preview${query({ identifier, profile })}`);
export const hubScan = (profile: string, identifier: string) =>
  sdk.fetchJSON<Scan>(`/api/skills/hub/scan${query({ identifier, profile })}`);
export const hubInstall = (profile: string, identifier: string) =>
  sdk.fetchJSON<Action>(`/api/skills/hub/install${query({ profile })}`, json("POST", { identifier, profile }));
export const hubUninstall = (profile: string, name: string) =>
  sdk.fetchJSON<Action>(`/api/skills/hub/uninstall${query({ profile })}`, json("POST", { name, profile }));

export interface HubUpdate {
  name: string;
  identifier: string;
  source: string;
}
/** The hub skills whose source has something newer. Asks every source, so it can take two minutes. */
export const hubUpdates = (profile: string) =>
  sdk
    .fetchJSON<{ updates?: HubUpdate[] }>(`/api/skills/hub/updates${query({ profile })}`)
    .then((r) => (r.updates ?? []).filter((u) => u.name));
/**
 * Updates every hub skill that has an update, as one job (`skills-update`): there is no route for
 * one skill. The host scans each new version and refuses what its policy does not allow, and it
 * skips a skill whose files were edited on the host.
 */
export const hubUpdateAll = (profile: string) =>
  sdk.fetchJSON<Action>(`/api/skills/hub/update${query({ profile })}`, json("POST", { profile }));

// ---- Background actions ------------------------------------------------------------------------

export interface Action {
  ok?: boolean;
  pid?: number;
  name: string;
}

export interface ActionStatus {
  name: string;
  running: boolean;
  exit_code: number | null;
  lines: string[];
}

/**
 * Follows a job running on the host until it ends. After a gateway restart the name is gone
 * (404): that is "finished, outcome unknown", so the caller re-reads its list either way.
 */
export async function followAction(name: string, onLines: (lines: string[]) => void, signal?: { stop: boolean }) {
  for (;;) {
    if (signal?.stop) return null;
    let status: ActionStatus;
    try {
      status = await sdk.fetchJSON<ActionStatus>(`/api/actions/${enc(name)}/status${query({ lines: 40 })}`);
    } catch (e) {
      if (httpStatus(e) === 404) return null;
      throw e;
    }
    onLines(status.lines ?? []);
    if (!status.running) return status;
    await new Promise((resolve) => window.setTimeout(resolve, 2000));
  }
}

// ---- Toolsets ----------------------------------------------------------------------------------

export interface Toolset {
  name: string;
  label: string;
  description: string;
  enabled: boolean;
  configured: boolean;
  available?: boolean;
  tools: string[];
}

export const listToolsets = (profile: string) => sdk.fetchJSON<Toolset[]>(`/api/tools/toolsets${query({ profile })}`);
export const toggleToolset = async (profile: string, name: string, enabled: boolean) => {
  const reply = await sdk.fetchJSON<{ ok: boolean; post_setup_started?: unknown }>(
    `/api/tools/toolsets/${enc(name)}${query({ profile })}`,
    json("PUT", { enabled, profile }),
  );
  // Speech-to-text decides whether the message box offers dictation.
  if (name === "stt") forgetVoiceOffers();
  return reply;
};

// ---- MCP servers -------------------------------------------------------------------------------

export interface McpServer {
  name: string;
  transport: "http" | "stdio" | string;
  url?: string | null;
  command?: string | null;
  args?: string[] | null;
  auth?: string | null;
  enabled: boolean;
  tools?: unknown;
  source?: string | null;
  plugin?: string | null;
}

export const listMcp = (profile: string) => sdk.fetchJSON<{ servers: McpServer[] }>(`/api/mcp/servers${query({ profile })}`);
export const toggleMcp = (profile: string, name: string, enabled: boolean) =>
  sdk.fetchJSON(`/api/mcp/servers/${enc(name)}/enabled${query({ profile })}`, json("PUT", { enabled, profile }));
export const testMcp = (profile: string, name: string) =>
  sdk.fetchJSON<{ ok: boolean; error?: string; tools: { name: string; description?: string }[]; prompts?: number; resources?: number }>(
    `/api/mcp/servers/${enc(name)}/test${query({ profile, refresh: true })}`,
    { method: "POST" },
  );
export const removeMcp = (profile: string, name: string) =>
  sdk.fetchJSON(`/api/mcp/servers/${enc(name)}${query({ profile })}`, { method: "DELETE" });

/** The token goes one way, into the profile's .env; it is never read back, nor echoed in an error. */
export const addMcpUrl = (profile: string, name: string, url: string, auth: string, bearerToken?: string) =>
  secret(() =>
    sdk.fetchJSON<McpServer>(
      `/api/mcp/servers${query({ profile })}`,
      json("POST", { name, url, auth, ...(auth === "header" ? { bearer_token: bearerToken } : {}), profile }),
    ),
  );

export interface McpFlow {
  flow_id: string;
  status: string;
  authorization_url?: string | null;
  error?: string | null;
}

export const startMcpSignIn = (profile: string, name: string) =>
  sdk.fetchJSON<McpFlow>(`/api/mcp/servers/${enc(name)}/auth${query({ profile })}`, { method: "POST" });
// Hermes 1.0.0 finds a flow only under the profile it was started for (its own when none is
// named), so polling and cancelling name the same profile as startMcpSignIn. 0.23.6 ignores it.
export const mcpFlow = (profile: string, id: string) =>
  sdk.fetchJSON<McpFlow>(`/api/mcp/oauth/flows/${enc(id)}${query({ profile })}`);
export const cancelMcpFlow = (profile: string, id: string) =>
  sdk.fetchJSON(`/api/mcp/oauth/flows/${enc(id)}${query({ profile })}`, { method: "DELETE" });

// ---- MCP tool filter (Hermes 1.0.0) ------------------------------------------------------------
// A server's `tools` setting picks which of its tools the agent gets: `include` lists the only ones
// offered, `exclude` the ones held back. Entries are exact names or globs (`*`, `?`, `[`), and
// include wins over exclude. A Test (`refresh=true`, a fresh probe) lists every tool the server
// has, whatever the filter, so the switches can be drawn from it alone.

export interface McpToolFilter {
  include?: string[];
  exclude?: string[];
}

const nameList = (value: unknown): string[] | undefined =>
  typeof value === "string" ? [value] : Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : undefined;

/** A server's `tools` as Hermes applies it: include wins over exclude, and an empty exclude is no filter. */
export function readToolFilter(tools: unknown): McpToolFilter | null {
  if (!tools || typeof tools !== "object") return null;
  const raw = tools as Record<string, unknown>;
  const include = nameList(raw.include);
  if (include) return { include };
  const exclude = nameList(raw.exclude);
  return exclude?.length ? { exclude } : null;
}

const isPattern = (entry: string) => /[*?[]/.test(entry);

/** Python's fnmatchcase, which Hermes matches globs with. */
function globMatch(pattern: string, name: string): boolean {
  let source = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "*") source += "[\\s\\S]*";
    else if (c === "?") source += "[\\s\\S]";
    else if (c === "[" && pattern.indexOf("]", i + 2) > 0) {
      const end = pattern.indexOf("]", i + 2);
      let set = pattern.slice(i + 1, end).replace(/\\/g, "\\\\");
      if (set.startsWith("!")) set = `^${set.slice(1)}`;
      else if (set.startsWith("^")) set = `\\${set}`;
      source += `[${set}]`;
      i = end;
    } else source += c.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  }
  try {
    return new RegExp(`^${source}$`).test(name);
  } catch {
    return false;
  }
}

const matches = (entries: string[], name: string) => entries.includes(name) || entries.some((e) => isPattern(e) && globMatch(e, name));

/** Whether the agent gets this tool under the filter. */
export function toolOn(filter: McpToolFilter | null, name: string): boolean {
  if (!filter) return true;
  if (filter.include) return matches(filter.include, name);
  return !matches(filter.exclude ?? [], name);
}

/** The glob that decides this tool, if one does: a switch that edits names cannot change it. */
export function toolPattern(filter: McpToolFilter | null, name: string): string | undefined {
  return (filter?.include ?? filter?.exclude ?? []).find((e) => isPattern(e) && globMatch(e, name));
}

/** The filter with one tool turned on or off: the include list when the server has one, else the exclude list. */
export function toolFilterChange(filter: McpToolFilter | null, name: string, on: boolean): McpToolFilter {
  if (filter?.include) {
    const rest = filter.include.filter((e) => e !== name);
    return { include: on ? [...rest, name] : rest };
  }
  const rest = (filter?.exclude ?? []).filter((e) => e !== name);
  return { exclude: on ? rest : [...rest, name] };
}

/** 403 when the install, or this setting, is managed by an administrator. */
export const putToolFilter = (profile: string, name: string, filter: McpToolFilter) =>
  sdk.fetchJSON<{ ok: boolean; name: string; tools: McpToolFilter | null }>(
    `/api/mcp/servers/${enc(name)}/tools${query({ profile })}`,
    json("PUT", { ...filter, profile }),
  );

let toolFilterRoute: Promise<boolean> | null = null;

/**
 * Whether this Hermes stores tool filters. Nothing announces the route, so the page asks once with
 * a body the route refuses before it reads any setting (`include` must be a list): Hermes 1.0.0
 * answers 422 and changes nothing; 0.23.6, which has no such route, answers 405 (404 behind some
 * proxies). Either answer is kept for the page's life; any other is not, and is asked again next time.
 */
export function canFilterTools(): Promise<boolean> {
  toolFilterRoute ??= sdk.jsonReply("/api/mcp/servers/_/tools", json("PUT", { include: "" })).then(
    ({ response }) => {
      if (response.status === 422) return true;
      if (response.status !== 404 && response.status !== 405) toolFilterRoute = null;
      return false;
    },
    () => ((toolFilterRoute = null), false),
  );
  return toolFilterRoute;
}

/** For tests: forget the answer. */
export const forgetToolFilterRoute = () => void (toolFilterRoute = null);

// ---- Config warnings (Hermes 1.0.0) ---------------------------------------------------------------

/**
 * The warnings Hermes prints about a bot's config.yaml when it starts. Advisory, so any failure is
 * no warnings: 0.23.6 has no such route (404), and 1.0.0 answers 503 while the config cannot be read.
 */
export const configIssues = (profile: string): Promise<ConfigIssue[]> =>
  sdk.fetchJSON(`/api/config/issues${query({ profile })}`).then(readIssues, () => []);

// ---- Host status ---------------------------------------------------------------------------------

export interface HostStatus {
  version?: string;
  release_date?: string;
  overall?: string;
  gateway_running?: boolean;
  gateway_state?: string;
  gateway_mode?: string;
  gateway_busy?: boolean;
  gateway_platforms?: Record<string, { state?: string; error_message?: string | null; needs_attention?: boolean }>;
  active_sessions?: number;
  active_agents?: number;
  profiles?: string[];
  disk?: { pressure?: string; total_mb?: number; free_mb?: number; used_percent?: number };
  memory?: { pressure?: string; gateway_rss_mb?: number; system_total_mb?: number; system_available_mb?: number };
  components?: Record<string, { status?: string; state?: string }>;
}

export const hostStatus = () => sdk.fetchJSON<HostStatus>("/api/status");

export const restartGateway = (profile?: string) =>
  sdk.fetchJSON<Action>(`/api/gateway/restart${query({ profile })}`, { method: "POST" });

export interface UsageDay {
  day: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens?: number;
  reasoning_tokens?: number;
  estimated_cost?: number;
  actual_cost?: number;
  sessions: number;
  api_calls: number;
}

/** The last `days` days up to `today`, oldest first, with an empty day wherever the rows have none. */
export function fillDays(rows: UsageDay[], days: number, today = new Date()): UsageDay[] {
  if (!rows.length) return rows;
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const out: UsageDay[] = [];
  // Hermes counts back `days` × 24 hours from now and groups by the host's local date, so its
  // answer spans days + 1 dates: the first one is partial, from that hour to midnight.
  for (let i = days; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    out.push(byDay.get(key) ?? { day: key, input_tokens: 0, output_tokens: 0, sessions: 0, api_calls: 0 });
  }
  // Rows outside the local calendar (a server in another time zone) are kept rather than dropped.
  const missing = rows.filter((r) => !out.some((o) => o.day === r.day));
  return missing.length ? rows : out;
}

export interface Usage {
  daily: UsageDay[];
  by_model: { model: string; input_tokens: number; output_tokens: number; estimated_cost?: number; sessions: number; api_calls: number }[];
  totals: {
    total_input?: number;
    total_output?: number;
    total_cache_read?: number;
    total_reasoning?: number;
    total_estimated_cost?: number;
    total_actual_cost?: number;
    total_sessions?: number;
    total_api_calls?: number;
  };
  period_days: number;
}

export const usage = (days: number, profile?: string) =>
  sdk.fetchJSON<Usage>(`/api/analytics/usage${query({ days, profile })}`);

// ---- Making and removing bots ------------------------------------------------------------------

/** What the server takes as a profile name. It checks again, and refuses a few more names. */
const PROFILE_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const RESERVED_IDS = new Set(["hermes", "default", "test", "tmp", "root"]);
export const isValidBotId = (id: string) => PROFILE_ID.test(id) && !RESERVED_IDS.has(id);

/** "Research Bot" becomes "research-bot". */
export function botIdFrom(title: string): string {
  const id = title.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^[-_]+|[-_]+$/g, "").slice(0, 40) || "bot";
  return RESERVED_IDS.has(id) ? `${id}-bot` : id;
}

/**
 * A new profile: a copy of the default one's settings, skills and SOUL.md, or (`blank`) Hermes's own
 * settings and bundled skills. Either way the server shares the default one's keys and sign-ins
 * (`mirror_credentials`, `share_auth`, both on unless sent false), so it answers at once.
 */
export const createProfile = (id: string, soul: string, blank = false) =>
  sdk.fetchJSON<{ ok: boolean; name: string; warnings?: string[] }>(
    "/api/profiles",
    json("POST", { name: id, ...(blank ? {} : { clone_from: "default" }), ...(soul.trim() ? { soul } : {}) }),
  );

/** Deletes the profile on the host with its chats, memory, skills and keys. Not `default`. */
export const deleteProfile = (id: string) => sdk.fetchJSON(`/api/profiles/${enc(id)}`, { method: "DELETE" });

// ---- Providers: keys, accounts, custom endpoints -------------------------------------------------

/** A request that carried a key was refused: its body may repeat the key, so it is not shown. */
export class SecretRefused extends Error {
  constructor() {
    super("secret refused");
  }
}

/** Runs a call that carries a key; a 422 becomes SecretRefused, so its words never reach the screen. */
async function secret<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (httpStatus(e) === 422) throw new SecretRefused();
    throw e;
  }
}

// Only transform ASCII letters. Leave other invalid characters visible for correction.
export const normalizeEnvName = (name: string) =>
  name.replace(/[a-z]/g, c => c.toUpperCase()).replace(/\r\n|\s/g, "_");
export const validEnvName = (key: string) => /^[A-Z_][A-Z0-9_]*$/.test(key);
export const validEnvValue = (value: string) =>
  value.length > 0 && !/[\r\n\0]/.test(value) && !value.startsWith("«redacted") && value !== "***";

// Keep the exact spelling of existing names, including mixed-case keys created elsewhere.
const existingEnvName = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Only return configured names. Discard the masked value previews at the API boundary. */
export async function envNames(profile: string, signal: AbortSignal): Promise<string[]> {
  if (!profile.trim()) throw new SecretRefused();
  try {
    const rows = await sdk.fetchJSON<Record<string, { is_set: boolean; custom?: boolean }>>(
      `/api/env${query({ profile })}`, { signal, cache: "no-store" },
    );
    if (!rows || typeof rows !== "object" || Array.isArray(rows)) throw new SecretRefused();
    return Object.keys(rows).filter(key => existingEnvName.test(key) &&
      (rows[key]?.is_set !== false || rows[key].custom)).sort();
  } catch {
    throw new SecretRefused();
  }
}

/** PUT is an upsert. Check again at submit time, since the list can be stale.
 * Hermes has no atomic create-only option. Never re-create a disappeared row from Edit. */
export async function saveEnvVariable(
  profile: string, key: string, value: string, signal: AbortSignal,
  mode: "add" | "edit", confirmOverwrite: () => boolean | Promise<boolean>,
) {
  if (!(mode === "edit" ? existingEnvName.test(key) : validEnvName(key)) || !validEnvValue(value)) {
    throw new SecretRefused();
  }
  const exists = (await envNames(profile, signal)).includes(key);
  if (signal.aborted || (mode === "edit" && !exists)) throw new SecretRefused();
  if (exists && !await confirmOverwrite()) return "cancelled";
  if (signal.aborted) throw new SecretRefused();
  await changeEnvVariable(profile, key, value);
  return "saved";
}

export async function deleteEnvVariable(profile: string, key: string) {
  if (!profile.trim() || !existingEnvName.test(key)) throw new SecretRefused();
  await changeEnvVariable(profile, key);
}

async function changeEnvVariable(profile: string, key: string, value?: string) {
  const deleting = value === undefined;
  try {
    const result = await sdk.fetchJSON<{ ok: boolean; key?: string; removed?: boolean; found?: boolean }>(
      `/api/env${query({ profile })}`,
      deleting ? json("DELETE", { key, profile }) : json("PUT", { key, value, profile }),
    );
    if (result?.ok !== true || (result.key !== undefined && result.key !== key) ||
        (deleting && (result.removed === false || result.found === false))) throw new SecretRefused();
  } catch {
    // Even a non-validation failure can echo the submitted value.
    throw new SecretRefused();
  }
}

/** A provider that takes an API key. Only whether it is set: the preview the server sends is dropped here. */
export interface KeyProvider {
  slug: string;
  label: string;
  variable: string;
  isSet: boolean;
  url: string | null;
}

export async function keyProviders(profile: string): Promise<KeyProvider[]> {
  const raw = await sdk.fetchJSON<Record<string, Record<string, unknown>>>(`/api/env${query({ profile })}`);
  const out: KeyProvider[] = [];
  for (const [variable, row] of Object.entries(raw ?? {})) {
    if (row?.category !== "provider" || row.provider_primary !== true || typeof row.provider !== "string" || !row.provider) continue;
    out.push({
      slug: row.provider,
      label: typeof row.provider_label === "string" && row.provider_label ? row.provider_label : row.provider,
      variable,
      isSet: row.is_set === true,
      url: typeof row.url === "string" && /^https?:\/\//i.test(row.url) ? row.url : null,
    });
  }
  return out.sort((a, b) => Number(b.isSet) - Number(a.isSet) || a.label.toLowerCase().localeCompare(b.label.toLowerCase()));
}

export interface Checked {
  ok: boolean;
  reachable: boolean;
  message: string;
  models?: string[];
  resolved_base_url?: string | null;
}

/** Tries a key without saving it. Most providers cannot be tried; that never blocks saving. */
export const checkKey = (variable: string, value: string) =>
  secret(() => sdk.fetchJSON<Checked>("/api/providers/validate", json("POST", { key: variable, value })));

export const setKey = (profile: string, variable: string, value: string) =>
  secret(() => sdk.fetchJSON(`/api/env${query({ profile })}`, json("PUT", { key: variable, value, profile, provider_setup: true })));

/** A server that read the key at start goes on using it until it restarts. */
export const removeKey = (profile: string, variable: string) =>
  sdk.fetchJSON(`/api/env${query({ profile })}`, json("DELETE", { key: variable, profile }));

export interface Account {
  id: string;
  name: string;
  flow: "device_code" | "external" | "pkce" | string;
  cliCommand: string;
  docsUrl: string | null;
  disconnectable: boolean;
  disconnectHint: string | null;
  loggedIn: boolean;
  sourceLabel: string | null;
  error: string | null;
}

/** Accounts signed in to rather than keyed. Token previews are dropped. Nous needs a hand-off the browser cannot do. */
export async function accounts(profile: string): Promise<Account[]> {
  const raw = await sdk.fetchJSON<{ providers?: Record<string, any>[] }>(`/api/providers/oauth${query({ profile })}`);
  return (raw?.providers ?? [])
    .filter((p) => typeof p?.id === "string" && p.id.toLowerCase() !== "nous")
    .map((p) => ({
      id: p.id,
      name: typeof p.name === "string" && p.name ? p.name : p.id,
      flow: String(p.flow ?? ""),
      cliCommand: typeof p.cli_command === "string" ? p.cli_command : "",
      docsUrl: typeof p.docs_url === "string" && /^https?:\/\//i.test(p.docs_url) ? p.docs_url : null,
      disconnectable: p.disconnectable === true,
      disconnectHint: typeof p.disconnect_hint === "string" ? p.disconnect_hint : null,
      loggedIn: p.status?.logged_in === true,
      sourceLabel: typeof p.status?.source_label === "string" ? p.status.source_label : null,
      error: typeof p.status?.error === "string" ? p.status.error : null,
    }));
}

export interface SignIn {
  session_id: string;
  flow: string;
  user_code?: string;
  verification_url?: string;
  auth_url?: string;
  expires_in?: number;
}

export const startSignIn = (profile: string, id: string) =>
  sdk.fetchJSON<SignIn>(`/api/providers/oauth/${enc(id)}/start${query({ profile })}`, { method: "POST" });
/** Waits up to 15 s on the server for the user to finish. */
export const pollSignIn = (profile: string, id: string, session: string) =>
  sdk.fetchJSON<{ status: string; error_message?: string | null }>(
    `/api/providers/oauth/${enc(id)}/poll/${enc(session)}${query({ wait: 15, profile })}`,
  );
export const cancelSignIn = (profile: string, session: string) =>
  sdk.fetchJSON(`/api/providers/oauth/sessions/${enc(session)}${query({ profile })}`, { method: "DELETE" });
export const disconnectAccount = (profile: string, id: string) =>
  sdk.fetchJSON(`/api/providers/oauth/${enc(id)}${query({ profile })}`, { method: "DELETE" });

export interface Endpoint {
  id: string;
  name: string;
  base_url: string;
  model: string;
  has_api_key?: boolean;
  is_current?: boolean;
}

export const endpoints = (profile: string) =>
  sdk.fetchJSON<{ endpoints: Endpoint[]; current?: { provider: string; model: string; base_url: string } }>(
    `/api/providers/custom-endpoints${query({ profile })}`,
  );
/** The server makes the probe, so `localhost` means the Hermes host. */
export const checkEndpoint = (baseUrl: string, model: string, key: string) =>
  secret(() => sdk.fetchJSON<Checked>("/api/providers/custom-endpoints/validate", json("POST", { name: "", base_url: baseUrl, model, api_key: key, api_mode: "" })));
export const addEndpoint = (profile: string, name: string, baseUrl: string, model: string, key: string) =>
  secret(() =>
    sdk.fetchJSON<{ ok: boolean; id: string }>(
      `/api/providers/custom-endpoints${query({ profile })}`,
      json("POST", { id: "", name, base_url: baseUrl, model, api_key: key || null, api_mode: "", discover_models: true, make_default: false }),
    ),
  );
export const activateEndpoint = (profile: string, id: string) =>
  sdk.fetchJSON(`/api/providers/custom-endpoints/${enc(id)}/activate${query({ profile })}`, { method: "POST" });
export const removeEndpoint = (profile: string, id: string) =>
  sdk.fetchJSON(`/api/providers/custom-endpoints/${enc(id)}${query({ profile })}`, { method: "DELETE" });

// ---- Helper models -----------------------------------------------------------------------------

export interface HelperSlot {
  task: string;
  provider: string;
  model: string;
  reasoning_effort?: string | null;
  label?: string;
  hint?: string;
  plugin?: string;
}

export const helperModels = (profile: string) =>
  sdk.fetchJSON<{ tasks: HelperSlot[]; main: { provider: string; model: string } }>(`/api/model/auxiliary${query({ profile })}`);

/** One slot. Never an empty task: that writes every slot at once. */
export function setHelperModel(profile: string, task: string, provider: string, model: string) {
  if (!task.trim()) throw new Error("helper task required");
  const auto = provider === "auto";
  return sdk.fetchJSON(
    `/api/model/set${query({ profile })}`,
    json("POST", { scope: "auxiliary", task, provider, model: auto ? "" : model, ...(auto ? { reasoning_effort: null } : {}), profile }),
  );
}

export const resetHelperModels = (profile: string) =>
  sdk.fetchJSON(`/api/model/set${query({ profile })}`, json("POST", { scope: "auxiliary", task: "__reset__", provider: "", model: "", profile }));

// ---- Plugins -----------------------------------------------------------------------------------

export interface Plugin {
  name: string;
  version?: string;
  description?: string;
  source?: string;
  path?: string;
  runtime_status?: "enabled" | "disabled" | "inactive" | string | null;
  user_hidden?: boolean;
}

const bundled = (plugin: Plugin) => Number(plugin.source === "bundled");

/**
 * The plugins of the profile the gateway itself runs as: no profile, because switching takes none.
 * Installed ones first: Hermes lists them after the fifty or so that it comes with.
 */
export const plugins = () =>
  sdk.fetchJSON<{ plugins: Plugin[] }>("/api/dashboard/plugins/hub")
    .then((r) => (r.plugins ?? []).filter((p) => !p.user_hidden).sort((a, b) => bundled(a) - bundled(b)));

/** Enabling loads the plugin's code into the running server at once; disabling can wait for a restart. */
export const setPluginEnabled = (name: string, enabled: boolean) =>
  sdk.fetchJSON<{ restart_required?: boolean }>(`/api/dashboard/agent-plugins/${name.split("/").map(enc).join("/")}/${enabled ? "enable" : "disable"}`, json("POST", {}));

type Rpc = Pick<Gateway, "call">;

/** A plugin as `plugins.manage` lists it, with the settings its manifest declares. */
export interface PluginRow {
  key: string;
  install_dir?: string;
  settings_schema?: { key: string; type: string; label?: string; description?: string; value?: unknown; default?: unknown }[] | null;
}

/** An on/off setting of a plugin. */
export interface PluginSwitch {
  plugin: string;
  key: string;
  label: string;
  description?: string;
  on: boolean;
}

/** Of the same profile as `plugins`, so none is named here either. Empty on a Hermes without the method. */
export async function pluginRows(rpc: Rpc): Promise<PluginRow[]> {
  try {
    return (await rpc.call<{ plugins?: PluginRow[] }>("plugins.manage", { action: "list" })).plugins ?? [];
  } catch (e) {
    if (e instanceof RpcError && e.code === -32601) return [];
    throw e;
  }
}

const switchesOf = (row?: PluginRow | null): PluginSwitch[] =>
  (row?.settings_schema ?? [])
    .filter((field) => field.type === "boolean")
    .map((field) => ({
      plugin: row!.key,
      key: field.key,
      label: field.label || field.key,
      description: field.description,
      on: (field.value ?? field.default) === true,
    }));

/** The switches under an enabled plugin. REST rows have no key and two plugins can share a name, so the folder tells which row it is. */
export const pluginSwitches = (plugin: Plugin, rows: PluginRow[]): PluginSwitch[] =>
  plugin.runtime_status === "enabled"
    ? switchesOf(rows.find((row) => (plugin.path ? row.install_dir === plugin.path : row.key === plugin.name)))
    : [];

/** Only this setting changes: an answer can be older than another setting's write. */
export const withPluginSwitch = (rows: PluginRow[], saved: PluginSwitch): PluginRow[] =>
  rows.map((row) => row.key !== saved.plugin ? row : {
    ...row,
    settings_schema: row.settings_schema?.map((field) => (field.key === saved.key ? { ...field, value: saved.on } : field)),
  });

/** `show` gets the new value while the write runs and null after it; `saved` gets what Hermes kept, and nothing when it failed. */
export async function setPluginSwitch(
  rpc: Rpc, setting: PluginSwitch, on: boolean, show: (on: boolean | null) => void, saved: (setting: PluginSwitch) => void,
) {
  show(on);
  try {
    const reply = await rpc.call<{ plugin?: PluginRow | null }>("plugins.manage", {
      action: "settings", key: setting.plugin, values: { [setting.key]: on },
    });
    saved(switchesOf(reply.plugin).find((field) => field.key === setting.key) ?? { ...setting, on });
  } finally {
    show(null);
  }
}

/** What a plugin's row says after it was switched. */
export const pluginNote = (enabled: boolean, reply: { restart_required?: boolean } | null) =>
  reply?.restart_required ? t.pluginRestart : enabled ? t.pluginEnabled : t.pluginDisabled;

/** A browser (PKCE) sign-in: the code or callback URL the provider showed. Errors may echo it, so only the status is passed on. */
export async function submitSignIn(profile: string, id: string, session: string, code: string) {
  try {
    return await sdk.fetchJSON<{ status: string }>(
      `/api/providers/oauth/${enc(id)}/submit${query({ profile })}`,
      json("POST", { session_id: session, code, profile }),
    );
  } catch (e) {
    throw new SecretRefused();
  }
}

// ---- Defaults for new chats: thinking level and reply speed ---------------------------------------

export interface AgentDefaults {
  reasoning: string;
  speed: string;
}

/**
 * The profile's thinking level and reply speed for new chats. The config read here can hold filled-in
 * secrets, so only these two fields are taken and the rest is not kept.
 */
export async function agentDefaults(profile: string): Promise<AgentDefaults> {
  const raw = await sdk.fetchJSON<Record<string, unknown>>(`/api/config${query({ profile })}`);
  const agent = (raw?.agent ?? {}) as Record<string, unknown>;
  return {
    reasoning: typeof agent.reasoning_effort === "string" ? agent.reasoning_effort : "",
    speed: typeof agent.service_tier === "string" ? agent.service_tier : "",
  };
}

/**
 * The profile's `terminal.backend` as its config holds it, or undefined when the config has none.
 * Nothing else of the config is kept.
 */
export async function terminalBackend(profile?: string | null): Promise<unknown> {
  return (await terminalUploadSettings(profile)).backend;
}

/** Keep only the terminal location and mount specs for the selected profile. */
export async function terminalUploadSettings(profile?: string | null) {
  const raw = await sdk.fetchJSON<Record<string, unknown>>(`/api/config${query({ profile })}`);
  const terminal = raw?.terminal as Record<string, unknown> | undefined;
  return { backend: terminal?.backend, volumes: terminal?.docker_volumes };
}

/** Saves one default. The server merges it into the profile's config; nothing else is sent. */
export const setAgentDefault = (profile: string, key: "reasoning_effort" | "service_tier", value: string) =>
  sdk.fetchJSON(`/api/config${query({ profile, preserve_language: true })}`, json("PUT", { profile, config: { agent: { [key]: value } } }));

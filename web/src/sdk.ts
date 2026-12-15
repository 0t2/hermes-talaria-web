// Signed-in calls to the Hermes gateway Talaria is served next to. Both are at one address, so the
// gateway's sign-in cookie rides along; a server that hands the page a session token instead gets that.

declare global {
  interface Window {
    __HERMES_SESSION_TOKEN__?: string;
  }
}

const TOKEN_HEADER = "X-Hermes-Session-Token";

/** Keep just enough of a refusal to retry a fenced write. A response may echo a secret. */
export class HttpError extends Error {
  readonly movedFence: boolean;

  constructor(readonly status: number, body: unknown, readonly request = "") {
    super(`HTTP ${status} ${request}`.trim());
    this.movedFence = status === 409 && /\b(revision_conflict|stale_generation|mutation_identity_required)\b/.test(JSON.stringify(body));
  }
}

/** No usable API reply. A proxy's 404, for example, does not mean the chat was deleted. */
export class ApiUnavailable extends Error {
  constructor(readonly request: string, readonly responseStatus?: number) {
    super(responseStatus ? `HTTP ${responseStatus} ${request}` : request);
  }
}

export class SignedOutError extends HttpError {}

/**
 * Only the signed-in list and the session check speak for REST as a whole. A public status page,
 * a missing optional route or a working ticket endpoint says nothing about the other routes.
 * The notice feed also reads other bots' lists. A deleted bot must not take the active one
 * offline, or a healthy neighbour hide its outage. A slow reply cannot undo a newer check.
 */
class Availability {
  offline = false;
  private last = 0;
  private listeners = new Set<(offline: boolean) => void>();

  report(order: number, offline: boolean) {
    if (order <= this.last) return;
    this.last = order;
    if (offline === this.offline) return;
    this.offline = offline;
    this.listeners.forEach((listener) => listener(offline));
  }

  onChange(listener: (offline: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export const availability = new Availability();
let check = 0;

/** No query (file paths, search words), OAuth flow ids or chat ids in a displayed request. */
function requestName(method: string, path: string): string {
  const route = path.replace(
    /^(\/api\/(?:providers\/oauth\/(?:sessions|[^/]+\/poll)|mcp\/oauth\/flows|sessions(?!\/search$)|profiles|cron\/jobs|actions))\/[^/]+/,
    "$1/…",
  );
  return `${method} ${route.slice(0, 120)}`;
}

/**
 * Sign-in is shared by JSON calls, downloads and HEAD. For a JSON call, only a decoded API
 * reply can establish the session. A misrouted proxy can serve its own HTML with any status.
 */
async function readApi(url: string, init: RequestInit | undefined, kind: "download" | "json" | "otherProfile") {
  const json = kind !== "download";
  const path = url.split(/[?#]/, 1)[0];
  const method = init?.method?.toUpperCase() ?? "GET";
  const request = requestName(method, path);
  const order = kind !== "otherProfile" && method === "GET" && (path === "/api/sessions" || path === "/api/auth/me") ? ++check : 0;
  const headers = new Headers(init?.headers);
  const token = window.__HERMES_SESSION_TOKEN__;
  if (token && !headers.has(TOKEN_HEADER)) headers.set(TOKEN_HEADER, token);
  const unavailable = (status?: number): never => {
    availability.report(order, true);
    throw new ApiUnavailable(request, status);
  };

  let response: Response | undefined;
  let body: unknown;
  try {
    response = await fetch(url, { ...init, headers, credentials: "include", mode: "same-origin" });
    const html = /^(text\/html|application\/xhtml\+xml)\b/i.test(response.headers.get("Content-Type") ?? "");
    if (html && (json || !response.ok || !response.headers.has("Content-Disposition"))) {
      void response.body?.cancel().catch(() => {});
      return unavailable(response.status);
    }
    if (json || response.status === 401) {
      if (response.ok) body = await response.json();
      else {
        const text = await response.text();
        if (text.trimStart().startsWith("<")) return unavailable(response.status);
        try {
          body = JSON.parse(text);
        } catch {
          // Some optional routes return a plain 404 or 405. Only a real session reply
          // may clear the remembered chat or confirm that a Bot Chat is gone.
          if (order || path.startsWith("/api/sessions/") || response.status >= 500) return unavailable(response.status);
        }
      }
    }
  } catch (error) {
    if (error instanceof ApiUnavailable || (error instanceof Error && error.name === "AbortError")) throw error;
    return unavailable(response?.status);
  }

  if (response.status === 401 && await signIn(body)) throw new SignedOutError(401, null, request);
  // A generic proxy 404 must never clear the last chat or make a bot start a new one.
  if (method === "GET" && response.status === 404 && /^\/api\/sessions\/[^/]+(?:\/messages)?$/.test(path) &&
      (body as { detail?: unknown } | null)?.detail !== "Session not found") return unavailable(404);
  if (order && !response.ok) {
    // A healthy gateway can report a busy session store. Keep the cached list in that case.
    const problem = body as { detail?: unknown; error?: unknown } | null;
    const storeError = path === "/api/sessions" && response.status === 503 &&
      (problem?.error === "state_db_corrupt" || String(problem?.detail).startsWith("Session store is "));
    if (!storeError && [404, 502, 503, 504].includes(response.status)) return unavailable(response.status);
  }
  if (response.ok) {
    const fields = body as { ticket?: unknown; user_id?: unknown; sessions?: unknown } | null;
    if (json && (
      (path === "/api/auth/me" && typeof fields?.user_id !== "string") ||
      (path === "/api/sessions" && !Array.isArray(fields?.sessions)) ||
      ((path === "/api/auth/ws-ticket" || path === "/api/webapp/socket-ticket") && (typeof fields?.ticket !== "string" || !fields.ticket.trim()))
    )) return unavailable(response.status);
    availability.report(order, false);
    if (kind !== "otherProfile" && path !== "/api/status") session.answered();
  }
  return { response, body, request };
}

/** Downloads and HEAD probes. A HEAD caller decides what the status means for that file. */
async function authedFetch(url: string, init?: RequestInit): Promise<Response> {
  const { response, request } = await readApi(url, init, "download");
  if (!response.ok && init?.method !== "HEAD") throw new HttpError(response.status, null, request);
  return response;
}

/** A refusal a route has to interpret itself, for example whether an in-place rename exists. */
async function jsonReply(url: string, init?: RequestInit) {
  return readApi(url, init, "json");
}

async function fetchJSON<T = unknown>(url: string, { otherProfile, ...init }: RequestInit & { otherProfile?: boolean } = {}): Promise<T> {
  const { response, body, request } = await readApi(url, init, otherProfile ? "otherProfile" : "json");
  if (!response.ok) throw new HttpError(response.status, body, request);
  return body as T;
}

/** The socket can outlive the sign-in. Ask while the tab is visible and on a manual retry. */
async function checkSession(): Promise<void> {
  await fetchJSON("/api/auth/me", { cache: "no-store", signal: AbortSignal.timeout(10_000) }).catch(() => {});
}

/**
 * Where a 401's `login_url` leads: Hermes's sign-in page at this address, with the way back in
 * `next`. Null for anything that resolves to another site (`//host`, `/\host`, a full URL elsewhere):
 * that page would be handed the way back.
 */
export function loginTarget(loginUrl: unknown, origin: string, back: string): string | null {
  if (typeof loginUrl !== "string" || !loginUrl) return null;
  let url: URL;
  try {
    url = new URL(loginUrl, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  url.searchParams.set("next", back);
  return url.toString();
}

/**
 * Whether the sign-in is still good. A page that has shown nothing yet goes straight to the
 * sign-in page; one that has is told instead (`onChange`), so that a poll in the background never
 * throws away a message being written or a file being edited.
 */
export class SessionWatch {
  /** The sign-in page to offer, once the session is gone. */
  signedOut: string | null = null;
  private seen = false;
  private listeners = new Set<(signedOut: string | null) => void>();

  /** A signed-in call was answered: the session works (again). */
  answered() {
    this.seen = true;
    this.set(null);
  }

  /** A call was refused for want of a session. True when the page should leave for `target` at once. */
  refused(target: string): boolean {
    if (!this.seen) return true;
    this.set(target);
    return false;
  }

  onChange(listener: (signedOut: string | null) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private set(value: string | null) {
    if (this.signedOut === value) return;
    this.signedOut = value;
    this.listeners.forEach((listener) => listener(value));
  }
}

export const session = new SessionWatch();

/**
 * A 401's body. Not signed in, or the sign-in ran out: Hermes's sign-in page, at once or when the
 * user asks. True when that is what the 401 said and the page stays.
 */
async function signIn(reply: unknown): Promise<boolean> {
  const body = reply as { error?: string; login_url?: string } | null;
  // Any other 401 is the answer to this one call (a permission, say) and goes to the caller.
  if (!body?.login_url || (body.error !== "unauthenticated" && body.error !== "session_expired")) return false;
  const back = window.location.pathname + window.location.search + window.location.hash;
  const target = loginTarget(body.login_url, window.location.origin, back);
  if (!target) return false;
  if (!session.refused(target)) return true;
  window.location.assign(target);
  // The page is leaving: nothing after this call should run.
  return new Promise(() => {});
}

const TICKET_TIMEOUT_MS = 10_000;

/**
 * The URL of a WebSocket route, with what signs it in: a single-use ticket, or the session token.
 * A socket that Hermes opens only with a ticket minted for it (`socket`, such as `host-terminal`)
 * gets one from the Webapp's `/api/webapp/socket-ticket`, and never the session token.
 */
async function buildWsUrl(path: string, params?: Record<string, string>, socket?: string): Promise<string> {
  const query = new URLSearchParams(params);
  const token = window.__HERMES_SESSION_TOKEN__;
  if (socket) {
    const reply = await fetchJSON<{ ticket: string }>(`/api/webapp/socket-ticket?${new URLSearchParams({ socket })}`, { method: "POST", signal: AbortSignal.timeout(TICKET_TIMEOUT_MS) });
    query.set("ticket", reply.ticket);
  } else if (token) query.set("token", token);
  // Bounded: a hung ticket request would hold the reconnect that waits for it.
  else query.set("ticket", (await fetchJSON<{ ticket: string }>("/api/auth/ws-ticket", { method: "POST", signal: AbortSignal.timeout(TICKET_TIMEOUT_MS) })).ticket);
  return socketUrl(path, query);
}

/**
 * The same-origin URL of a WebSocket route that a ticket of its own signs in (a bot screen's
 * `display_ticket`), with nothing added.
 */
function socketUrl(path: string, params?: Record<string, string> | URLSearchParams): string {
  const query = new URLSearchParams(params);
  return `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}${path}?${query}`;
}

export const sdk = { fetchJSON, jsonReply, authedFetch, buildWsUrl, socketUrl, checkSession };

// Which bot's (profile's) chats Talaria shows. Picked in Talaria's own switcher and sent as the
// native `profile` param on every call, the way the apps do. A `?profile=` in the address wins
// over a pick made before it was there.
const PICK_KEY = "talaria:profile";
interface Pick {
  /** The bot picked in Talaria. */
  name: string;
  /** The address's `?profile=` when it was picked. */
  url: string;
}

function urlProfile(): string {
  return new URLSearchParams(window.location.search).get("profile") ?? "";
}

function readPick(): Pick | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(PICK_KEY) ?? "null");
    return value && typeof value.name === "string" && typeof value.url === "string" ? value : null;
  } catch {
    return null;
  }
}

let pick: Pick | null | undefined;

/** The profile the address names (`?profile=`), or undefined when it names none. */
export function dashboardProfile(): string | undefined {
  return urlProfile() || undefined;
}

/** The bot Talaria shows: its own pick, else the address's `?profile=`; undefined for the launch profile. */
export function selectedProfile(): string | undefined {
  if (pick === undefined) pick = readPick();
  const url = urlProfile();
  if (pick && (!url || url === pick.url)) return pick.name || undefined;
  return url || undefined;
}

/** Picks the bot Talaria shows, for this browser. False when storage is blocked: the pick would not survive a reload. */
export function setSelectedProfile(name: string): boolean {
  pick = { name, url: urlProfile() };
  try {
    window.localStorage.setItem(PICK_KEY, JSON.stringify(pick));
    return true;
  } catch {
    return false;
  }
}

// The chat on screen can belong to another profile than the list: a bot's Bot Chat lives in that
// bot's own profile. Calls about the open chat use `chatProfile()`; list calls keep the switcher's.
let chatOverride: { profile: string | undefined } | null = null;

/** `null` follows the switcher again. */
export function setChatProfile(profile: string | null) {
  chatOverride = profile === null ? null : { profile };
}

export function chatProfile(): string | undefined {
  return chatOverride ? chatOverride.profile : selectedProfile();
}

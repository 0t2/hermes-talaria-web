// Signed-in calls to the Hermes gateway Talaria is served next to. Both are at one address, so the
// gateway's sign-in cookie rides along; a server that hands the page a session token instead gets that.

declare global {
  interface Window {
    __HERMES_SESSION_TOKEN__?: string;
  }
}

const TOKEN_HEADER = "X-Hermes-Session-Token";

/** A reply that was not 2xx. The message is `<status>: <body>`, which util.ts `errorText` reads. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    body: string,
  ) {
    super(`${status}: ${body}`);
  }
}

/**
 * A call refused because the sign-in is gone, on a page that stays (see `SessionWatch`). The banner
 * says so, so what shows errors gives a short sentence for it, not the reply (util.ts `message`).
 */
export class SignedOutError extends HttpError {}

/** Hermes answers these to anyone, so a reply from one says nothing about the session. */
const PUBLIC_PATHS = new Set(["/api/status"]);

async function authedFetch(url: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  const token = window.__HERMES_SESSION_TOKEN__;
  if (token && !headers.has(TOKEN_HEADER)) headers.set(TOKEN_HEADER, token);
  // After `...init`, so no caller sends the cookie to another origin.
  const response = await fetch(url, { ...init, headers, credentials: "include", mode: "same-origin" });
  if (response.status === 401) {
    const body = await response.clone().text().catch(() => "");
    if (await signIn(body)) throw new SignedOutError(401, body);
  } else if (response.ok && !PUBLIC_PATHS.has(url.split("?")[0])) session.answered();
  return response;
}

/**
 * Asks Hermes who is signed in: the cheapest signed-in call there is. Nothing else may be asking
 * over HTTP for a long while (the chat and the lists run on the socket, which outlives the
 * sign-in), so this is how a sign-in that ran out, or came back in another tab, gets noticed.
 */
async function checkSession(): Promise<void> {
  await authedFetch("/api/auth/me").catch(() => {});
}

async function fetchJSON<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  const response = await authedFetch(url, init);
  if (!response.ok) throw new HttpError(response.status, await response.text().catch(() => response.statusText));
  return response.json();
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
async function signIn(text: string): Promise<boolean> {
  let body: { error?: string; login_url?: string } | null = null;
  try {
    body = JSON.parse(text);
  } catch {
    // Not the gate's reply.
  }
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
    const reply = await fetchJSON<{ ticket?: unknown }>(`/api/webapp/socket-ticket?${new URLSearchParams({ socket })}`, { method: "POST", signal: AbortSignal.timeout(TICKET_TIMEOUT_MS) });
    if (typeof reply?.ticket !== "string" || !reply.ticket) throw new HttpError(502, "No ticket in Hermes's answer");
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

export const sdk = { fetchJSON, authedFetch, buildWsUrl, socketUrl, checkSession };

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

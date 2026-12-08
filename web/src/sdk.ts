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

function authedFetch(url: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  const token = window.__HERMES_SESSION_TOKEN__;
  if (token && !headers.has(TOKEN_HEADER)) headers.set(TOKEN_HEADER, token);
  // After `...init`, so no caller sends the cookie to another origin.
  return fetch(url, { ...init, headers, credentials: "include", mode: "same-origin" });
}

async function fetchJSON<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  const response = await authedFetch(url, init);
  if (response.status === 401) await signIn(response.clone());
  if (!response.ok) throw new HttpError(response.status, await response.text().catch(() => response.statusText));
  return response.json();
}

/** Not signed in, or the sign-in ran out: off to the gateway's sign-in page, and back here after it. */
async function signIn(response: Response): Promise<void> {
  const body = (await response.json().catch(() => null)) as { error?: string; login_url?: string } | null;
  // Any other 401 is the answer to this one call (a permission, say) and goes to the caller.
  if (!body?.login_url || (body.error !== "unauthenticated" && body.error !== "session_expired")) return;
  // Only a path of this address: a sign-in page elsewhere would be handed the way back.
  if (!/^\/(?!\/)/.test(body.login_url)) return;
  const back = window.location.pathname + window.location.search + window.location.hash;
  const url = new URL(body.login_url, window.location.origin);
  url.searchParams.set("next", back);
  window.location.assign(url.toString());
  // The page is leaving: nothing after this call should run.
  await new Promise(() => {});
}

/** The URL of a WebSocket route, with what signs it in: a single-use ticket, or the session token. */
async function buildWsUrl(path: string, params?: Record<string, string>): Promise<string> {
  const query = new URLSearchParams(params);
  const token = window.__HERMES_SESSION_TOKEN__;
  if (token) query.set("token", token);
  else query.set("ticket", (await fetchJSON<{ ticket: string }>("/api/auth/ws-ticket", { method: "POST" })).ticket);
  return `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}${path}?${query}`;
}

export const sdk = { fetchJSON, authedFetch, buildWsUrl };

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

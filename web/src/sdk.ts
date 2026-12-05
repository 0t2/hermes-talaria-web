// The parts of the dashboard's plugin SDK this plugin uses.
// Contract: hermes-agent web/src/plugins/sdk.d.ts. Auth always goes through these helpers:
// they handle both the loopback session token and the signed-in cookie / WebSocket ticket.

export interface PluginSDK {
  sdkVersion: string;
  React: typeof import("react");
  fetchJSON: <T = unknown>(url: string, init?: RequestInit) => Promise<T>;
  authedFetch: (url: string, init?: RequestInit) => Promise<Response>;
  buildWsUrl: (path: string, params?: Record<string, string>) => Promise<string>;
}

interface PluginRegistry {
  register(name: string, component: unknown): void;
}

declare global {
  interface Window {
    __HERMES_PLUGIN_SDK__?: PluginSDK;
    __HERMES_PLUGINS__?: PluginRegistry;
  }
}

export const sdk = window.__HERMES_PLUGIN_SDK__ as PluginSDK;
export const registry = window.__HERMES_PLUGINS__;

// Which bot's (profile's) chats Talaria shows. Picked in Talaria's own switcher and sent as the
// native `profile` param on every call, the way the apps do: the dashboard stays on the profile
// Talaria is installed in, so its `?profile=` is not changed (dashboard plugins are per profile,
// and the page would leave Talaria). A `?profile=` the dashboard's own switcher sets later wins.
const PICK_KEY = "talaria:profile";
interface Pick {
  /** The bot picked in Talaria. */
  name: string;
  /** The dashboard's `?profile=` when it was picked. */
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

/** The profile the dashboard itself shows (`?profile=`), or undefined when the URL names none. */
export function dashboardProfile(): string | undefined {
  return urlProfile() || undefined;
}

/** The bot Talaria shows: its own pick, else the dashboard's `?profile=`; undefined for the launch profile. */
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

/** `null` follows the dashboard's switcher again. */
export function setChatProfile(profile: string | null) {
  chatOverride = profile === null ? null : { profile };
}

export function chatProfile(): string | undefined {
  return chatOverride ? chatOverride.profile : selectedProfile();
}

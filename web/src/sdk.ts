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

/** The profile the dashboard's switcher selected (`?profile=`), or undefined for the launch profile. */
export function selectedProfile(): string | undefined {
  const value = new URLSearchParams(window.location.search).get("profile");
  return value ? value : undefined;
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

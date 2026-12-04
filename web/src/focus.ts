// Focus mode: one conversation instead of the tabs, a bot's Bot Chat or a group chat. Kept in this
// browser only. Android: ui/minimal/MinimalTarget.kt and docs/fork-ui.md "Minimal mode".
import { useEffect, useState } from "./react";
import { selectedProfile } from "./sdk";

const KEY = "talaria:focus";
const listeners = new Set<() => void>();

export type FocusTarget = { kind: "bot"; profile: string } | { kind: "room"; id: string; name: string };

export function focusOn(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setFocusOn(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // Not remembered.
  }
  listeners.forEach((fn) => fn());
}

export function useFocusMode(): boolean {
  const [, bump] = useState(0);
  useEffect(() => {
    const update = () => bump((n) => n + 1);
    listeners.add(update);
    window.addEventListener("storage", update);
    return () => {
      listeners.delete(update);
      window.removeEventListener("storage", update);
    };
  }, []);
  return focusOn();
}

const targetKey = () => `talaria:focus-target:${selectedProfile() ?? ""}`;

export function encodeTarget(target: FocusTarget): string {
  return target.kind === "bot" ? `bot:${target.profile}` : `room:${target.id}|${target.name}`;
}

export function decodeTarget(value: string | null | undefined): FocusTarget | null {
  if (!value) return null;
  if (value.startsWith("bot:")) {
    const profile = value.slice(4);
    return profile ? { kind: "bot", profile } : null;
  }
  if (value.startsWith("room:")) {
    const rest = value.slice(5);
    const bar = rest.indexOf("|");
    const id = bar < 0 ? rest : rest.slice(0, bar);
    return id ? { kind: "room", id, name: bar < 0 ? "" : rest.slice(bar + 1) } : null;
  }
  return null;
}

/** The last conversation chosen in focus mode, on this dashboard profile. */
export function readFocusTarget(): FocusTarget | null {
  try {
    return decodeTarget(localStorage.getItem(targetKey()));
  } catch {
    return null;
  }
}

export function saveFocusTarget(target: FocusTarget) {
  try {
    localStorage.setItem(targetKey(), encodeTarget(target));
  } catch {
    // Opens on the bot in use next time.
  }
}

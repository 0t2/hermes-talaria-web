// Light, dark, or whatever the system uses. Kept in this browser only.
import { useEffect, useState } from "./react";
import { t } from "./strings";

export type ThemeChoice = "system" | "light" | "dark";
const KEY = "talaria:theme";
const listeners = new Set<() => void>();

export function themeChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system";
  }
}

export function setThemeChoice(choice: ThemeChoice) {
  try {
    if (choice === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    // Not remembered.
  }
  listeners.forEach((fn) => fn());
}

const media = () => window.matchMedia("(prefers-color-scheme: dark)");

/** Whether the page is drawn dark now. Diagrams read it when they draw. */
export const isDark = () => {
  const choice = themeChoice();
  return choice === "dark" || (choice === "system" && media().matches);
};

/** Follows the user's choice and, for "system", the system's setting as it changes. */
export function useTheme(): { choice: ThemeChoice; dark: boolean } {
  const [, bump] = useState(0);
  useEffect(() => {
    const update = () => bump((n) => n + 1);
    const query = media();
    listeners.add(update);
    query.addEventListener("change", update);
    window.addEventListener("storage", update);
    return () => {
      listeners.delete(update);
      query.removeEventListener("change", update);
      window.removeEventListener("storage", update);
    };
  }, []);
  return { choice: themeChoice(), dark: isDark() };
}

// One set of listeners for every caller of useDark (each reply's Markdown uses it), so a long
// chat does not add a media and a storage listener per message, and a storage write in another
// tab that leaves the theme as it was re-renders nothing.
const darkSubscribers = new Set<(dark: boolean) => void>();
let lastDark = false;
let stopWatching: (() => void) | null = null;

function checkDark() {
  const now = isDark();
  if (now === lastDark) return;
  lastDark = now;
  darkSubscribers.forEach((fn) => fn(now));
}

function subscribeDark(fn: (dark: boolean) => void): () => void {
  darkSubscribers.add(fn);
  if (!stopWatching) {
    lastDark = isDark();
    const query = media();
    listeners.add(checkDark);
    query.addEventListener("change", checkDark);
    window.addEventListener("storage", checkDark);
    stopWatching = () => {
      listeners.delete(checkDark);
      query.removeEventListener("change", checkDark);
      window.removeEventListener("storage", checkDark);
    };
  }
  return () => {
    darkSubscribers.delete(fn);
    if (darkSubscribers.size === 0 && stopWatching) {
      stopWatching();
      stopWatching = null;
    }
  };
}

/** Whether the page is drawn dark, re-rendering only when that changes. */
export function useDark(): boolean {
  const [dark, setDark] = useState(isDark);
  useEffect(() => {
    const off = subscribeDark(setDark);
    // It may have changed between the render and now; an unchanged value renders nothing.
    setDark(isDark());
    return off;
  }, []);
  return dark;
}

export const themeLabel = (choice: ThemeChoice) => (choice === "light" ? t.themeLight : choice === "dark" ? t.themeDark : t.themeSystem);

// Which font the page's text is set in. Kept in this browser only, as the theme and the text size are.
//
// Three layers, each a family put in front of the system's own fonts, which always end the list:
//   a preset     the system's fonts (the default), its serif or its monospace: nothing is downloaded;
//   a font by name, installed on the reader's computer;
//   a family from Google Fonts, only after the reader turns that on (googleFont.ts loads it).
// The choice becomes one property, `--tl-font` on `.tl-root` (style.css, "Fonts"). Code keeps its
// own monospace and does not follow it.
//
// A name the reader typed goes into a CSS value and, for Google, into an address, so it is checked
// here first: `fontName` lets through letters, digits, spaces, hyphens, apostrophes and periods and
// nothing else, the CSS value is always a quoted string, and the address is always encoded.
import { useEffect, useState } from "./react";

export type FontFace = "system" | "serif" | "mono" | "custom";
export const FONT_FACES: readonly FontFace[] = ["system", "serif", "mono", "custom"];
export const FONT_KEY = "talaria:font";
export const FONT_NAME_MAX = 64;

export interface FontChoice {
  face: FontFace;
  /** The installed font's name for `face: "custom"`; "" when none was given. */
  custom: string;
  /** Whether the reader allowed loading from Google Fonts. Off unless they turned it on. */
  google: boolean;
  /** The family to load while `google` is on; "" when none was given. */
  googleFamily: string;
}

export const DEFAULT_FONT: FontChoice = { face: "system", custom: "", google: false, googleFamily: "" };

/**
 * A font's name as it may be used: trimmed, runs of spaces made one, at most 64 characters of
 * letters (of any script), digits, spaces, hyphens, apostrophes and periods, with a letter or digit
 * among them. Anything else (quotes, commas, semicolons, braces, slashes, backslashes, colons) is
 * refused, so a name can never end the CSS string or the address it is put in. Null when refused.
 */
export function fontName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim().replace(/ +/g, " ");
  if (!name || name.length > FONT_NAME_MAX) return null;
  if (!/^[\p{L}\p{M}\p{N} .'-]+$/u.test(name) || !/[\p{L}\p{N}]/u.test(name)) return null;
  return name;
}

/** A name as a CSS string: always in double quotes, with a backslash before a quote or a backslash. */
export const cssString = (name: string): string => `"${name.replace(/[\\"]/g, "\\$&").replace(/[\n\r\f]/g, " ")}"`;

/** The family Google is asked for: only while the switch is on and a name is given. */
export const googleFamilyOf = (choice: FontChoice): string | null => (choice.google && choice.googleFamily ? choice.googleFamily : null);

/**
 * The value of `--tl-font`: the Google family if one is loaded, then the chosen face, then the
 * system's fonts, always last. The presets and the system's list are named in style.css.
 */
export function fontFamilyValue(choice: FontChoice): string {
  const families: string[] = [];
  const google = googleFamilyOf(choice);
  if (google) families.push(cssString(google));
  if (choice.face === "custom" && choice.custom) families.push(cssString(choice.custom));
  if (choice.face === "serif") families.push("var(--tl-font-serif)");
  if (choice.face === "mono") families.push("var(--tl-font-mono)");
  families.push("var(--tl-font-system)");
  return families.join(", ");
}

/** The root element's style for a choice. */
export const fontStyle = (choice: FontChoice) => ({ "--tl-font": fontFamilyValue(choice) }) as Record<string, string>;

/**
 * The one address asked of Google for a family: its stylesheet in the regular and medium weights,
 * the two the page uses. The name is encoded, with "+" for a space as Google writes it.
 */
export const googleFontsUrl = (family: string): string =>
  `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, "+")}:wght@400;500&display=swap`;

/** The choice a stored value stands for. A part that is missing or not allowed is the default's. */
export function readFontChoice(saved: string | null | undefined): FontChoice {
  if (!saved) return DEFAULT_FONT;
  let value: unknown;
  try {
    value = JSON.parse(saved);
  } catch {
    return DEFAULT_FONT;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return DEFAULT_FONT;
  const stored = value as Record<string, unknown>;
  return {
    face: FONT_FACES.includes(stored.face as FontFace) ? (stored.face as FontFace) : "system",
    // "Custom" with no usable name draws in the system's fonts (fontFamilyValue).
    custom: fontName(stored.custom) ?? "",
    // Only `true` itself turns Google on.
    google: stored.google === true,
    googleFamily: fontName(stored.googleFamily) ?? "",
  };
}

const sameChoice = (a: FontChoice, b: FontChoice) => a.face === b.face && a.custom === b.custom && a.google === b.google && a.googleFamily === b.googleFamily;

const listeners = new Set<() => void>();

export function fontChoice(): FontChoice {
  try {
    return readFontChoice(localStorage.getItem(FONT_KEY));
  } catch {
    return DEFAULT_FONT;
  }
}

export function setFontChoice(choice: FontChoice) {
  // What is written is what would be read back: a name that is not allowed is never stored.
  const clean = readFontChoice(JSON.stringify(choice));
  try {
    if (sameChoice(clean, DEFAULT_FONT)) localStorage.removeItem(FONT_KEY);
    else localStorage.setItem(FONT_KEY, JSON.stringify(clean));
  } catch {
    // Not remembered.
  }
  listeners.forEach((fn) => fn());
}

/** Calls `fn` when the choice is changed in this tab. Returns how to stop. */
export function onFontChoice(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Follows the choice, including one made in another tab. */
export function useFontChoice(): FontChoice {
  const [, bump] = useState(0);
  useEffect(() => {
    const update = () => bump((n) => n + 1);
    const off = onFontChoice(update);
    window.addEventListener("storage", update);
    return () => {
      off();
      window.removeEventListener("storage", update);
    };
  }, []);
  return fontChoice();
}

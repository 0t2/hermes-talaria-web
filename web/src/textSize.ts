// How large the page's text is: small, default or large. Kept in this browser only, as the theme is.
//
// The choice becomes one number, `--tl-text-scale` on `.tl-root`, and every font size in style.css
// is a `--tl-text-N` step that multiplies by it (see "Text sizes" there). Only text and the icons
// set in it change: spacing, corners and the sizes of what is clicked stay as they are.
import { useEffect, useState } from "./react";
import { t } from "./strings";

export type TextSize = "small" | "default" | "large";
export const TEXT_SIZES: readonly TextSize[] = ["small", "default", "large"];
export const TEXT_SIZE_KEY = "talaria:text-size";

/** The size the style sheet's own numbers are drawn at, in px of body text: the largest offered. */
const DRAWN_AT = 15;
/** Body text in px at each choice. */
export const BODY_PX: Record<TextSize, number> = { small: 13, default: 14, large: DRAWN_AT };
/** What `--tl-text-scale` is for a choice: 1 is the style sheet's numbers as written. */
export const textScale = (size: TextSize): number => BODY_PX[size] / DRAWN_AT;

/** The choice a stored value stands for. Anything else, or nothing, is the default. */
export const readTextSize = (saved: string | null | undefined): TextSize => (saved === "small" || saved === "large" ? saved : "default");

const listeners = new Set<() => void>();

export function textSize(): TextSize {
  try {
    return readTextSize(localStorage.getItem(TEXT_SIZE_KEY));
  } catch {
    return "default";
  }
}

export function setTextSize(size: TextSize) {
  try {
    if (size === "default") localStorage.removeItem(TEXT_SIZE_KEY);
    else localStorage.setItem(TEXT_SIZE_KEY, size);
  } catch {
    // Not remembered.
  }
  listeners.forEach((fn) => fn());
}

/** Follows the choice, including one made in another tab. */
export function useTextSize(): TextSize {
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
  return textSize();
}

/** The root element's style for a choice: the one property the style sheet's sizes hang on. */
export const textSizeStyle = (size: TextSize) => ({ "--tl-text-scale": String(textScale(size)) }) as Record<string, string>;

export const textSizeLabel = (size: TextSize) => (size === "small" ? t.textSizeSmall : size === "large" ? t.textSizeLarge : t.textSizeDefault);

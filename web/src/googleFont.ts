// The one thing Talaria may load from another site: a font family from Google Fonts, and only after
// the reader turns that on in Settings (fontChoice.ts holds the choice). While the switch is off, or
// no family is named, this adds nothing to the page and asks Google for nothing.
//
// While it is on, the page holds exactly one <link> to the family's stylesheet at
// fonts.googleapis.com, which in turn names font files at fonts.gstatic.com. The link sends no
// referrer and no cookies, and there is no preconnect or any other request. What Google still
// learns, and what the notice beside the switch says: the browser's network address, and the
// address this page is opened at (its origin, not the path), because a browser names the origin on
// every request for a font file and on this stylesheet's cross-origin request. The page never
// waits for any of it: the text shows in the next font of the list until the family arrives, and
// stays in it if the family never does.
import { cssString, fontChoice, googleFamilyOf, googleFontsUrl, onFontChoice } from "./fontChoice";
import { useEffect, useState } from "./react";

export const GOOGLE_FONT_LINK_ID = "tl-google-font";

/** What the link element carries: no referrer (`referrerPolicy`), and a request without cookies (`crossOrigin`). */
export const googleFontLink = (family: string) => ({
  id: GOOGLE_FONT_LINK_ID,
  rel: "stylesheet",
  href: googleFontsUrl(family),
  referrerPolicy: "no-referrer",
  crossOrigin: "anonymous",
});

/** off: nothing is asked of Google. failed: the stylesheet or the font itself did not arrive. */
export type GoogleFontState = "off" | "loading" | "loaded" | "failed";

/** How long the font itself may take before Settings says it could not be loaded. */
const FONT_WAIT_MS = 12_000;

let state: GoogleFontState = "off";
const watchers = new Set<(state: GoogleFontState) => void>();

function setState(next: GoogleFontState) {
  if (next === state) return;
  state = next;
  watchers.forEach((fn) => fn(next));
}

export const googleFontState = () => state;

/** Whether `link` is still the one in the page (the choice may have changed while it loaded). */
const current = (link: HTMLLinkElement) => link.isConnected && document.getElementById(GOOGLE_FONT_LINK_ID) === link;

/**
 * The stylesheet arrived: see that the font does too. An unknown family is already refused by
 * Google with an error for the stylesheet; this catches font files that are blocked or never come.
 */
function awaitFont(link: HTMLLinkElement, family: string) {
  if (!document.fonts?.load) return setState("loaded");
  const timer = window.setTimeout(() => current(link) && state === "loading" && setState("failed"), FONT_WAIT_MS);
  document.fonts.load(`400 16px ${cssString(family)}`).then(
    (faces) => {
      window.clearTimeout(timer);
      if (current(link)) setState(faces.length ? "loaded" : "failed");
    },
    () => {
      window.clearTimeout(timer);
      if (current(link)) setState("failed");
    },
  );
}

/** Makes the page's link match the choice: adds it, replaces it for another family, or removes it. */
export function syncGoogleFont() {
  const family = googleFamilyOf(fontChoice());
  const existing = document.getElementById(GOOGLE_FONT_LINK_ID) as HTMLLinkElement | null;
  if (existing && family && existing.dataset.family === family) return;
  existing?.remove();
  if (!family) return setState("off");
  const attrs = googleFontLink(family);
  const link = document.createElement("link");
  link.id = attrs.id;
  link.rel = attrs.rel;
  link.referrerPolicy = attrs.referrerPolicy;
  link.crossOrigin = attrs.crossOrigin;
  link.dataset.family = family;
  link.onerror = () => current(link) && setState("failed");
  link.onload = () => current(link) && awaitFont(link, family);
  link.href = attrs.href;
  setState("loading");
  document.head.appendChild(link);
}

/** How long a newly picked family must stay picked before Google is asked for it. */
export const GOOGLE_FONT_SETTLE_MS = 400;

let settling: number | undefined;

/**
 * Follows a change of the choice. Letting go of the family takes the link away at once. A family
 * is asked for only after the choice has rested a moment: going down the Font menu with the arrow
 * keys picks every entry on the way, and those passed over should not each be fetched.
 */
function syncSoon() {
  window.clearTimeout(settling);
  if (!googleFamilyOf(fontChoice())) return syncGoogleFont();
  settling = window.setTimeout(syncGoogleFont, GOOGLE_FONT_SETTLE_MS);
}

/** Called once when the page starts: applies the stored choice and follows it from then on. */
export function startGoogleFont() {
  syncGoogleFont();
  onFontChoice(syncSoon);
  window.addEventListener("storage", syncSoon);
}

/** Follows whether the Google family is loading, loaded or failed, for the line in Settings. */
export function useGoogleFontState(): GoogleFontState {
  const [value, setValue] = useState(state);
  useEffect(() => {
    watchers.add(setValue);
    setValue(state);
    return () => {
      watchers.delete(setValue);
    };
  }, []);
  return value;
}

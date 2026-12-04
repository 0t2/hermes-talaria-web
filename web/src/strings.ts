// UI text. English is built in; any other language is a chunk of its own (src/locales/) that
// index.tsx fetches alongside the app and hands over before the app first shows.
import en, { type Strings } from "./locales/en";

export type { Strings };

/** The text in the language in use. Read it when drawing, not when a module loads. */
export const t: Strings = { ...en };

/** Switches to a language's text. A key it lacks stays in English. */
export function setStrings(table: Partial<Strings>) {
  Object.assign(t, table);
}

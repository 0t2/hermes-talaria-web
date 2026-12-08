// UI text. English is what `t` starts as; main.tsx lays the table of the language in use
// (src/locales/, every one of them inside app.js) over it before the app first shows.
import en, { type Strings } from "./locales/en";

export type { Strings };

/** The text in the language in use. Read it when drawing, not when a module loads. */
export const t: Strings = { ...en };

/** Switches to a language's text. A key it lacks stays in English. */
export function setStrings(table: Partial<Strings>) {
  Object.assign(t, table);
}

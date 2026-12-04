// Loaded on demand (dist/highlight.js) the first time a reply holds a code block in a known language.
import hljs from "../highlight";

(window as any).__talariaHighlight = {
  /** Highlighted HTML for `code`, or null for a language not bundled. hljs escapes the code. */
  highlight(code: string, lang: string): string | null {
    if (!hljs.getLanguage(lang)) return null;
    try {
      return hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
    } catch {
      return null;
    }
  },
};

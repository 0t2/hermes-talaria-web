// Stands in for the `entities` package in the browser build (build.mjs aliases it): markdown-it
// only needs its two decoders, and the browser already knows every named character reference, so
// the 50 KB of tables stay out of the bundle. The unit tests (scripts/test.mjs) keep the real
// package; test/entities-shim.test.ts checks this file's logic against it.
//
// markdown-it calls these with one reference at a time, `&name;` (lib/common/utils.mjs and
// lib/rules_inline/entity.mjs), and treats an unchanged result as "not an entity". Anything else
// is returned as is. A <textarea>'s content is parsed as RCDATA: references are decoded, no tags
// are made and nothing runs.

const REFERENCE = /^&[a-z0-9#]{1,32};$/i;
/** Past this many distinct references the cache starts over: a reply full of made-up names cannot grow it. */
export const CACHE_LIMIT = 500;

let area: HTMLTextAreaElement | null = null;

/** What the browser makes of one reference as text. */
function browserText(ref: string): string {
  area ??= document.createElement("textarea");
  area.innerHTML = ref;
  return area.value;
}

/** The two decoders over `toText`, the browser by default; tests pass a stand-in for it. */
export function createDecoders(toText: (ref: string) => string = browserText) {
  const cache = new Map<string, string>();

  function decode(ref: string): string {
    if (!REFERENCE.test(ref)) return ref;
    let out = cache.get(ref);
    if (out === undefined) {
      out = toText(ref);
      if (cache.size >= CACHE_LIMIT) cache.clear();
      cache.set(ref, out);
    }
    return out;
  }

  return {
    /** Like entities' legacy decoding: a known prefix without its `;` (`&notit;` → `¬it;`) counts. */
    decodeHTML(str: string): string {
      return decode(str);
    },

    /** Only a whole reference counts: `&notit;` stays as it is. */
    decodeHTMLStrict(str: string): string {
      const out = decode(str);
      // A partly decoded reference keeps the rest of its name and its `;`; no character reference
      // decodes to text ending in `;` except `&semi;` itself.
      return out.length > 1 && out.endsWith(";") ? str : out;
    },

    /** For tests: how many references are remembered. */
    cacheSize: () => cache.size,
  };
}

const browser = createDecoders();
export const decodeHTML = browser.decodeHTML;
export const decodeHTMLStrict = browser.decodeHTMLStrict;

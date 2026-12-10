// Heavy renderers. KaTeX and highlight.js are inside app.js and only run the first time a reply
// needs them. Mermaid is the one renderer that is not: it is several megabytes, so build.mjs writes
// it as ES modules of its own into site/mermaid/, one chunk per kind of diagram, and app.js imports
// mermaid/mermaid.js from beside itself the first time a finished reply holds a diagram. A page
// that shows no diagram asks for nothing from that folder.

declare const __KATEX_CSS__: string;
declare const __MERMAID_STAMP__: string;

export interface MathRenderer {
  render(tex: string, display: boolean): string;
}

export interface MermaidRenderer {
  /** The diagram as SVG markup, drawn with securityLevel "strict". Rejects when `source` does not parse. */
  render(source: string, dark: boolean, font: string): Promise<string>;
}

export interface Highlighter {
  highlight(code: string, lang: string): string | null;
}

export async function highlighter(): Promise<Highlighter> {
  await import("./extras/highlight");
  return (window as any).__talariaHighlight;
}

export async function mathRenderer(): Promise<MathRenderer> {
  addStyle("katex", typeof __KATEX_CSS__ === "string" ? __KATEX_CSS__ : "");
  await import("./extras/math");
  return (window as any).__talariaMath;
}

/**
 * The address of Mermaid's entry module, beside app.js (`base` is app.js's own address). `stamp`
 * changes whenever the Mermaid build does, so a browser holding an older entry fetches the new one;
 * the chunks it imports are named by their contents. Browsers remember a failed module fetch by its
 * address, so a later attempt asks for a slightly different one.
 */
export function mermaidUrl(base: string, stamp: string, attempt = 0): string {
  const url = new URL("mermaid/mermaid.js", base);
  url.search = `?v=${encodeURIComponent(stamp)}${attempt > 0 ? `&retry=${attempt}` : ""}`;
  return url.href;
}

let mermaid: Promise<MermaidRenderer> | null = null;
let mermaidAttempts = 0;

/** Mermaid, fetched on first use. A failed fetch is tried again by the next call. */
export function mermaidRenderer(): Promise<MermaidRenderer> {
  if (!mermaid) {
    const stamp = typeof __MERMAID_STAMP__ === "string" ? __MERMAID_STAMP__ : "dev";
    const url = mermaidUrl(import.meta.url, stamp, mermaidAttempts++);
    // Not a string literal, so esbuild leaves the import to the browser instead of bundling it.
    const loading = (import(url) as Promise<{ renderer: MermaidRenderer }>).then((m) => m.renderer);
    loading.catch(() => {
      if (mermaid === loading) mermaid = null;
    });
    mermaid = loading;
  }
  return mermaid;
}

/** Adds a stylesheet to the page once. */
export function addStyle(name: string, css: string) {
  if (!css || document.querySelector(`style[data-talaria="${name}"]`)) return;
  const style = document.createElement("style");
  style.dataset.talaria = name;
  style.textContent = css;
  document.head.appendChild(style);
}

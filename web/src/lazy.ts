// Heavy renderers (KaTeX, highlight.js). A desktop plugin is one file, so they are in it, but each
// is only run the first time a reply needs it.

declare const __KATEX_CSS__: string;

export interface MathRenderer {
  render(tex: string, display: boolean): string;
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

/** Adds a stylesheet to the page once. */
export function addStyle(name: string, css: string) {
  if (!css || document.querySelector(`style[data-talaria="${name}"]`)) return;
  const style = document.createElement("style");
  style.dataset.talaria = name;
  style.textContent = css;
  document.head.appendChild(style);
}

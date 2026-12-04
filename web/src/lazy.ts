// Heavy renderers (KaTeX, highlight.js) are separate files next to index.js, fetched the first time a
// reply needs one, so opening a plain chat never downloads them.

function findBase(): string {
  const own = document.currentScript as HTMLScriptElement | null;
  const src =
    own?.src ||
    Array.from(document.scripts).find((script) => /\/talaria\/dist\/index\.js(\?|$)/.test(script.src))?.src ||
    "";
  return src ? src.replace(/index\.js(\?.*)?$/, "") : "";
}

// Must run while index.js itself is executing, when document.currentScript is still ours.
const base = findBase();
const loading = new Map<string, Promise<void>>();

function loadScript(file: string): Promise<void> {
  let promise = loading.get(file);
  if (!promise) {
    promise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = base + file;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        loading.delete(file);
        reject(new Error(`Could not load ${file}`));
      };
      document.head.appendChild(script);
    });
    loading.set(file, promise);
  }
  return promise;
}

function loadStyle(file: string) {
  const href = base + file;
  if (document.querySelector(`link[data-talaria="${file}"]`)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.dataset.talaria = file;
  document.head.appendChild(link);
}

export interface MathRenderer {
  render(tex: string, display: boolean): string;
}

export interface Highlighter {
  highlight(code: string, lang: string): string | null;
}

export async function highlighter(): Promise<Highlighter> {
  await loadScript("highlight.js");
  return (window as any).__talariaHighlight;
}

export async function mathRenderer(): Promise<MathRenderer> {
  loadStyle("katex/katex.min.css");
  await loadScript("math.js");
  return (window as any).__talariaMath;
}

/** The URL of a file shipped next to index.js. */
export const assetUrl = (file: string) => base + file;

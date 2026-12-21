// highlight.js runs on first use inside app.js. Other optional modules are built separately
// and fetched from folders beside app.js on first use (see build.mjs).

declare const __MATH_STAMP__: string;
declare const __MERMAID_STAMP__: string;
declare const __TERMINAL_STAMP__: string;

export interface MathRenderer {
  render(tex: string, display: boolean): string;
}

export interface MermaidRenderer {
  /** The diagram as SVG markup, drawn with securityLevel "strict". Rejects when `source` does not parse. */
  render(source: string, dark: boolean, font: string): Promise<string>;
}

/** How a terminal is drawn: read from its element's computed style (style.css, `.tl-terminal-screen`). */
export interface TerminalLook {
  fontFamily: string;
  /** In px. */
  fontSize: number;
  background: string;
  foreground: string;
}

/** What the page does for a terminal, given when it opens. Text comes from the page's language. */
export interface TerminalHooks {
  /** The accessible name of the terminal's input. */
  label: string;
  /** Shift+Escape: the keyboard leaves the terminal (the page moves focus). */
  leave(): void;
  /** What of a paste reaches the shell. */
  paste(text: string): string;
  /** A link a program printed (OSC 8) was clicked. */
  openLink(uri: string): void;
}

/** A terminal drawn by xterm.js in an element of the page. */
export interface TerminalScreen {
  readonly cols: number;
  readonly rows: number;
  /** Draws `data`; `drawn` is called once it has been. */
  write(data: Uint8Array | string, drawn?: () => void): void;
  focus(): void;
  /** What is typed or pasted, as text. */
  onData(listener: (data: string) => void): void;
  /** Bytes some mouse reports send, one character per byte. */
  onBinary(listener: (data: string) => void): void;
  onResize(listener: (cols: number, rows: number) => void): void;
  dispose(): void;
}

export interface TerminalScreens {
  /** A terminal filling `host`, refitted whenever `host` changes size. */
  open(host: HTMLElement, look: TerminalLook, hooks: TerminalHooks): TerminalScreen;
}

export interface Highlighter {
  highlight(code: string, lang: string): string | null;
}

export async function highlighter(): Promise<Highlighter> {
  await import("./extras/highlight");
  return (window as any).__talariaHighlight;
}

/**
 * The address of a folder's entry module, such as `mermaid/mermaid.js`, beside app.js (`base` is
 * app.js's own address). `stamp` is a hash of the folder, so a browser holding an older entry fetches the
 * new one; the chunks it imports are named by their contents. Browsers remember a failed module
 * fetch by its address, so a later attempt asks for a slightly different one.
 */
export function extraUrl(entry: string, base: string, stamp: string, attempt = 0): string {
  const url = new URL(entry, base);
  url.search = `?v=${encodeURIComponent(stamp)}${attempt > 0 ? `&retry=${attempt}` : ""}`;
  return url.href;
}

/** The address of Mermaid's entry module (`extraUrl`). */
export const mermaidUrl = (base: string, stamp: string, attempt = 0) => extraUrl("mermaid/mermaid.js", base, stamp, attempt);

/** What a folder's entry exports, fetched on first use. A failed fetch is tried again by the next call. */
function extra<T>(entry: string, stamp: string, pick: (module: any) => T): () => Promise<T> {
  let loaded: Promise<T> | null = null;
  let attempts = 0;
  return () => {
    if (!loaded) {
      const url = extraUrl(entry, import.meta.url, stamp, attempts++);
      // Not a string literal, so esbuild leaves the import to the browser instead of bundling it.
      const loading = (import(url) as Promise<unknown>).then(pick);
      loading.catch(() => {
        if (loaded === loading) loaded = null;
      });
      loaded = loading;
    }
    return loaded;
  };
}

/** KaTeX, including its stylesheet and embedded fonts, uses one request per page. */
export const mathRenderer = extra<MathRenderer>(
  "math/math.js",
  typeof __MATH_STAMP__ === "string" ? __MATH_STAMP__ : "dev",
  (m: typeof import("./extras/math")) => {
    addStyle("katex", m.css);
    return m.renderer;
  },
);

/** Mermaid, from site/mermaid/. */
export const mermaidRenderer = extra<MermaidRenderer>(
  "mermaid/mermaid.js",
  typeof __MERMAID_STAMP__ === "string" ? __MERMAID_STAMP__ : "dev",
  (m) => m.renderer,
);

/** xterm.js, from site/terminal/. */
export const terminalScreens = extra<TerminalScreens>(
  "terminal/terminal.js",
  typeof __TERMINAL_STAMP__ === "string" ? __TERMINAL_STAMP__ : "dev",
  (m) => m.screens,
);

/** Adds a stylesheet to the page once. */
export function addStyle(name: string, css: string) {
  if (!css || document.querySelector(`style[data-talaria="${name}"]`)) return;
  const style = document.createElement("style");
  style.dataset.talaria = name;
  style.textContent = css;
  document.head.appendChild(style);
}

declare const __INBOX_STAMP__: string;
export const privateInbox = extra<typeof import("./extras/inbox")>(
  "inbox/inbox.js",
  typeof __INBOX_STAMP__ === "string" ? __INBOX_STAMP__ : "dev",
  (m) => m,
);

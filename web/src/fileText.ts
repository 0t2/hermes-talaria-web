// What the Files tab works out from a file's bytes, with no call to the server: whether they are
// text, whether an edit could be saved back without changing anything else, and which entries of a
// listing are links.

/** How much of a file is read to show it; a longer one is shown in part and not edited. */
export const TEXT_PREVIEW_MAX = 512 * 1024;

/** The largest code preview that gets syntax colours. */
export const canHighlightFile = (text: string) => text.length <= 300_000;

/** The server's own test for its text preview: a NUL, or many control bytes, in the first 4 KiB. */
export function looksBinary(bytes: Uint8Array): boolean {
  const head = bytes.subarray(0, 4096);
  if (head.length === 0) return false;
  let suspicious = 0;
  for (const byte of head) {
    if (byte === 0) return true;
    if (byte < 32 && byte !== 9 && byte !== 10 && byte !== 13) suspicious++;
  }
  return suspicious / head.length > 0.12;
}

export interface DecodedText {
  text: string;
  binary: boolean;
  /**
   * Whether a save of the edited text writes back what was not touched. Not so for a file read in
   * part, bytes that are not UTF-8 (they would be saved as U+FFFD), or line endings a text box
   * rewrites: it holds only LF, so mixed endings and lone CRs cannot be put back.
   */
  editable: boolean;
}

export function decodeText(bytes: Uint8Array, truncated: boolean): DecodedText {
  const binary = looksBinary(bytes);
  let text: string;
  let exact = !truncated;
  try {
    // The byte-order mark is kept as a character, so that it is written back.
    text = new TextDecoder("utf-8", { fatal: !truncated, ignoreBOM: true }).decode(bytes);
  } catch {
    exact = false;
    text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
  }
  return { text, binary, editable: exact && !binary && fromEditor(toEditor(text), text) === text };
}

/** The text as a text box holds it: LF only. */
export const toEditor = (text: string) => text.replace(/\r\n?/g, "\n");

/** The edited text with the file's own line endings: CRLF when the file used nothing else. */
export function fromEditor(draft: string, original: string): string {
  // Every line break in the file is CRLF: none is left once those are taken out.
  const crlf = original.includes("\r\n") && !/[\r\n]/.test(original.replace(/\r\n/g, ""));
  return crlf ? draft.replace(/\n/g, "\r\n") : draft;
}

export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export function base64OfBytes(bytes: Uint8Array): string {
  let binary = "";
  // In pieces: one call with every byte as an argument overflows the stack on a large file.
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(binary);
}

/** The file's whole size from a ranged reply's `Content-Range`, else the bytes that came. */
export function totalSize(contentRange: string | null, received: number): number {
  const total = Number(/\/(\d+)\s*$/.exec(contentRange ?? "")?.[1]);
  return Number.isFinite(total) && total >= received ? total : received;
}

// The names highlight.js knows, by extension: the table Hermes's own text preview uses.
const LANGUAGES: Record<string, string> = {
  c: "c", conf: "ini", cpp: "cpp", css: "css", csv: "csv", go: "go", graphql: "graphql", h: "c", hpp: "cpp", html: "html",
  java: "java", js: "javascript", json: "json", jsx: "jsx", kt: "kotlin", lua: "lua", md: "markdown", mjs: "javascript",
  py: "python", rb: "ruby", rs: "rust", sh: "shell", sql: "sql", svg: "xml", toml: "toml", ts: "typescript", tsx: "tsx",
  bash: "shell", cfg: "ini", cjs: "javascript", diff: "diff", htm: "html", ini: "ini", jsonl: "json",
  kts: "kotlin", log: "text", markdown: "markdown", mdx: "markdown", mdown: "markdown", mkd: "markdown",
  mkdn: "markdown", patch: "diff", tsv: "text", txt: "text", xml: "xml", yaml: "yaml", yml: "yaml", zsh: "shell",
};

export function languageOf(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  return Object.prototype.hasOwnProperty.call(LANGUAGES, ext) ? LANGUAGES[ext] : "text";
}

/**
 * Where an entry of the folder at `folder` really is, when that is somewhere else: a link. The
 * listing gives a link's name with the path it resolves to, and nothing else marks it; a link
 * whose target is gone is flagged, with the target it names.
 */
export function linkTarget(folder: string, entry: { name: string; path: string; broken_link?: boolean }): string | null {
  const here = `${folder.replace(/\/$/, "")}/${entry.name}`;
  return entry.broken_link || entry.path !== here ? entry.path : null;
}

export const HTML = /\.(?:html?|xhtml)$/i;
export const HTML_MAX = 4 * 1024 * 1024;

/** Only render a complete page. Keep rejected pages available as source. */
export function pageText(file: { text: string; binary: boolean; truncated: boolean; byteSize: number } | null) {
  return file && !file.binary && !file.truncated && file.byteSize <= HTML_MAX && file.text && !/[\0�]/.test(file.text) ? file.text : null;
}

/** A gateway offer is a file in the chat's terminal, never a request to visit a website. */
export function previewPath(url: unknown): string | null {
  if (typeof url !== "string" || url.length > 4096) return null;
  let path = url.trim();
  if (/^file:\//i.test(path)) {
    try {
      const file = new URL(path);
      if (file.host) return null;
      path = decodeURIComponent(file.pathname);
    } catch { return null; }
  }
  if (/^(?:[a-z][\w+.-]*:|\/\/)|[\\\x00-\x1f]/i.test(path)) return null;
  return HTML.test(path) ? path : null;
}

export const MARKDOWN = /\.(md|markdown|mdx|mdown|mkd|mkdn)$/i;

/** A small table only. Malformed rows, cut-off files and expensive grids stay readable as text. */
export function tableRows(path: string, text: string, truncated: boolean): string[][] | null {
  if (truncated || !/\.[ct]sv$/i.test(path) || !text) return null;
  const delimiter = /\.tsv$/i.test(path) ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cells = 0;
  let at = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  while (at <= text.length) {
    if (row.length >= 32 || rows.length >= 500 || ++cells > 4000) return null;
    let value = "";
    if (text[at] === '"') {
      at++;
      for (;;) {
        const end = text.indexOf('"', at);
        if (end < 0) return null;
        value += text.slice(at, end);
        at = end + 1;
        if (text[at] !== '"') break;
        value += '"';
        at++;
      }
    } else {
      const start = at;
      while (at < text.length && text[at] !== delimiter && text[at] !== "\r" && text[at] !== "\n") {
        if (text[at++] === '"') return null;
      }
      value = text.slice(start, at);
    }
    if (value.length > 4096) return null;
    row.push(value);
    const separator = text[at++];
    if (separator === delimiter) continue;
    if (separator !== undefined && separator !== "\r" && separator !== "\n") return null;
    if (rows.length && rows[0].length !== row.length) return null;
    rows.push(row);
    row = [];
    if (separator === "\r" && text[at] === "\n") at++;
    if (at >= text.length) break;
  }
  return rows[0]?.length > 1 ? rows : null;
}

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
  txt: "text", xml: "xml", yaml: "yaml", yml: "yaml", zsh: "shell",
};

export function languageOf(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  return (dot > 0 && LANGUAGES[name.slice(dot + 1).toLowerCase()]) || "text";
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

// Paths to files on the Hermes host that a reply names become links: markdown.ts marks them with
// these rules, which are Android's (chat/PathLinks.kt). What a click does is in agentFiles.ts.
import { mediaKind } from "./media";
import type { PathInfo } from "./ops";

/** File types common enough that a name ending in one is a file. */
const TEXT_TYPES = new Set(
  (
    "md markdown mdx mdown mkd mkdn txt log csv tsv json jsonl yaml yml toml xml ini cfg conf env lock " +
    "py ipynb js mjs cjs ts tsx jsx kt kts java swift go rs rb php c h cc cpp hpp cs " +
    "sh bash zsh fish ps1 sql r lua pl dart scala html htm xhtml css scss vue svelte gradle " +
    "tex graphql patch diff"
  ).split(" "),
);
const FILE_TYPES = new Set([
  ...TEXT_TYPES,
  ...(
    "pdf doc docx xls xlsx ppt pptx odt rtf epub " +
    "png jpg jpeg gif webp bmp svg ico heic mp3 wav flac ogg opus m4a mp4 mov mkv webm avi " +
    "zip tar gz tgz bz2 xz 7z db sqlite bin apk jar wasm"
  ).split(" "),
]);

/** Only named text formats open a document reader. An unknown file keeps its download. */
export function isTextPath(path: string): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  const dot = name.lastIndexOf(".");
  return (dot >= 0 && TEXT_TYPES.has(name.slice(dot + 1))) || /^(readme|makefile|dockerfile|license|changelog|\.gitignore)$/.test(name);
}
const HOST = /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
const SAFE = /^(?:[\w.@+~ /()[\]-]+|file:\/\/\/.*)$/;
const SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:/;
/** A path in running text: at least one folder, and not part of a longer word, address or path. */
const BARE = /(?<![\w/@.~-])(?:~\/|\.{1,2}\/|\/)?(?:[\w.@+-]+\/)+[\w.@+-]*\w(?:[.,;:)]+)?(?![\w/])/g;
const IMAGE = /\.(png|jpe?g|gif|webp|bmp|ico|avif)$/i;

/**
 * Whether a piece of a reply names a file or folder on the Hermes host. In code (between backticks)
 * a path is taken at its word: it has a file type the app knows, or starts at a root (`/`, `~/`,
 * `./`, `../`), or has three parts, or ends in a slash. In running text it must have both a folder
 * and a known file type. Never a path: `owner/repo`, `and/or`, and what starts like a web address.
 */
export function looksLikePath(text: string, inCode: boolean): boolean {
  const path = text.trim();
  if (path.length < 3 || path.length > 400 || /[^\S ]/.test(path) || path.replace(/^file:\/\//, "").includes("://")) return false;
  if (path.startsWith("file:///")) return true;
  const parts = path.replace(/\/+$/, "").split("/");
  if ((parts.includes("") && !path.startsWith("/")) || parts.slice(1).includes("")) return false;
  const rooted = /^(\/|~\/|\.\/|\.\.\/)/.test(path);
  const last = parts[parts.length - 1];
  const dot = last.lastIndexOf(".");
  const type = dot >= 0 ? last.slice(dot + 1).toLowerCase() : "";
  const knownType = FILE_TYPES.has(type) && last.length > type.length + 1;
  // A first part that is a host name: the rest is a page there, not a file here.
  const first = parts[0];
  if (!rooted && HOST.test(first) && !FILE_TYPES.has(first.slice(first.lastIndexOf(".") + 1).toLowerCase())) return false;
  if (!SAFE.test(path)) return false;
  if (inCode) return knownType || (rooted && parts.length >= 2) || parts.length >= 3 || (path.endsWith("/") && parts.length >= 2);
  return knownType && (parts.length >= 2 || rooted);
}

/** A Markdown link whose target is a plain path, not an address: it opens the file too. */
export function isPathTarget(target: string): boolean {
  return !SCHEME.test(target) && !target.startsWith("#") && !target.startsWith("//") && looksLikePath(target, true);
}

/** Running text cut into plain pieces and paths. A full stop or comma after a path ends the sentence, not the path. */
export function splitPaths(text: string): { text: string; path?: string }[] {
  const pieces: { text: string; path?: string }[] = [];
  let at = 0;
  for (const match of text.matchAll(BARE)) {
    const path = match[0].replace(/[.,;:)]+$/, "");
    if (!looksLikePath(path, false)) continue;
    const start = match.index ?? 0;
    if (start > at) pieces.push({ text: text.slice(at, start) });
    pieces.push({ text: path, path });
    at = start + path.length;
  }
  if (at < text.length) pieces.push({ text: text.slice(at) });
  return pieces;
}

/**
 * The folder the Files tab can open for a path a reply named: absolute on the host, with `.` and
 * `..` worked out, and a relative path read from the chat's folder. Null when that cannot be known
 * here (`~`, or a relative path with no folder known).
 */
export function folderTarget(path: string, cwd?: string): string | null {
  let raw = path.trim().replace(/^file:\/\//, "");
  if (!raw.startsWith("/")) {
    if (raw.startsWith("~") || !cwd?.startsWith("/")) return null;
    raw = `${cwd}/${raw}`;
  }
  const parts: string[] = [];
  for (const part of raw.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return `/${parts.join("/")}`;
}

/** What a click does with what Hermes said of the path: a sound or a video plays, a PDF shows (media.ts). */
export function pathAction(info: PathInfo, path: string): "image" | "media" | "pdf" | "document" | "download" | "folder" | "missing" | "refused" {
  if (info.status === 200) {
    if (IMAGE.test(path)) return "image";
    const kind = mediaKind(path);
    return kind === "pdf" ? "pdf" : kind ? "media" : isTextPath(path) ? "document" : "download";
  }
  if (info.status === 400) return "folder";
  if (info.status === 404) return "missing";
  return "refused";
}

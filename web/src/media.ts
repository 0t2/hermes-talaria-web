// Audio, video and PDFs on the Hermes host, shown in the page: the rules, without the page.
//
// Audio and video play in the browser's own <audio> and <video> from `GET /api/files/stream`, which
// Hermes 0.23.6 and 1.0.0 serve alike (hermes_cli/web_routers/files.py): inline, a byte range at a
// time (200, 206 or 416; HEAD too), with no size cap and `X-Content-Type-Options: nosniff`, for the
// eleven types below only (others are 415). It takes `path`, `profile` and `session_id` the way
// `/api/fs/download` does: a chat's id finds `/workspace` and relative paths in that chat's folder,
// and a profile whose terminal backend is `ssh` is read from that machine (`get_ssh_workspace_fs`);
// every other backend (local, docker, modal…) reads the Hermes host's own disk.
//
// A PDF is not among them, and the download routes send it as an attachment, which a frame would
// save instead of showing. So its bytes are read like a download and shown from a `blob:` address
// made here, typed `application/pdf` whatever the server said, in the browser's own PDF viewer.

export type MediaKind = "video" | "audio" | "pdf";

/** The types `/api/files/stream` serves, as Android's FilesApi.kt lists them. */
const VIDEO = new Set(["avi", "mkv", "mov", "mp4", "webm"]);
const AUDIO = new Set(["flac", "m4a", "mp3", "ogg", "opus", "wav"]);

/** A PDF larger than this is not read into the page: it is offered as a download. */
export const PDF_PREVIEW_MAX = 50 * 1024 * 1024;

/** What a path is shown as, by its file type; null for anything else. */
export function mediaKind(path: string): MediaKind | null {
  const name = path.trim().split("/").pop() ?? "";
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return null;
  const type = name.slice(dot + 1).toLowerCase();
  if (VIDEO.has(type)) return "video";
  if (AUDIO.has(type)) return "audio";
  if (type === "pdf") return "pdf";
  return null;
}

/**
 * The query of a stream address. A ticket is good for exactly the query it was minted for, so the
 * same function builds both, and leaves out what is not given.
 */
export function streamQuery(
  path: string,
  opts: { profile?: string | null; sessionId?: string | null; version?: string | null } = {},
): URLSearchParams {
  const query = new URLSearchParams({ path });
  if (opts.profile) query.set("profile", opts.profile);
  if (opts.sessionId) query.set("session_id", opts.sessionId);
  // Not a parameter of the route, which Hermes ignores: it only makes the address new.
  if (opts.version) query.set("v", opts.version);
  return query;
}

/**
 * Whether `/api/files/stream` reads a profile's files from another machine, by its
 * `terminal.backend`: only `ssh` does, compared as Hermes compares it (trimmed, any case).
 */
export function streamsFromSsh(backend: unknown): boolean {
  return typeof backend === "string" && backend.trim().toLowerCase() === "ssh";
}

/**
 * Why a player stopped, from what `HEAD` of its address answered (null: no answer) and whether
 * the player said the connection failed (`MEDIA_ERR_NETWORK`). A media element reports a refused
 * address and a type it cannot play with the same error, so the answer tells them apart: a file
 * Hermes serves that still does not play is the browser's to play, unless the connection broke.
 */
export type MediaFailure = "unplayable" | "gone" | "type" | "refused" | "unreachable";

export function mediaFailure(status: number | null, network = false): MediaFailure {
  if (status === null) return "unreachable";
  if (status === 200 || status === 206) return network ? "unreachable" : "unplayable";
  if (status === 404) return "gone";
  if (status === 415) return "type";
  return "refused";
}

/**
 * Whether bytes are a PDF: its header within the first kilobyte, where readers look for it. What
 * is shown from a `blob:` address has this page's origin, so nothing else is shown from one.
 */
export function looksLikePdf(bytes: Uint8Array): boolean {
  let head = "";
  for (const byte of bytes.subarray(0, 1024)) head += String.fromCharCode(byte);
  return head.includes("%PDF-");
}

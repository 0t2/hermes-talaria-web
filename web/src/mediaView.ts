// Plays audio and video and shows PDFs in the page (media.ts has the rules), wherever Talaria opens
// a file: the Files tab, the files a reply names, and the chat's file list. Built from elements
// rather than React so the chat's drawn replies (agentFiles.ts) can use it too.
//
// What cannot be shown says why and offers the download instead: a type the browser cannot play,
// a file that is gone or refused, a PDF too large to read into the page or that is no PDF.
import { looksLikePdf, mediaFailure, PDF_PREVIEW_MAX, streamsFromSsh, type MediaFailure, type MediaKind } from "./media";
import { terminalBackend } from "./mgmt";
import { downloadFile, downloadHostFile, readFileBytes, streamAddress, streamStatus, TooLargeError } from "./ops";
import { t } from "./strings";
import { errorText, httpStatus } from "./util";

/**
 * Where a file is. `host`: on the Hermes host's disk, as the Files tab lists it (with no bot named,
 * as the tab's own routes are called); `version` names what the listing says of it (date and
 * size). Otherwise as a chat names it, for that chat's bot and folder.
 */
export type FileOrigin = { host: true; version?: string } | { host?: false; profile?: string; sessionId?: string };

/** Saves the file to this device, from where it is. */
export function saveFile(path: string, origin: FileOrigin): Promise<void> {
  return origin.host ? downloadHostFile(path) : downloadFile(path, { profile: origin.profile, sessionId: origin.sessionId });
}

function failureText(failure: MediaFailure, status: number | null): string {
  switch (failure) {
    case "unplayable":
      return t.mediaUnplayable;
    case "gone":
      return t.mediaGone;
    case "type":
      return t.mediaType;
    case "refused":
      return t.mediaRefused.replace("{status}", String(status));
    default:
      return t.mediaUnreachable;
  }
}

/** A sentence and the download, in place of what could not be shown; `retry` draws it again. */
function fallback(text: string, path: string, origin: FileOrigin, retry?: () => void): HTMLElement {
  const box = document.createElement("div");
  box.className = "tl-media-fallback";
  const note = document.createElement("span");
  note.className = "tl-note";
  note.setAttribute("role", "status");
  note.textContent = text;
  box.append(note);
  if (retry) {
    const again = document.createElement("button");
    again.type = "button";
    again.className = "tl-button";
    again.textContent = t.retry;
    again.addEventListener("click", retry);
    box.append(again);
  }
  const save = document.createElement("button");
  save.type = "button";
  save.className = "tl-button";
  save.textContent = t.download;
  save.addEventListener("click", () => {
    saveFile(path, origin).catch((e) => (note.textContent = errorText(e)));
  });
  box.append(save);
  return box;
}

export interface DrawOptions {
  /** The file's size, when known: a PDF over the limit is not read. */
  size?: number;
  /** Start playing at once (a player opened by a click), with the keyboard on the player. */
  autoplay?: boolean;
  /** How much a player reads before it is played; "metadata" (the length, a video's first frame) unless said. */
  preload?: "none" | "metadata";
}

/** Draws a player, or a PDF, into `box`. Returns what to do when it is taken away. */
export function drawMedia(box: HTMLElement, path: string, kind: MediaKind, origin: FileOrigin, opts: DrawOptions = {}): () => void {
  const name = path.split("/").pop() || path;
  let live = true;
  let blob: string | null = null;
  let player: HTMLMediaElement | null = null;
  // Closing a PDF that is still being read stops the read.
  const reading = new AbortController();

  const stop = () => {
    if (!player) return;
    player.pause();
    player.removeAttribute("src");
    player.load();
    player = null;
  };
  const fail = (text: string, retry?: () => void) => {
    if (!live) return;
    stop();
    box.replaceChildren(fallback(text, path, origin, retry));
  };

  const waiting = document.createElement("span");
  waiting.className = "tl-note";
  waiting.textContent = t.loading;
  box.replaceChildren(waiting);

  const pdf = async () => {
    // A browser that saves PDFs instead of showing them (Chrome on Android, or set to download
    // them) would save this one, unasked, under the address's made-up name.
    if (navigator.pdfViewerEnabled === false) return fail(t.pdfNoViewer);
    if (opts.size !== undefined && opts.size > PDF_PREVIEW_MAX) return fail(t.tooLargeToPreview);
    const from = origin.host ? { host: true as const } : { profile: origin.profile, sessionId: origin.sessionId };
    const bytes = await readFileBytes(path, from, PDF_PREVIEW_MAX, reading.signal);
    if (!live) return;
    if (!looksLikePdf(bytes)) return fail(t.pdfNotPdf);
    // Typed here, not by the server: what a `blob:` address shows has this page's origin. The name
    // after `#` is for viewers that title a document by its address (Firefox's); Chrome's titles it
    // by the PDF's own title, else the address's last part, which for `blob:` is made up.
    blob = URL.createObjectURL(new File([bytes as BlobPart], name, { type: "application/pdf" }));
    const frame = document.createElement("iframe");
    frame.className = "tl-pdf-frame";
    frame.title = name;
    frame.src = `${blob}#filename=${encodeURIComponent(name)}`;
    box.replaceChildren(frame);
  };

  const play = async () => {
    // The Files tab lists the Hermes host's disk and names no bot; the stream then follows the
    // launch profile's terminal, which reads another machine only when it is SSH.
    if (origin.host && streamsFromSsh(await terminalBackend().catch(() => undefined))) return fail(t.mediaElsewhere);
    if (!live) return;
    const address = origin.host
      ? streamAddress(path, { version: origin.version })
      : // Each drawing asks anew: a reply's file may have been rewritten since it was last played.
        streamAddress(path, { profile: origin.profile, sessionId: origin.sessionId, version: Date.now().toString(36) });
    const element = document.createElement(kind === "video" ? "video" : "audio");
    element.className = kind === "video" ? "tl-media-video" : "tl-media-audio";
    element.controls = true;
    element.preload = opts.preload ?? "metadata";
    element.autoplay = !!opts.autoplay;
    if (element instanceof HTMLVideoElement) element.playsInline = true;
    element.setAttribute("aria-label", name);
    element.title = name;
    // A refused address and a type the browser cannot play end in the same error; Hermes's answer to
    // the same address tells which it was. A broken connection can be tried again.
    element.addEventListener("error", () => {
      if (!live || player !== element) return;
      const network = element.error?.code === MediaError.MEDIA_ERR_NETWORK;
      void streamStatus(address).then((status) => {
        const failure = mediaFailure(status, network);
        fail(failureText(failure, status), failure === "unreachable" ? () => void play().catch(failed) : undefined);
      });
    });
    element.src = address;
    player = element;
    box.replaceChildren(element);
    // For a chat's file this runs while the viewer is still being built, before it is in the page,
    // where focus() does nothing and the viewer then focuses its Close button: so once that code
    // is done. Not on the next frame: the page may draw nothing for a second while the video
    // starts, and Space meanwhile would press Close.
    if (opts.autoplay) {
      const focus = () => live && player === element && element.isConnected && element.focus();
      if (element.isConnected) focus();
      else queueMicrotask(focus);
    }
  };

  const failed = (e: unknown) => {
    if (!live) return;
    if (e instanceof TooLargeError) return fail(t.tooLargeToPreview);
    const status = httpStatus(e);
    fail(failureText(mediaFailure(status), status));
  };
  (kind === "pdf" ? pdf() : play()).catch(failed);

  return () => {
    live = false;
    reading.abort();
    stop();
    if (blob) URL.revokeObjectURL(blob);
    blob = null;
  };
}

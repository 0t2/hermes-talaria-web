import { askConfirm } from "./question";
// Files the agent names in a reply (`::preview{file=…}`, `MEDIA:/path`), drawn into the
// placeholders markdown.ts leaves. They are read from the agent's host through the gateway's
// file routes; the server decides what may be read (403 outside a locked root).
//
// Agent-written HTML is untrusted: it runs in an iframe sandboxed to scripts only, which gives it
// an opaque origin (no Hermes cookies, no storage, no way to reach the parent page), and a
// policy placed before its own content refuses what the page would load or send: scripts, styles,
// images, media and fonts from the network, fetch and sockets, and forms. No policy inside the
// frame, and no sandbox flag, keeps it from taking itself to another address while scripts run (a
// script setting `location`, a link, a meta refresh), with whatever the page holds in that address.
// That is closed from outside: the Talaria page's own policy, `frame-src blob:` (build.mjs), is
// what a browser asks before a frame in it loads an address, and it allows no address on any
// network. A frame built from text, as these are, is not an address and still loads. The one kind
// it allows is a `blob:` address, made in the browser, for a PDF (mediaView.ts); one the preview
// made itself would open with the preview's own policy and sandbox, so it reaches no further. The
// frame stays inside its card, and cannot move the Talaria page, open a window or start a download.
import { HTML_MAX as PREVIEW_MAX_BYTES } from "./fileText";
import { Lru } from "./markdown";
import { mediaKind, type MediaKind } from "./media";
import { drawMedia, saveFile, type FileOrigin } from "./mediaView";
import { limitReads, watchViewport } from "./nearViewport";
import { downloadFile, MAX_UPLOAD, pathInfo, terminalIsLocal, type PathInfo } from "./ops";
import { folderTarget, isTextPath, pathAction } from "./pathLinks";
import { chatProfile, sdk } from "./sdk";
import { t } from "./strings";
import { errorText, formatSize, httpStatus } from "./util";

const IMAGE = /\.(png|jpe?g|gif|webp|bmp|ico|avif)$/i;

const CARD_MAX_HEIGHT = 900;

/**
 * Data URLs already read, by profile and path. Whole images as base64 add up, so the most recently
 * used are kept, up to 50 files and 30 MB of text.
 */
const cache = new Lru<string>(50, 30_000_000);
// Missing chat pictures stay missing until the reader reloads Talaria, even after an LRU eviction.
const missingImages = new Set<string>();
// One read may hold 16 MiB in base64, the decoded reply and a bitmap. A burst must leave room
// for the chat itself. Shared requests occupy just one slot, even when still in the queue.
const schedule = limitReads(3);
// Cached and inline pictures need no file read, but their bitmaps can still arrive in a burst.
const scheduleDecode = limitReads(2);

interface SharedRead {
  controller: AbortController;
  promise: Promise<string>;
  readers: number;
}
const pending = new Map<string, SharedRead>();

// A relative path names a different file under each bot's profile and in each chat's folder.
const fileKey = (path: string, sessionId: string | undefined, profile: string) => `${profile}\0${sessionId ?? ""}\0${path}`;

/** A reader can leave independently. Only the last one cancels the underlying fetch. */
function watch(key: string, read: SharedRead, signal?: AbortSignal): Promise<string> {
  read.readers++;
  if (!signal) return read.promise;
  return new Promise((resolve, reject) => {
    const leave = () => {
      if (--read.readers === 0) {
        if (pending.get(key) === read) pending.delete(key);
        read.controller.abort();
      }
      reject(signal.reason);
    };
    signal.addEventListener("abort", leave, { once: true });
    read.promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", leave));
  });
}

/**
 * `sessionId` is the chat that names the file: `/workspace/…` and relative paths are looked up in
 * that chat's own folder. Capture the profile before waiting for a slot or the viewport.
 */
export async function readDataUrl(path: string, fresh = false, sessionId?: string, signal?: AbortSignal, profile = chatProfile() ?? ""): Promise<string> {
  signal?.throwIfAborted();
  const key = fileKey(path, sessionId, profile);
  if (fresh) {
    // An HTML preview can be rewritten between replies. No old copy may be reused or repopulated.
    cache.delete(key);
    pending.delete(key);
  } else {
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    const read = pending.get(key);
    if (read) return watch(key, read, signal);
  }
  const params = new URLSearchParams({ path });
  if (profile) params.set("profile", profile);
  if (sessionId) params.set("session_id", sessionId);
  const controller = new AbortController();
  const request = fresh && signal ? signal : controller.signal;
  const promise = schedule(request, async () => {
    const reply = await sdk.fetchJSON<{ dataUrl: string }>(`/api/fs/read-data-url?${params}`, { cache: "no-store", signal: request });
    return reply.dataUrl;
  });
  if (fresh) return promise;

  const read = { controller, promise, readers: 0 };
  pending.set(key, read);
  promise.then(
    (dataUrl) => {
      if (pending.get(key) !== read) return;
      pending.delete(key);
      if (typeof dataUrl === "string") cache.set(key, dataUrl, dataUrl.length);
    },
    () => {
      if (pending.get(key) === read) pending.delete(key);
    },
  );
  return watch(key, read, signal);
}

/** Cache a missing picture, but allow a cancelled read or a temporary outage to be retried. */
export async function readImageDataUrl(path: string, sessionId?: string, signal?: AbortSignal, profile = chatProfile() ?? ""): Promise<string> {
  const key = fileKey(path, sessionId, profile);
  if (missingImages.has(key)) throw new Error("Image unavailable");
  const url = await readDataUrl(path, false, sessionId, signal, profile).catch((error) => {
    if (!signal?.aborted && httpStatus(error) === 404) missingImages.add(key);
    throw error;
  });
  signal?.throwIfAborted();
  if (url?.startsWith("data:image/")) return url;
  missingImages.add(key);
  throw new Error("Not an image");
}

export function decodeText(dataUrl: string): string {
  const comma = dataUrl.indexOf(",");
  if (dataUrl.length - comma - 1 > Math.ceil(PREVIEW_MAX_BYTES / 3) * 4) throw new Error("too large");
  const binary = atob(dataUrl.slice(comma + 1));
  if (binary.length > PREVIEW_MAX_BYTES) throw new Error("too large");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

/** Draws every file placeholder under `root` that has not been drawn yet. `sessionId` is the chat the reply is in. */
export function drawAgentFiles(root: HTMLElement, sessionId?: string, profile = chatProfile() ?? "") {
  const stop: (() => void)[] = [];
  for (const node of Array.from(root.querySelectorAll<HTMLElement>(".tl-file:not([data-drawn])"))) {
    node.dataset.drawn = "1";
    const path = node.dataset.path ?? "";
    const kind = mediaKind(path);
    if (kind === "pdf") drawViewerChip(node, path, sessionId, "pdf");
    else if (kind) drawPlayer(node, path, kind, sessionId);
    else if (node.dataset.preview === "1" || IMAGE.test(path)) {
      const stopFile = watchChatFile(node, path, sessionId, profile);
      stop.push(() => {
        stopFile();
        delete node.dataset.drawn;
      });
    } else if (isTextPath(path)) drawViewerChip(node, path, sessionId, "document");
    else drawDownload(node, path, sessionId);
  }
  return () => {
    for (const cancel of stop) cancel();
    forgetDetached();
  };
}

function chip(node: HTMLElement): HTMLElement {
  return node.querySelector<HTMLElement>(".tl-file-chip") ?? node;
}

function markUnavailable(node: HTMLElement) {
  const label = chip(node);
  label.classList.add("tl-file-missing");
  label.title = t.fileUnavailable;
}

// ---- Paths named in a reply (pathLinks.ts) --------------------------------------------------------
// Nothing is asked before a click, so a reply full of paths costs no requests. A click asks Hermes
// what the path is, with `HEAD /api/fs/download` and the chat's id, which resolves `~`, `/workspace`
// and relative paths in the chat's own folder as the agent's terminal sees them (Android's
// docs/features/files-and-artifacts.md, section 7). Then a file is saved, a picture shown, and a
// folder opened in the Files tab. The answer is kept for a short while: clicking again asks once.

const KEEP_MS = 30_000;
const answers = new Map<string, { at: number; answer: Promise<PathInfo> }>();

/** What Hermes says of a path for this chat, asked at most once in `KEEP_MS`. A failed request is not kept. */
function lookUp(path: string, profile: string | undefined, sessionId?: string): Promise<PathInfo> {
  const key = `${profile ?? ""}\0${sessionId ?? ""}\0${path}`;
  const now = Date.now();
  for (const [old, entry] of answers) if (now - entry.at > KEEP_MS) answers.delete(old);
  const kept = answers.get(key);
  if (kept) return kept.answer;
  const answer = pathInfo(path, { profile, sessionId });
  answers.set(key, { at: now, answer });
  answer.catch(() => answers.delete(key));
  return answer;
}

export interface PathContext {
  /** The stored chat the reply is in. */
  sessionId?: string;
  /** The chat's folder, for a relative folder path. */
  cwd?: string;
  notice: (text: string) => void;
  /** Opens a host folder in the Files tab. */
  openFolder?: (folder: string) => void;
}

/** A click on a path link: ask Hermes what it is, then open it. */
export async function openPathLink(link: HTMLElement, path: string, ctx: PathContext) {
  if (link.getAttribute("aria-busy") === "true") return;
  link.setAttribute("aria-busy", "true");
  // Read once: every step names the chat the click was in, whichever is open when Hermes answers.
  const profile = chatProfile();
  try {
    const info = await lookUp(path, profile, ctx.sessionId);
    // The reply was left meanwhile (another chat, another tab): nothing opens over the page now.
    if (!link.isConnected) return;
    const action = pathAction(info, path);
    link.classList.toggle("tl-path-missing", action === "missing");
    if (action === "missing") {
      link.title = t.pathMissing;
      ctx.notice(`${t.pathMissing}: ${path}`);
    } else if (action === "refused") {
      ctx.notice(t.pathRefused.replace("{status}", String(info.status)));
    } else if (action === "image") {
      openVisual(link, { kind: "image", path, origin: { profile, sessionId: ctx.sessionId } });
    } else if (action === "media" || action === "pdf") {
      const kind = mediaKind(path);
      if (kind) openFileViewer(link, path, kind, { profile, sessionId: ctx.sessionId }, info.size);
    } else if (action === "document") {
      openDocument(link, path, ctx.sessionId, profile);
    } else if (action === "download") {
      if (info.size !== undefined && info.size > MAX_UPLOAD && !await askConfirm(t.pathLarge.replace("{size}", formatSize(info.size)))) return;
      await downloadFile(path, { profile, sessionId: ctx.sessionId });
    } else {
      // The Files tab lists the Hermes host's disk; `/api/fs/*` answered for the bot's terminal.
      // Only when those are one machine is the folder the same one there.
      const folder = folderTarget(path, ctx.cwd);
      const local = folder && ctx.openFolder ? await terminalIsLocal(profile) : null;
      if (folder && local === true) ctx.openFolder?.(folder);
      else ctx.notice(t.pathFolder.replace("{path}", path));
    }
  } catch (e) {
    ctx.notice(`${t.pathOpenFailed} ${errorText(e)}`.trim());
  } finally {
    link.removeAttribute("aria-busy");
  }
}

// HTML files can be rewritten between replies. Cache only the text of recently unloaded cards,
// by this occurrence in the transcript. A new card always reads the file again.
const previews = new Lru<string>(12, 8_000_000);
let nextPreview = 0;

// Record the last drawn size while the row is laid out. Reading it on eviction would force the
// browser to lay out rows already skipped by content-visibility.
const sizes = new WeakMap<Element, { width: number; height: number }>();
const measure = typeof ResizeObserver === "undefined" ? null : new ResizeObserver((entries) => {
  for (const entry of entries) {
    const box = entry.borderBoxSize?.[0];
    if (box?.inlineSize && box.blockSize) sizes.set(entry.target, { width: box.inlineSize, height: box.blockSize });
  }
});

/** A user attachment starts with a file chip, like a picture in an assistant reply. */
export function watchAttachment(node: HTMLElement, path: string, name: string, sessionId: string | undefined, profile: string) {
  return watchChatFile(node, path, sessionId, profile, name);
}

/** Keep the same observed slot for its whole life. A quick scroll back keeps the actual frame,
 * including any running script. Once far away, retain only the space it took and bounded caches. */
function watchChatFile(node: HTMLElement, path: string, sessionId: string | undefined, profile: string, thumbName?: string) {
  const preview = node.dataset.preview === "1" ? String(++nextPreview) : "";
  const thumb = thumbName !== undefined;
  let controller: AbortController | null = null;
  let shown: HTMLElement | null = null;
  let frameHeight = "160px";
  let timer: number | undefined;

  // An effect can run again on the same slot, even for another chat. Never save its old
  // contents as the fallback: that could retain or restore a previous picture or frame.
  function resetLabel() {
    const label = document.createElement("span");
    label.className = "tl-file-chip";
    label.textContent = thumbName ?? (path.split("/").pop() || path);
    node.replaceChildren(label);
    if (!thumb) node.classList.remove("tl-file-block");
  }
  if (thumb || (node.firstElementChild && node.firstElementChild.className !== "tl-file-chip")) resetLabel();

  const show = async (signal: AbortSignal) => {
    let content: HTMLElement;
    if (preview) {
      let page = previews.get(preview);
      if (page === undefined) {
        const data = await readDataUrl(path, true, sessionId, signal, profile);
        if (signal.aborted || !node.isConnected) return;
        page = decodeText(data);
      } else previews.delete(preview);
      content = previewCard(node, path, page, frameHeight);
    } else {
      const inline = thumb && path.startsWith("data:image/");
      const data = inline ? path : await readImageDataUrl(path, sessionId, signal, profile);
      if (signal.aborted || !node.isConnected) return;
      // Leave the previous space in place until the new bitmap has its dimensions.
      const image = await scheduleDecode(signal, () => chatImage(node, thumb ? "" : path, data, signal));
      if (!image || signal.aborted || !node.isConnected) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tl-image-button";
      const name = inline ? t.imageMarker : thumbName || image.alt;
      button.title = `${t.preview} ${name}`;
      button.setAttribute("aria-label", button.title);
      button.addEventListener("click", () => openVisual(button, {
        kind: "image", path: inline ? name : path, src: data, origin: { profile, sessionId },
      }));
      button.append(image);
      content = button;
    }
    if (!thumb) node.classList.add("tl-file-block");
    node.replaceChildren(content);
    shown = content;
    measure?.observe(content);
  };

  const keep = () => {
    if (timer !== undefined) window.clearTimeout(timer);
    timer = undefined;
  };
  const release = () => {
    keep();
    if (!shown || !node.isConnected) return;
    const frame = preview ? shown.querySelector("iframe") : null;
    // A sandbox cannot safely export its state. Keep the edited frame itself for this card.
    if (frame && interacted.has(frame)) return;
    // Only the one active preview needs another check. Clicking blank space outside its
    // sandbox can move focus back to the document without a focusin event.
    if (preview && shown.contains(document.activeElement)) {
      later();
      return;
    }
    if (frame) {
      frameHeight = frame.style.height;
      const saved = pages.get(frame);
      if (saved) previews.set(preview, saved.page, saved.page.length);
    }
    const { width, height } = sizes.get(shown) ?? shown.getBoundingClientRect();
    const space = document.createElement("span");
    space.className = `${shown.className} tl-file-space`;
    if (!preview) space.style.width = `${width}px`;
    space.style.height = `${height}px`;
    measure?.unobserve(shown);
    node.replaceChildren(space);
    shown = null;
    controller = null;
    if (frame) forgetDetached();
  };
  function later() {
    if (timer === undefined) timer = window.setTimeout(release, 1000);
  }

  const stop = watchViewport(node, (near) => {
    if (!near) {
      if (shown) later();
      else {
        controller?.abort();
        controller = null;
      }
      return;
    }
    keep();
    if (controller) return;
    controller = new AbortController();
    const { signal } = controller;
    show(signal).catch(() => {
      if (signal.aborted || !node.isConnected) return;
      resetLabel();
      markUnavailable(node);
    });
  });
  return () => {
    stop();
    keep();
    controller?.abort();
    if (shown) {
      measure?.unobserve(shown);
      shown = null;
      if (node.isConnected) resetLabel();
    }
    if (preview) previews.delete(preview);
  };
}

async function chatImage(node: HTMLElement, path: string, dataUrl: string, signal: AbortSignal) {
  if (!node.isConnected) return;
  const image = document.createElement("img");
  image.decoding = "async";
  image.className = path ? "tl-file-image" : "tl-thumb";
  image.alt = path.split("/").pop() ?? "";
  // Assigning src can start decoding. Clear it if the slot leaves before decode settles.
  const cancel = () => image.removeAttribute("src");
  signal.addEventListener("abort", cancel, { once: true });
  try {
    image.src = dataUrl;
    if (image.decode) await image.decode();
  } finally {
    signal.removeEventListener("abort", cancel);
  }
  return image;
}

function drawDownload(node: HTMLElement, path: string, sessionId?: string) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "tl-file-chip tl-file-download";
  button.textContent = path.split("/").pop() || path;
  button.title = `${t.download} ${path}`;
  button.addEventListener("click", async () => {
    try {
      await downloadFile(path, { profile: chatProfile(), sessionId });
    } catch {
      markUnavailable(node);
    }
  });
  node.replaceChildren(button);
}

// ---- Audio, video and PDFs (mediaView.ts) ---------------------------------------------------------

/** A sound or a video the reply delivered: a player in the reply, with the download beside it. */
function drawPlayer(node: HTMLElement, path: string, kind: "video" | "audio", sessionId?: string) {
  const origin: FileOrigin = { profile: chatProfile(), sessionId };
  const name = path.split("/").pop() || path;
  const card = document.createElement("span");
  card.className = "tl-media";
  const box = document.createElement("span");
  box.className = "tl-media-box";
  const foot = document.createElement("span");
  foot.className = "tl-media-foot";
  const label = document.createElement("span");
  label.className = "tl-media-name";
  label.textContent = name;
  label.title = path;
  const save = document.createElement("button");
  save.type = "button";
  save.className = "tl-inline-action";
  save.textContent = t.download;
  save.addEventListener("click", () =>
    saveFile(path, origin).catch(() => {
      label.classList.add("tl-file-missing");
      label.title = t.fileUnavailable;
    }),
  );
  foot.append(label, save);
  card.append(box, foot);
  node.replaceChildren(card);
  // Leaving the page pauses a player; nothing else holds on to it. A chat can hold many voice
  // replies: a sound is read only when it is played, a video far enough for its first frame.
  drawMedia(box, path, kind, origin, { preload: kind === "audio" ? "none" : "metadata" });
}

export const OPEN_DOCUMENT = "talaria:open-document";
export interface DocumentTarget { path: string; sessionId?: string; profile?: string }
export interface VisualTarget {
  kind: "image" | "pdf";
  path: string;
  origin: FileOrigin;
  size?: number;
  /** Already displayed thumbnail, including images stored inline in a user message. */
  src?: string;
}

export function openVisual(from: HTMLElement, target: VisualTarget) {
  from.dispatchEvent(new CustomEvent<VisualTarget>(OPEN_DOCUMENT, { bubbles: true, detail: target }));
}

export function openDocument(from: HTMLElement, path: string, sessionId?: string, profile = chatProfile()) {
  from.dispatchEvent(new CustomEvent<DocumentTarget>(OPEN_DOCUMENT, { bubbles: true, detail: { path, sessionId, profile } }));
}

/** Keep the reply small. Nothing is fetched until the reader opens the chip. */
function drawViewerChip(node: HTMLElement, path: string, sessionId: string | undefined, kind: "pdf" | "document") {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "tl-file-chip tl-file-download tl-file-preview";
  const name = document.createElement("span");
  name.textContent = path.split("/").pop() || path;
  const hint = document.createElement("span");
  hint.textContent = t.preview;
  button.append(name, hint);
  button.title = `${t.preview} ${path}`;
  button.addEventListener("click", () => {
    if (kind === "pdf") openFileViewer(button, path, kind, { profile: chatProfile(), sessionId });
    else openDocument(button, path, sessionId);
  });
  node.replaceChildren(button);
}

/** PDFs share the resizable preview with pictures. Video and audio keep their players. */
export function openFileViewer(from: HTMLElement, path: string, kind: MediaKind, origin: FileOrigin, size?: number) {
  if (kind === "pdf") return openVisual(from, { kind, path, origin, size });
  const name = path.split("/").pop() || path;
  const save = document.createElement("button");
  save.type = "button";
  save.className = "tl-viewer-close";
  save.textContent = t.download;
  save.addEventListener("click", () => {
    saveFile(path, origin).catch(() => (save.textContent = t.fileUnavailable));
  });
  openFullScreen(from, name, (content) => drawMedia(content, path, kind, origin, { size, autoplay: true }), [save]);
}

function previewCard(node: HTMLElement, path: string, page: string, height: string) {
  const name = path.split("/").pop() ?? path;
  const card = document.createElement("div");
  card.className = "tl-preview";
  const head = document.createElement("div");
  head.className = "tl-preview-head";
  const title = document.createElement("span");
  title.textContent = name;
  title.title = path;
  const open = document.createElement("button");
  open.type = "button";
  open.className = "tl-copy";
  open.textContent = t.openFull;
  head.append(title, open);
  const body = document.createElement("div");
  body.className = "tl-preview-body";
  const frame = sandboxedFrame(page, (height) => {
    const clamped = Math.min(Math.max(height, 60), CARD_MAX_HEIGHT);
    frame.style.height = `${clamped}px`;
    body.classList.toggle("tl-preview-cut", height > CARD_MAX_HEIGHT);
  });
  frame.style.height = height;
  body.appendChild(frame);
  card.append(head, body);
  open.addEventListener("click", () =>
    openFullScreen(node, name, (container) => {
      const full = sandboxedFrame(page);
      full.className = "tl-viewer-frame";
      container.appendChild(full);
    }),
  );
  return card;
}

function themeStyle(): string {
  const style = getComputedStyle(document.querySelector(".tl-root") ?? document.documentElement);
  const value = (name: string) => style.getPropertyValue(name).trim();
  return (
    `:root{--foreground:${value("--tl-fg")};--muted-foreground:${value("--tl-muted")};` +
    `--accent:${value("--tl-primary")};--border:${value("--tl-border")};--card:${value("--tl-surface")};` +
    `color-scheme:light dark}` +
    `html,body{margin:0;background:transparent;color:var(--foreground);` +
    `font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif}`
  );
}

const POLICY =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; " +
  "img-src data: blob:; media-src data: blob:; font-src data:; form-action 'none'";

// Report height and a one-way interaction flag. The frame keeps all field values and script state.
// A trusted click covers controls drawn by a script, including a canvas.
const MEASURE =
  "<script>(function(){function s(){parent.postMessage({talariaPreviewHeight:" +
  "Math.ceil(document.documentElement.scrollHeight)},'*')}" +
  "function changed(e){if(e.isTrusted)parent.postMessage({talariaPreviewInteracted:true},'*')}" +
  "for(const type of ['input','change','click'])addEventListener(type,changed,true);" +
  "addEventListener('load',s);if(window.ResizeObserver)new ResizeObserver(s).observe(document.documentElement);s()})()</script>";

// Preview frames that report their height, and what to do with it. One window listener serves
// them all; a frame leaves the map once it is out of the page (see forgetDetached).
const measured = new Map<HTMLIFrameElement, (height: number) => void>();
const interacted = new WeakSet<HTMLIFrameElement>();

function onFrameMessage(event: MessageEvent) {
  for (const [frame, onHeight] of measured) {
    if (event.source !== frame.contentWindow || !frame.contentWindow) continue;
    // Ignore unsolicited retention requests from background cards.
    if (event.data?.talariaPreviewInteracted === true && document.activeElement === frame) interacted.add(frame);
    const height = event.data?.talariaPreviewHeight;
    if (Number.isFinite(height)) onHeight(height);
    return;
  }
}

// Each frame's page, so a theme change can write it again with the new colours.
const pages = new WeakMap<HTMLIFrameElement, { page: string; measure: boolean }>();

/** The page as the frame gets it: the policy and the theme first, then the page's own content. */
export function frameDocument(page: string, measure: boolean): string {
  const head = `<meta http-equiv="Content-Security-Policy" content="${POLICY}"><style>${themeStyle()}</style>`;
  // The policy goes right after the page's doctype so it precedes everything of the page's.
  const doctype = /^\s*<!doctype[^>]*>/i.exec(page);
  const rest = doctype ? page.slice(doctype[0].length) : page;
  return `<!doctype html>${head}${rest}${measure ? MEASURE : ""}`;
}

function sandboxedFrame(page: string, onHeight?: (height: number) => void): HTMLIFrameElement {
  const frame = document.createElement("iframe");
  // Scripts only: no same-origin, forms, pop-ups, top navigation or downloads.
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("referrerpolicy", "no-referrer");
  frame.className = "tl-preview-frame";
  frame.srcdoc = frameDocument(page, Boolean(onHeight));
  pages.set(frame, { page, measure: Boolean(onHeight) });
  if (onHeight) {
    if (measured.size === 0) window.addEventListener("message", onFrameMessage);
    measured.set(frame, onHeight);
  }
  return frame;
}

/** Writes the previews under `root` again so they take the current theme's colours. */
export function rethemePreviews(root: HTMLElement) {
  for (const frame of Array.from(root.querySelectorAll<HTMLIFrameElement>("iframe.tl-preview-frame"))) {
    const saved = pages.get(frame);
    if (saved && !interacted.has(frame)) frame.srcdoc = frameDocument(saved.page, saved.measure);
  }
}

// Full-screen viewers that are open, so one left behind by an unmounted .tl-root is closed.
const viewers = new Map<HTMLElement, () => void>();

/**
 * Lets go of preview frames and viewers no longer in the page: their listeners would otherwise
 * stay on window and document, holding the frame and its page. Frames are created and attached in
 * the same task, so a new frame is never swept before it is shown.
 */
export function forgetDetached() {
  if (!measured.size && !viewers.size) return;
  for (const frame of Array.from(measured.keys())) {
    if (!frame.isConnected) measured.delete(frame);
  }
  if (measured.size === 0) window.removeEventListener("message", onFrameMessage);
  for (const [overlay, dismiss] of Array.from(viewers)) {
    if (!overlay.isConnected) dismiss();
  }
}

function openFullScreen(
  from: HTMLElement,
  title: string,
  fill: (container: HTMLElement) => void | (() => void),
  actions: HTMLElement[] = [],
) {
  // Only over the page it was opened from: a viewer outside it would be hidden under the page, and
  // would still play and take the keyboard. One viewer at a time.
  const host = from.closest(".tl-root");
  if (!host) return;
  for (const dismissOther of Array.from(viewers.values())) dismissOther();
  const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const overlay = document.createElement("div");
  overlay.className = "tl-viewer";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  const bar = document.createElement("div");
  bar.className = "tl-viewer-bar";
  const name = document.createElement("span");
  name.textContent = title;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "tl-viewer-close";
  close.textContent = t.close;
  const buttons = document.createElement("div");
  buttons.className = "tl-viewer-actions";
  buttons.append(...actions, close);
  bar.append(name, buttons);
  const content = document.createElement("div");
  content.className = "tl-viewer-content";
  const cleanup = fill(content);
  overlay.append(bar, content);
  // Taken before a dialog under the viewer sees the key (dialog.ts listens without capture): Escape
  // closes the viewer only, and Tab is the browser's to move, within the viewer.
  const onKey = (event: KeyboardEvent) => {
    if (!overlay.isConnected) return dismiss();
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    } else if (event.key === "Tab") {
      event.stopPropagation();
    }
  };
  const onFocus = (event: FocusEvent) => {
    if (overlay.isConnected && event.target instanceof Node && !overlay.contains(event.target)) close.focus();
  };
  const dismiss = () => {
    overlay.remove();
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("focusin", onFocus);
    viewers.delete(overlay);
    if (typeof cleanup === "function") cleanup();
    if (before && before.isConnected) before.focus();
  };
  close.addEventListener("click", dismiss);
  overlay.addEventListener("click", (event) => {
    if (event.target === content) dismiss();
  });
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("focusin", onFocus);
  viewers.set(overlay, dismiss);
  host.appendChild(overlay);
  close.focus();
}

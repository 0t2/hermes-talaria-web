// A shell on the Hermes host, over the Webapp's own socket `/api/host-terminal`. What follows is
// read from Hermes's hermes_cli/web_host_terminal_sessions.py and web_routers/webapp.py, which are
// the same in 0.23.6 and 1.0.0:
//
// - Every dial needs a ticket of its own: `POST /api/webapp/socket-ticket?socket=host-terminal`,
//   single use, 30 seconds (sdk.buildWsUrl). Only the Webapp mints one; elsewhere the answer is 404,
//   and so the feature says it is not offered here. There are no roles: whoever is signed in to the
//   Webapp may open one. The shell runs as the user Hermes runs as, on the Hermes host itself.
// - A new shell: `cols`, `rows`, `profile` (its Hermes home and settings) and `cwd` (a folder; a
//   file's folder; the home folder when it is neither). Back to one: `attach=<terminalId>` with the
//   same `profile`. Ending one: `attach=<terminalId>&action=close`, answered with
//   `{terminalId, closed: true}` and close code 1000.
// - The first frame is text: META_PREFIX and JSON (`terminalId`, `cwd`, `shell`, `reconnected`,
//   `truncated`, `retentionSeconds`). Then exactly one binary frame, empty or not, is the replay:
//   the newest output Hermes kept (up to 1 MiB), with every terminal query programs sent in it.
//   The shell's output follows in binary frames. A later empty binary frame is only the server
//   checking that the page is still there.
// - Input is text frames. A frame that is exactly `ESC[RESIZE:<cols>;<rows>]` resizes instead; the
//   kernel signals the program only when the size changes.
// - A shell with no window is kept for `retentionSeconds` (15 minutes), then ended. Shells do not
//   outlive a restart of Hermes.
import { SignedOutError } from "./sdk";
import { t, type Strings } from "./strings";
import { errorText, httpStatus } from "./util";

export const META_PREFIX = "\u0000HERMES_TERMINAL_META:";
const TERMINAL_ID = /^[A-Za-z0-9_-]{43}$/;
/** Pasted text is sent in frames of at most this many characters. */
const FRAME_CHARS = 32 * 1024;
/** How long to wait before each new try when the connection drops under an open shell. */
export const RECONNECT_DELAYS = [500, 2000, 5000];
/** How long ending a shell may take before the page says Hermes did not confirm it. */
const END_WAIT = 5000;
/** Starts the screen over (RIS). Written into the output, so it comes after what is still being drawn. */
export const RESET = "\u001bc";

export interface TerminalMeta {
  terminalId: string;
  cwd: string;
  shell: string;
  reconnected: boolean;
  /** The output shown after an attach leaves out older output. */
  truncated: boolean;
  closed: boolean;
}

/** The text frame that says which shell this is, or null for any other frame. */
export function readMeta(text: string): TerminalMeta | null {
  if (!text.startsWith(META_PREFIX)) return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text.slice(META_PREFIX.length));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || typeof raw.terminalId !== "string" || !TERMINAL_ID.test(raw.terminalId)) return null;
  return {
    terminalId: raw.terminalId,
    cwd: typeof raw.cwd === "string" ? raw.cwd : "",
    shell: typeof raw.shell === "string" ? raw.shell : "",
    reconnected: raw.reconnected === true,
    truncated: raw.truncated === true,
    closed: raw.closed === true,
  };
}

/** The frame that resizes the shell's terminal, inside the sizes Hermes accepts on a dial. */
export function resizeFrame(cols: number, rows: number): string {
  const clamp = (n: number, max: number) => Math.max(2, Math.min(max, Math.floor(n) || 2));
  return `\u001b[RESIZE:${clamp(cols, 2000)};${clamp(rows, 1000)}]`;
}

/** Typed or pasted text as frames, a long paste split without cutting a character in two. */
export function inputFrames(text: string, size = FRAME_CHARS): string[] {
  const frames: string[] = [];
  let at = 0;
  while (at < text.length) {
    let end = Math.min(text.length, at + size);
    const last = text.charCodeAt(end - 1);
    if (end < text.length && last >= 0xd800 && last <= 0xdbff) end--;
    frames.push(text.slice(at, end));
    at = end;
  }
  return frames;
}

/**
 * Pasted text without control characters other than tab and line breaks. A pasted `ESC[201~`
 * would end the shell's bracketed paste early and run what follows at once, as if typed.
 */
export function cleanPaste(text: string): string {
  return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, "");
}

/** What to ask before opening a link a program printed (OSC 8): http and https only. */
export function linkQuestion(uri: string): { url: string; question: string } | null {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  return { url: url.href, question: `${t.linkConfirm.replace("{host}", url.hostname)}\n\n${url.href}` };
}

/** Bytes xterm hands over as a string, one character per byte (some mouse reports). */
export function binaryBytes(data: string): Uint8Array {
  const bytes = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i) & 0xff;
  return bytes;
}

export interface Place {
  /** The bot whose Hermes home and settings the shell gets; the launch profile when undefined. */
  profile?: string;
  /** The folder a new shell starts in. */
  cwd?: string;
}

/** The query of a dial: a new shell, the shell `attach`, or ending it. */
export function dialParams(place: Place, size: { cols: number; rows: number }, attach?: string | null, close = false): Record<string, string> {
  const params: Record<string, string> = {};
  // Hermes checks that a shell is reached under the profile it was opened for.
  if (place.profile) params.profile = place.profile;
  if (attach) {
    params.attach = attach;
    if (close) params.action = "close";
    return params;
  }
  if (place.cwd) params.cwd = place.cwd;
  params.cols = String(Math.max(2, Math.min(2000, Math.floor(size.cols) || 80)));
  params.rows = String(Math.max(2, Math.min(1000, Math.floor(size.rows) || 24)));
  return params;
}

export type CloseOutcome = "closed" | "exited" | "expired" | "elsewhere" | "full" | "refused" | "startFailed" | "lost";

/** What a close of the terminal's socket means (pty_session.py, web_host_terminal_sessions.py). */
export function closeOutcome(code: number, reason: string): CloseOutcome {
  switch (code) {
    case 1000:
      return "closed";
    case 4410:
      // Also a shell the server ended (expiry, a deleted profile); only one that exited by itself
      // carries this reason.
      return reason === "Process exited" ? "exited" : "expired";
    case 4409:
      return "elsewhere";
    case 1013:
      return "full";
    // 4403 also comes after the socket opened (a shell of another sign-in or profile). The gate's
    // 4401, 4403, 4404 and 4408 are sent before it opens, which a browser only sees as 1006.
    case 4403:
    case 4404:
    case 4408:
      return "refused";
    case 1011:
      // Before the shell is named: it could not start, and Hermes wrote why into the terminal.
      // After: a keepalive ping went unanswered (`TerminalLink` goes back to the shell then).
      return "startFailed";
    default:
      // 1001: the page stopped taking output, and Hermes asks it to come back; 1006 and the rest:
      // the connection dropped. The shell lives on.
      return "lost";
  }
}

export type Failure = "unavailable" | "signedOut" | "refused" | "full" | "startFailed" | "lost";

export type LinkState =
  | { kind: "connecting" }
  | { kind: "reconnecting" }
  | { kind: "open" }
  | { kind: "ended"; why: "closed" | "exited" | "expired" }
  | { kind: "elsewhere" }
  | { kind: "failed"; why: Failure; detail?: string }
  | { kind: "closing" }
  | { kind: "closeFailed"; detail?: string };

/** What a failed ticket or dial means. */
export function dialFailure(e: unknown): Failure {
  if (e instanceof SignedOutError) return "signedOut";
  const status = httpStatus(e);
  // Not the Webapp: no route, or a surface that mints no host-terminal ticket.
  if (status === 404 || status === 405) return "unavailable";
  if (status === 403) return "refused";
  return "lost";
}

export type NoteAction = "new" | "attach" | "retry" | "end" | "leave";

/** What the dialog says above the terminal in `state`, and what it offers. Null: nothing to say. */
export function terminalNote(state: LinkState): { text: keyof Strings; actions: NoteAction[]; error?: boolean } | null {
  switch (state.kind) {
    case "open":
      return null;
    case "connecting":
      return { text: "terminalConnecting", actions: [] };
    case "reconnecting":
      return { text: "terminalReconnecting", actions: [] };
    case "closing":
      return { text: "terminalClosing", actions: [] };
    case "closeFailed":
      return { text: "terminalCloseFailed", actions: ["end", "leave"], error: true };
    case "elsewhere":
      return { text: "terminalElsewhere", actions: ["attach"] };
    case "ended":
      return { text: state.why === "expired" ? "terminalExpired" : "terminalEnded", actions: ["new"] };
    case "failed":
      switch (state.why) {
        case "unavailable":
          return { text: "terminalUnavailable", actions: [], error: true };
        case "signedOut":
          return { text: "signedOutError", actions: ["retry"], error: true };
        case "refused":
          return { text: "terminalRefused", actions: ["retry"], error: true };
        case "full":
          return { text: "terminalFull", actions: ["retry"], error: true };
        case "startFailed":
          return { text: "terminalStartFailed", actions: ["new"], error: true };
        default:
          return { text: "terminalLost", actions: ["retry"], error: true };
      }
  }
}

/** Enough of a WebSocket for the link; tests give a stand-in. */
export interface SocketLike {
  binaryType: string;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  send(data: string | Uint8Array): void;
  close(code?: number): void;
}

export interface LinkDeps {
  /** Mints a ticket and opens `/api/host-terminal` with `params`. */
  dial(params: Record<string, string>): Promise<SocketLike>;
  /** Runs `run` after `ms`; the function returned cancels it. */
  later(ms: number, run: () => void): () => void;
}

export interface LinkEvents {
  state(state: LinkState): void;
  /** A shell is shown (again). The screen is started over in the output itself (`RESET`). */
  attached(meta: TerminalMeta): void;
  /** What to draw. `drawn`, when given, is called once the screen has drawn it. */
  output(data: Uint8Array | string, drawn?: () => void): void;
}

/**
 * One terminal window's link to its shell: opens one, follows it through dropped connections, and
 * ends it. The shell stays the same across reconnects (`attach`), so what runs in it goes on.
 */
export class TerminalLink {
  /** The shell shown, once Hermes has named it. */
  id: string | null = null;
  state: LinkState = { kind: "connecting" };
  private size = { cols: 80, rows: 24 };
  private socket: SocketLike | null = null;
  /** Counts dials, so that the events of a socket given up on are not taken for the current one's. */
  private generation = 0;
  private attempts = 0;
  private cancelRetry: (() => void) | null = null;
  /** The current socket has said which shell it shows: input and resizes may go. */
  private live = false;
  /** The next binary frame is the replay. */
  private replayNext = false;
  /**
   * The replay being drawn. The screen answers the queries in it as it draws them, and those
   * answers are not the user's: input is dropped until it is drawn, as Hermes's own client does.
   */
  private replay: object | null = null;
  private dialing = false;
  /** end() has been called: a shell named from now on is to be ended, not shown. */
  private ending = false;
  /** Wakes an end() waiting for the shell's name. */
  private named: ((id: string | null) => void) | null = null;
  private disposed = false;

  constructor(
    private deps: LinkDeps,
    private events: LinkEvents,
    private place: Place,
  ) {}

  /** Shows this link's shell again, or opens a new one: with `fresh`, or when there is none. */
  async connect(fresh = false): Promise<void> {
    if (this.disposed) return;
    if (fresh) {
      this.id = null;
      this.attempts = 0;
    }
    this.stopRetry();
    this.drop();
    const mine = ++this.generation;
    this.set(this.attempts > 0 ? { kind: "reconnecting" } : { kind: "connecting" });
    let socket: SocketLike;
    this.dialing = true;
    try {
      socket = await this.deps.dial(dialParams(this.place, this.size, this.id));
    } catch (e) {
      if (mine !== this.generation || this.disposed) return;
      this.dialing = false;
      if (this.ending) return this.named?.(this.id);
      const why = dialFailure(e);
      if (why === "lost" && this.retry()) return;
      this.set({ kind: "failed", why, detail: errorText(e) });
      return;
    }
    if (mine !== this.generation || this.disposed) {
      socket.close(1000);
      return;
    }
    this.dialing = false;
    this.socket = socket;
    socket.binaryType = "arraybuffer";
    socket.onmessage = (event) => mine === this.generation && this.receive(event.data);
    socket.onclose = (event) => mine === this.generation && this.closed(event.code, event.reason);
  }

  /** Retry from the user: tries again at once, and afresh with the automatic tries. */
  tryAgain(): Promise<void> {
    this.attempts = 0;
    return this.connect();
  }

  input(text: string) {
    if (!this.live || !this.socket || this.replay) return;
    for (const frame of inputFrames(text)) this.socket.send(frame);
  }

  binary(data: string) {
    if (this.live && this.socket && !this.replay && data) this.socket.send(binaryBytes(data));
  }

  resize(cols: number, rows: number) {
    this.size = { cols, rows };
    if (this.live && this.socket) this.socket.send(resizeFrame(cols, rows));
  }

  /**
   * Ends the shell. True once Hermes confirms it (or there was none); the link is then done. A
   * shell still being opened is waited for, so that it is ended too.
   */
  async end(): Promise<boolean> {
    this.stopRetry();
    this.ending = true;
    let id = this.id;
    if (!id && (this.socket || this.dialing)) {
      this.set({ kind: "closing" });
      id = await this.nameOfShell();
    }
    if (!id) {
      this.dispose();
      return true;
    }
    this.set({ kind: "closing" });
    let detail: string | undefined;
    try {
      if (await this.endShell(id)) {
        this.id = null;
        this.dispose();
        return true;
      }
    } catch (e) {
      detail = errorText(e);
    }
    if (!this.disposed) this.set({ kind: "closeFailed", detail });
    return false;
  }

  /** Lets go of the shell without ending it: Hermes keeps it for a while, then ends it. */
  dispose() {
    this.disposed = true;
    this.stopRetry();
    this.drop();
  }

  /** The name Hermes gives the shell being opened, or null when none comes in time. */
  private nameOfShell(): Promise<string | null> {
    return new Promise((resolve) => {
      let cancel = () => {};
      const done = (id: string | null) => {
        if (this.named === done) this.named = null;
        cancel();
        resolve(id);
      };
      this.named = done;
      cancel = this.deps.later(END_WAIT, () => done(null));
    });
  }

  private async endShell(id: string): Promise<boolean> {
    const socket = await this.deps.dial(dialParams(this.place, this.size, id, true));
    return new Promise<boolean>((resolve) => {
      let done = false;
      const finish = (ended: boolean) => {
        if (done) return;
        done = true;
        cancel();
        socket.onmessage = null;
        socket.onclose = null;
        try {
          socket.close(1000);
        } catch {
          // already closed
        }
        resolve(ended);
      };
      const cancel = this.deps.later(END_WAIT, () => finish(false));
      socket.onmessage = (event) => {
        const meta = typeof event.data === "string" ? readMeta(event.data) : null;
        if (meta?.closed && meta.terminalId === id) finish(true);
      };
      socket.onclose = () => finish(false);
    });
  }

  private receive(data: unknown) {
    if (typeof data === "string") {
      const meta = readMeta(data);
      if (meta) {
        if (meta.closed) return;
        this.id = meta.terminalId;
        if (this.ending) {
          // Closed before Hermes named it: end it now that it can be named.
          this.named?.(meta.terminalId);
          return;
        }
        this.live = true;
        this.attempts = 0;
        this.replayNext = true;
        this.set({ kind: "open" });
        this.events.attached(meta);
        // Start over, and say so when the replay leaves out older output: it may then begin in
        // the middle of what a full-screen program drew.
        this.events.output(meta.truncated ? `${RESET}\u001b[2m[${t.terminalTrimmed}]\u001b[0m\r\n` : RESET);
        const { cols, rows } = this.size;
        // The window may have changed size since the dial named one. After a trimmed replay, a
        // step one row away and back makes a full-screen program redraw (an unchanged size
        // signals nothing), as Hermes's own client does.
        if (meta.truncated) this.socket?.send(resizeFrame(cols, rows > 2 ? rows - 1 : rows + 1));
        this.socket?.send(resizeFrame(cols, rows));
        return;
      }
      if (!data.startsWith(META_PREFIX)) this.events.output(data);
      return;
    }
    const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : data instanceof Uint8Array ? data : null;
    if (!bytes) return;
    if (this.replayNext) {
      this.replayNext = false;
      if (bytes.byteLength === 0) return;
      const token = {};
      this.replay = token;
      this.events.output(bytes, () => {
        if (this.replay === token) this.replay = null;
      });
      return;
    }
    if (bytes.byteLength > 0) this.events.output(bytes);
  }

  private closed(code: number, reason: string) {
    const named = this.live;
    this.socket = null;
    this.live = false;
    this.replayNext = false;
    this.replay = null;
    if (this.disposed) return;
    if (this.ending) {
      this.named?.(this.id);
      return;
    }
    let outcome = closeOutcome(code, reason);
    // A 1011 on a shell already shown is a keepalive that went unanswered: the shell lives on.
    if (outcome === "startFailed" && named) outcome = "lost";
    switch (outcome) {
      case "closed":
      case "exited":
      case "expired":
        this.id = null;
        this.set({ kind: "ended", why: outcome });
        return;
      case "elsewhere":
        this.set({ kind: "elsewhere" });
        return;
      case "startFailed":
        this.id = null;
        this.set({ kind: "failed", why: "startFailed" });
        return;
      case "full":
      case "refused":
        this.set({ kind: "failed", why: outcome });
        return;
      default:
        if (this.retry()) return;
        this.set({ kind: "failed", why: "lost" });
    }
  }

  /** Schedules the next automatic try when there is a shell to go back to. False when that is over. */
  private retry(): boolean {
    if (!this.id || this.attempts >= RECONNECT_DELAYS.length) return false;
    const delay = RECONNECT_DELAYS[this.attempts++];
    this.set({ kind: "reconnecting" });
    this.cancelRetry = this.deps.later(delay, () => {
      this.cancelRetry = null;
      void this.connect();
    });
    return true;
  }

  private stopRetry() {
    this.cancelRetry?.();
    this.cancelRetry = null;
  }

  private drop() {
    const socket = this.socket;
    this.socket = null;
    this.live = false;
    this.replayNext = false;
    this.replay = null;
    if (!socket) return;
    socket.onmessage = null;
    socket.onclose = null;
    try {
      socket.close(1000);
    } catch {
      // already closed
    }
  }

  private set(state: LinkState) {
    this.state = state;
    this.events.state(state);
  }
}

import { vaultRequests } from "./credentials";
// JSON-RPC 2.0 over the gateway's chat socket, /api/ws.
// Protocol notes: hermes-talaria docs/api/02-chat-streaming.md.
import { sdk } from "./sdk";

export interface GatewayEvent {
  type: string;
  session_id: string;
  payload?: Record<string, unknown>;
  /** The event's number within the chat, and the numbering it belongs to (`session.events.since`). */
  seq?: number;
  replay_epoch?: string;
  /** The turn the event belongs to: calls that act on the running turn name it. */
  execution_generation?: number;
}

export interface ServerRequest {
  id: string;
  method: string;
  params: Record<string, any>;
}

/** `open` after every successful (re)connection; `reconnecting` while the socket is down. */
export type ConnectionState = "connecting" | "open" | "reconnecting";

export class RpcError extends Error {
  constructor(public code: number, message: string, public data?: unknown, public method?: string) {
    super(message);
  }
}

/** The call never got an answer because the socket went away: it may or may not have run. */
export class ConnectionLost extends Error {}

interface Pending {
  method: string;
  resolve: (value: any) => void;
  reject: (error: Error) => void;
  timer: number;
  /** The socket it was sent on: only that socket's close fails it. */
  socket: WebSocket;
}

type Listener = (event: GatewayEvent) => void;
/** What the adopted socket last said: when, and how many frames so far. */
interface Inbound {
  at: number;
  frames: number;
}
type RequestListener = (request: ServerRequest) => void;
type StateListener = (state: ConnectionState, reconnected: boolean) => void;

const WINDOW_OWNED = new Set(["terminal.read", "preview.read", "window.read", "preview.act", "tour"]);
/** Requests for the Desktop app's own window, which no person answers here: declined at once. */
const DESKTOP_ONLY = new Set(["theme.apply", "theme.pick", "setup_beat"]);
/** Requests answered in a form of Talaria's own. Any other request shown is one Talaria does not answer. */
export const ANSWERED_REQUESTS = new Set(["approval", "clarify", "secret", "sudo", ...vaultRequests]);
/**
 * Server requests this client shows to the user: the ones it answers, and any other that waits for a
 * person (a password manager), shown so the user can skip it.
 */
export const isShownRequest = (method: string) => !WINDOW_OWNED.has(method) && !DESKTOP_ONLY.has(method);
const CALL_TIMEOUT_MS = 180_000;
// The reference web client pings every 15 s and gives up after 45 s.
const PING_EVERY_MS = 15_000;
const PING_DEADLINE_MS = 45_000;
// Ticks never land exactly 15 s apart: without this, a ping judged at 44.999 s waits a whole tick more.
const PING_SLACK_MS = 1_000;

/** What the ping timer remembers between ticks. */
export interface PingWatch {
  lastTick: number;
  /** When the oldest ping still without anything inbound after it was sent. */
  unanswered: number | null;
  /** A late tick already let one deadline pass. */
  graced: boolean;
}

/**
 * One tick of the ping timer: send a ping, or give the socket up. The deadline runs from a ping
 * that nothing answered, not from the last frame: a hidden tab's timers can fire a minute apart,
 * and a healthy idle socket says nothing between pings. A tick that itself came late (throttled,
 * or the machine slept) proves nothing, since an answer may be waiting to be read: that round only
 * pings, and the next tick judges.
 */
export function pingTick(watch: PingWatch, now: number, lastInbound: number): "ping" | "drop" {
  const late = now - watch.lastTick > PING_EVERY_MS * 2;
  watch.lastTick = now;
  if (watch.unanswered !== null && lastInbound >= watch.unanswered) {
    watch.unanswered = null;
    watch.graced = false;
  }
  if (watch.unanswered !== null && now - watch.unanswered >= PING_DEADLINE_MS - PING_SLACK_MS) {
    if (!late || watch.graced) return "drop";
    watch.graced = true;
  }
  watch.unanswered ??= now;
  return "ping";
}
/**
 * How long a probe waits for anything from the socket, and when it asks once more. Hermes's own clients
 * use the same numbers (apps/shared/src/gateway-liveness-policy.ts in Hermes 1.0.0).
 */
export const PROBE_TIMEOUT_MS = 5_000;
export const REPROBE_DELAY_MS = 3_000;

/**
 * What a probe that went unanswered means. With nothing under way, silence has no innocent reason: the
 * socket is gone. While a reply runs or a call waits, a busy server can be slow to answer even a ping,
 * so the first silence only earns one more probe; a second one drops the socket all the same.
 */
export function probeVerdict(state: { working: boolean; failures: number }): "drop" | "reprobe" {
  return state.working && state.failures < 2 ? "reprobe" : "drop";
}

// An open socket that never says gateway.ready would otherwise hold every call forever.
const READY_DEADLINE_MS = 15_000;
const RETRY_DELAYS_MS = [500, 1_000, 2_000, 4_000, 8_000, 15_000];

export class Gateway {
  private socket: WebSocket | null = null;
  private opening: Promise<void> | null = null;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private listeners = new Set<Listener>();
  private requestListeners = new Set<RequestListener>();
  private stateListeners = new Set<StateListener>();
  private wanted = false;
  private everOpened = false;
  private retry = 0;
  private retryTimer = 0;
  /** The adopted socket's ping; each socket clears only its own. */
  private pingTimer = 0;
  /** The adopted socket, with when it last said anything and how to give it up. */
  private held: { socket: WebSocket; lastInbound: Inbound; drop: () => void } | null = null;
  /** A probe of the held socket is under way: further nudges wait for its answer. */
  private probing = false;
  private probeTimer = 0;
  state: ConnectionState = "connecting";
  /**
   * Set by the chat while a reply of the open chat runs. A probe that goes unanswered then is asked
   * once more before the socket is dropped (`probeVerdict`).
   */
  working = false;
  /** True when the server speaks the session-authority dialect (the Hermes gateway). */
  sessionAuthority = false;
  /** From `client.capabilities`: the server wants window-owned requests declined explicitly. */
  private declinesNotShown = false;
  private closed = false;
  private onWake = () => this.wake();
  private onVisible = () => {
    if (document.visibilityState === "visible") this.wake();
  };

  constructor() {
    // Come back at once when the network or the tab returns instead of waiting out a delay, and
    // check that a socket still held is alive: after sleep, a network change or a page restored
    // from the back/forward cache it may be dead without having said so.
    window.addEventListener("online", this.onWake);
    window.addEventListener("focus", this.onWake);
    window.addEventListener("pageshow", this.onWake);
    document.addEventListener("visibilitychange", this.onVisible);
    document.addEventListener("resume", this.onWake);
  }

  /** Closes for good. Used for a short-lived second socket (a branch attaches its own socket). */
  close() {
    this.closed = true;
    this.wanted = false;
    window.removeEventListener("online", this.onWake);
    window.removeEventListener("focus", this.onWake);
    window.removeEventListener("pageshow", this.onWake);
    document.removeEventListener("visibilitychange", this.onVisible);
    document.removeEventListener("resume", this.onWake);
    window.clearTimeout(this.retryTimer);
    window.clearInterval(this.pingTimer);
    window.clearTimeout(this.probeTimer);
    this.probing = false;
    this.held = null;
    this.socket?.close();
    this.socket = null;
  }

  onEvent(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Requests the server wants a person to answer (isShownRequest). Answer each with `respond`. */
  onRequest(listener: RequestListener): () => void {
    this.requestListeners.add(listener);
    return () => this.requestListeners.delete(listener);
  }

  onState(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  /** Settles a server request with a response frame. False when there is no open socket to send it on. */
  respond(id: string, result: Record<string, unknown>): boolean {
    return this.sendFrame({ jsonrpc: "2.0", id, result });
  }

  /** Settles a server request with an error frame (a refused clarify, for one). False when it could not be sent. */
  respondError(id: string, code: number, message: string): boolean {
    return this.sendFrame({ jsonrpc: "2.0", id, error: { code, message } });
  }

  /** A closing socket takes a frame and drops it without a word, so only an open one counts as sent. */
  private sendFrame(frame: Record<string, unknown>): boolean {
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(frame));
    return true;
  }

  /** Opens the socket if needed and waits for `gateway.ready`. Keeps it open from then on. */
  connect(): Promise<void> {
    if (this.closed) return Promise.reject(new ConnectionLost("Closed"));
    this.wanted = true;
    if (this.socket?.readyState === WebSocket.OPEN) return Promise.resolve();
    if (this.opening) return this.opening;
    window.clearTimeout(this.retryTimer);
    this.opening = this.open().finally(() => {
      this.opening = null;
    });
    return this.opening;
  }

  private async open(): Promise<void> {
    try {
      // A ticket is single-use, so every connection asks for a fresh URL.
      const url = await sdk.buildWsUrl("/api/ws");
      // Closed for good while the address was on its way: open nothing.
      if (this.closed) throw new ConnectionLost("Closed");
      await this.openSocket(url);
    } catch (error) {
      // A failed URL fetch retries too, or a reconnect would stop here for good.
      this.scheduleReconnect();
      throw error;
    }
  }

  private openSocket(url: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(url);
      let ready = false;
      let gaveUp = false;
      // Given up on after a silence: whatever it still says or does is ignored.
      let dropped = false;
      let pingTimer = 0;
      const lastInbound: Inbound = { at: Date.now(), frames: 0 };
      // The browser can take a long time to report the close of a socket whose other end is gone,
      // so a silent socket is let go of here and now rather than in its onclose.
      const drop = () => {
        if (dropped) return;
        dropped = true;
        window.clearInterval(pingTimer);
        if (this.held?.socket === socket) this.held = null;
        this.failAll(socket, new ConnectionLost("Chat connection went silent"));
        if (this.socket === socket) {
          this.socket = null;
          this.scheduleReconnect();
        }
        socket.close();
      };
      const readyTimer = window.setTimeout(() => {
        gaveUp = true;
        reject(new Error("Chat connection never became ready"));
        socket.close();
      }, READY_DEADLINE_MS);
      socket.onmessage = (message) => {
        if (dropped) return;
        lastInbound.at = Date.now();
        lastInbound.frames++;
        const frame = safeParse(message.data);
        if (!frame) return;
        if (!ready && frame.method === "event" && frame.params?.type === "gateway.ready") {
          if (gaveUp) return;
          // Closed for good while this socket was opening: it is not adopted, and nothing pings it.
          if (this.closed) {
            gaveUp = true;
            window.clearTimeout(readyTimer);
            reject(new ConnectionLost("Closed"));
            socket.close();
            return;
          }
          ready = true;
          window.clearTimeout(readyTimer);
          window.clearTimeout(this.retryTimer);
          this.socket = socket;
          this.held = { socket, lastInbound, drop };
          this.sessionAuthority = frame.params?.payload?.session_authority === true;
          // Without this the server never sends approvals and blocks the command instead.
          // Its own call, so a refused client label cannot take server_requests with it.
          const capabilitiesId = this.nextId++;
          this.pending.set(capabilitiesId, {
            method: "client.capabilities",
            resolve: (reply) => (this.declinesNotShown = reply?.declines_not_shown === true),
            reject: () => {},
            timer: 0,
            socket,
          });
          socket.send(
            JSON.stringify({
              jsonrpc: "2.0",
              id: capabilitiesId,
              method: "client.capabilities",
              params: { server_requests: true },
            }),
          );
          const reconnected = this.everOpened;
          this.everOpened = true;
          this.retry = 0;
          pingTimer = this.pingTimer = this.startPing(socket, lastInbound, drop);
          this.setState("open", reconnected);
          resolve();
          return;
        }
        this.handle(socket, frame);
      };
      socket.onclose = (close) => {
        window.clearTimeout(readyTimer);
        window.clearInterval(pingTimer);
        if (this.held?.socket === socket) this.held = null;
        this.failAll(socket, new ConnectionLost("Chat connection closed"));
        // Never adopted: open() rejects and schedules the retry.
        if (!ready) {
          reject(new Error(`Chat connection refused (${close.code || "no code"})`));
          return;
        }
        // A late close from a socket a newer one already replaced must not tear that one down.
        if (this.socket !== socket) return;
        this.socket = null;
        this.scheduleReconnect();
      };
      socket.onerror = () => {
        // onclose follows with the code.
      };
    });
  }

  private scheduleReconnect() {
    if (!this.wanted) return;
    this.setState("reconnecting", false);
    window.clearTimeout(this.retryTimer);
    const delay = RETRY_DELAYS_MS[Math.min(this.retry, RETRY_DELAYS_MS.length - 1)];
    this.retry++;
    this.retryTimer = window.setTimeout(() => this.connect().catch(() => {}), delay);
  }

  /**
   * The tab, the window or the network came back. With no socket, connect now instead of waiting out
   * a back-off. A socket held but no longer open is let go of and replaced at once. An open one is
   * asked for a sign of life (`gateway.ping`, which Hermes answers from its socket reader even while
   * a handler is busy); anything it says counts, and silence drops it (`probeVerdict`).
   */
  wake() {
    if (this.closed || !this.wanted) return;
    const held = this.held;
    if (!held || this.socket !== held.socket) {
      if (this.socket || this.opening) return;
      this.retry = 0;
      this.connect().catch(() => {});
      return;
    }
    if (held.socket.readyState !== WebSocket.OPEN) {
      this.retry = 0;
      held.drop();
      this.connect().catch(() => {});
      return;
    }
    if (this.probing) return;
    this.probing = true;
    const heard = held.lastInbound.frames;
    let failures = 0;
    const ask = () => {
      if (held.socket.readyState === WebSocket.OPEN) {
        held.socket.send(JSON.stringify({ jsonrpc: "2.0", id: this.nextId++, method: "gateway.ping" }));
      }
      this.probeTimer = window.setTimeout(judge, PROBE_TIMEOUT_MS);
    };
    const judge = () => {
      this.probeTimer = 0;
      // Replaced, closed or dropped meanwhile: nothing left to judge.
      if (this.held !== held || this.closed) {
        this.probing = false;
        return;
      }
      if (held.lastInbound.frames > heard) {
        this.probing = false;
        return;
      }
      failures++;
      const busy = this.working || this.hasPending(held.socket);
      if (probeVerdict({ working: busy, failures }) === "reprobe") {
        this.probeTimer = window.setTimeout(ask, REPROBE_DELAY_MS);
        return;
      }
      this.probing = false;
      this.retry = 0;
      held.drop();
      this.connect().catch(() => {});
    };
    ask();
  }

  private hasPending(socket: WebSocket): boolean {
    for (const pending of this.pending.values()) if (pending.socket === socket && pending.timer !== 0) return true;
    return false;
  }

  /** A socket can die without a close event (sleep, NAT timeout): ping, and drop it on silence. */
  private startPing(socket: WebSocket, lastInbound: Inbound, drop: () => void) {
    lastInbound.at = Date.now();
    const watch: PingWatch = { lastTick: Date.now(), unanswered: null, graced: false };
    return window.setInterval(() => {
      if (pingTick(watch, Date.now(), lastInbound.at) === "drop") {
        drop();
        return;
      }
      socket.send(JSON.stringify({ jsonrpc: "2.0", id: this.nextId++, method: "gateway.ping" }));
    }, PING_EVERY_MS);
  }

  private setState(state: ConnectionState, reconnected: boolean) {
    this.state = state;
    this.stateListeners.forEach((listener) => listener(state, reconnected));
  }

  private handle(socket: WebSocket, frame: any) {
    if (frame.method === "event") {
      const event = frame.params as GatewayEvent;
      this.listeners.forEach((listener) => listener(event));
      return;
    }
    if (typeof frame.method === "string" && frame.id != null) {
      const request: ServerRequest = { id: String(frame.id), method: frame.method, params: frame.params ?? {} };
      if (isShownRequest(request.method) && this.requestListeners.size > 0) {
        this.requestListeners.forEach((listener) => listener(request));
        return;
      }
      // Window-owned requests are declined with 4404 so a Desktop window attached to the same
      // chat can still answer, and only when the server asked for declines; anything else this
      // client cannot show fails fast with -32601.
      if (WINDOW_OWNED.has(request.method) && !this.declinesNotShown) return;
      const code = WINDOW_OWNED.has(request.method) ? 4404 : -32601;
      socket.send(
        JSON.stringify({
          jsonrpc: "2.0",
          id: frame.id,
          error: { code, message: `no handler for server request: ${request.method}` },
        }),
      );
      return;
    }
    if (typeof frame.id === "number") {
      const pending = this.pending.get(frame.id);
      if (!pending) return;
      this.pending.delete(frame.id);
      window.clearTimeout(pending.timer);
      if (frame.error) {
        pending.reject(new RpcError(frame.error.code, frame.error.message, frame.error.data, pending.method));
      } else {
        pending.resolve(frame.result);
      }
    }
  }

  async call<T = any>(method: string, params: Record<string, unknown> = {}, timeoutMs = CALL_TIMEOUT_MS): Promise<T> {
    await this.connect();
    const socket = this.socket;
    if (!socket) throw new ConnectionLost("Chat connection is not open");
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(id);
        reject(new ConnectionLost(`${method} timed out`));
      }, timeoutMs);
      this.pending.set(id, { method, resolve, reject, timer, socket });
      socket.send(JSON.stringify({ jsonrpc: "2.0", id, method, params: dropUndefined(params) }));
    });
  }

  /** Fails the calls sent on `socket`; calls on a newer socket keep waiting for their answers. */
  private failAll(socket: WebSocket, error: Error) {
    this.pending.forEach((pending, id) => {
      if (pending.socket !== socket) return;
      this.pending.delete(id);
      window.clearTimeout(pending.timer);
      pending.reject(error);
    });
  }
}

function safeParse(data: unknown): any {
  if (typeof data !== "string") return null;
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

/** The server rejects unknown keys, so never send a key whose value is undefined. */
function dropUndefined(params: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined));
}

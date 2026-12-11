// A bot's screen: the headless desktop Hermes runs for a profile's browser and computer-use tools
// (Hermes calls it Bot Desktop). Hermes reports it with `display.status`, starts and stops it with
// `display.start` and `display.stop`, and lets a viewer watch it: `display.observe` gives a single-use
// ticket for `/api/display/ws`, which carries the screen's RFB stream as binary frames (rfb.ts).
// Watching is read-only; `display.lease.acquire` hands the keyboard and pointer to one person and
// `display.lease.release` hands them back to the bot. Hermes itself drops the input of a viewer that
// does not hold the lease. The ids a lease names are minted per connection, so each viewer opens a
// gateway socket of its own for its whole life, as the Android app does.
import { Gateway, RpcError, type GatewayEvent } from "./gateway";
import { RfbClient, textKeysyms } from "./rfb";
import { sdk } from "./sdk";
import { sha256Hex } from "./sha256";
import { t } from "./strings";
import { errorText } from "./util";

export const DISPLAY_PATH = "/api/display/ws";

export interface ScreenLease {
  holder?: string;
  /** The holder's viewer id, hashed: a viewer knows it holds by matching its own. */
  viewer_hash?: string | null;
  epoch?: number;
  reason?: string;
  since?: number;
}

/** `display.status` (and the `display.status` event): the fields Talaria reads. */
export interface ScreenStatus {
  profile?: string;
  profile_key?: string;
  supported?: boolean;
  installed?: boolean;
  missing?: string[];
  running?: boolean;
  geometry?: string;
  install_command?: string | null;
  blocker?: string | null;
  placement?: string;
  lease?: ScreenLease;
}

export type ScreenKind = "unsupported" | "missing" | "blocked" | "stopped" | "running";

/** What a status says the screen can do now, in the order a person meets it. */
export function screenKind(status: ScreenStatus): ScreenKind {
  if (status.running) return "running";
  if (status.supported === false) return "unsupported";
  if (status.installed === false) return "missing";
  if (status.blocker) return "blocked";
  return "stopped";
}

/** One line on the screen's state; the raw `geometry` and `blocker` from Hermes are kept as they are. */
export function screenSummary(status: ScreenStatus): string {
  switch (screenKind(status)) {
    case "running":
      return status.geometry ? t.screenRunningSize.replace("{size}", status.geometry) : t.screenRunning;
    case "unsupported":
      return t.screenUnsupported;
    case "missing":
      return t.screenMissing;
    case "blocked":
      return status.blocker ?? t.screenStopped;
    default:
      return t.screenStopped;
  }
}

export type Holder = "agent" | "you" | "other";

/** Who drives the screen by a lease, `mine` being this viewer's hash once it took control. */
export function leaseHolder(lease: ScreenLease | null | undefined, mine: string | null): Holder {
  if (lease?.holder !== "human") return "agent";
  return mine !== null && lease.viewer_hash === mine ? "you" : "other";
}

export function holderText(holder: Holder): string {
  return holder === "you" ? t.screenHolderYou : holder === "other" ? t.screenHolderOther : t.screenHolderAgent;
}

/**
 * The lease as this viewer last saw it. Answers and events can arrive out of order, so a lease
 * older (by epoch) than the one already seen is ignored.
 */
export class LeaseWatch {
  lease: ScreenLease | null = null;
  /** This viewer's `viewer_hash` (`viewerHash` of its viewer id). */
  mine: string | null = null;
  private epoch = -1;

  /** True when what is shown changes. */
  update(lease: ScreenLease | null | undefined): boolean {
    if (!lease || typeof lease !== "object") return false;
    const epoch = typeof lease.epoch === "number" ? lease.epoch : this.epoch;
    if (epoch < this.epoch) return false;
    const before = this.holder;
    this.epoch = epoch;
    this.lease = lease;
    return before !== this.holder;
  }

  get holder(): Holder {
    return leaseHolder(this.lease, this.mine);
  }
}

/** What the screen socket's close code means (hermes_cli/web_routers/display.py). */
export type Closing = "taken" | "stopped" | "ticket" | "refused" | "closed";

export function closingOf(code: number): Closing {
  if (code === 4000) return "taken";
  if (code === 4001) return "stopped";
  if (code === 4401) return "ticket";
  if (code === 4403 || code === 1003) return "refused";
  return "closed";
}

export function closingText(closing: Closing): string {
  if (closing === "stopped") return t.screenStoppedNow;
  if (closing === "ticket") return t.screenTicket;
  if (closing === "refused") return t.screenRefused;
  return t.screenClosed;
}

/** What Hermes's refusal to stop the screen means: a person holds it. */
export function humanHolds(e: unknown): boolean {
  return e instanceof RpcError && (e.data as { code?: unknown } | undefined)?.code === "viewer_mismatch";
}

/** The DOM's `buttons` (left 1, right 2, middle 4) as RFB's mask (left 1, middle 2, right 4). */
export function buttonMask(buttons: number): number {
  return (buttons & 1) | ((buttons & 4) >> 1) | ((buttons & 2) << 1);
}

/** Wheel movement added up until it makes a step, as Hermes's own viewer (noVNC) does. */
export interface WheelSum {
  x: number;
  y: number;
}

const WHEEL_STEP = 50;
/** A line or a page of wheel movement, in pixels. */
const WHEEL_LINE = 19;

/**
 * The wheel buttons a wheel event presses, after adding it to `sum`: at most one step an axis, for
 * every 50 pixels of movement, so a trackpad's many small events scroll as far as a wheel's few
 * large ones. Up 8, down 16, left 32, right 64.
 */
export function wheelSteps(sum: WheelSum, deltaX: number, deltaY: number, deltaMode: number): number[] {
  const scale = deltaMode === 0 ? 1 : WHEEL_LINE;
  sum.x += deltaX * scale;
  sum.y += deltaY * scale;
  const steps: number[] = [];
  if (Math.abs(sum.y) >= WHEEL_STEP) {
    steps.push(sum.y < 0 ? 8 : 16);
    sum.y = 0;
  }
  if (Math.abs(sum.x) >= WHEEL_STEP) {
    steps.push(sum.x < 0 ? 32 : 64);
    sum.x = 0;
  }
  return steps;
}

const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "AltGraph", "Meta", "OS"]);

/**
 * Whether a key pressed now is pressed and let go at once. On a Mac the browser sends no key-up
 * for a key pressed while Command is held, so the screen would think it held (and repeat it).
 */
export function pressAtOnce(key: string, metaKey: boolean, mac: boolean): boolean {
  return mac && metaKey && !MODIFIER_KEYS.has(key);
}

/** Shift+Escape moves the keyboard off the screen; every other key, Tab and Escape too, goes to it. */
export const leavesScreen = (key: string, shiftKey: boolean) => key === "Escape" && shiftKey;

// ---- One viewer -----------------------------------------------------------------------------------

export interface ScreenView {
  phase: "connecting" | "live" | "ended";
  holder: Holder;
  /** This viewer's `viewer_hash`, once Hermes gave it a viewer id: how a lease names it. */
  mine: string | null;
  /** A takeover or hand-back is on its way. */
  switching: boolean;
  /** Why the view ended, or why the last action failed. */
  error: string | null;
  /** Someone else took control from this viewer: start a new view, which watches. */
  taken: boolean;
  /** The view ended so that a new one can start at once (its gateway socket was replaced). */
  renew: boolean;
  /**
   * The screen's link dropped and could not be made again. The view keeps its viewer id and any
   * control it held, as Hermes does for a dropped link; `resume` tries again, `stop` hands back.
   */
  resumable: boolean;
  width: number;
  height: number;
}

export const startView: ScreenView = {
  phase: "connecting",
  holder: "agent",
  mine: null,
  switching: false,
  error: null,
  taken: false,
  renew: false,
  resumable: false,
  width: 0,
  height: 0,
};

/** Hermes names a lease's holder by the first 12 hex digits of the SHA-256 of its viewer id. */
export const viewerHash = (viewerId: string) => sha256Hex(viewerId).slice(0, 12);

interface GatewayLike {
  call<T = any>(method: string, params?: Record<string, unknown>, timeoutMs?: number): Promise<T>;
  onEvent(listener: (event: GatewayEvent) => void): () => void;
  onState(listener: (state: string) => void): () => void;
  close(): void;
}

interface SocketLike {
  binaryType: string;
  readyState: number;
  onmessage: ((message: { data: unknown }) => void) | null;
  onclose: ((close: { code: number }) => void) | null;
  onerror: (() => void) | null;
  send(data: Uint8Array): void;
  close(code?: number): void;
}

export interface ScreenDeps {
  gateway: () => GatewayLike;
  socket: (url: string) => SocketLike;
  url: (path: string, params: Record<string, string>) => string;
}

const browserDeps: ScreenDeps = {
  gateway: () => new Gateway(),
  socket: (url) => new WebSocket(url) as unknown as SocketLike,
  url: (path, params) => sdk.socketUrl(path, params),
};

export interface ScreenCanvas {
  /** A new size; `pixels` is the RGBA buffer the updates are drawn into from now on. */
  resize(width: number, height: number, pixels: Uint8ClampedArray): void;
  update(x: number, y: number, width: number, height: number): void;
}

const OPEN = 1;
const RELEASE_TIMEOUT_MS = 3_000;
/** Waits before each new try at a screen link that dropped. */
export const RELINK_DELAYS_MS = [1_000, 2_000, 4_000];

/**
 * One look at a bot's screen, from `display.observe` to its end. `stop` ends it: the screen socket
 * closes as a window does (1000), which makes Hermes hand back control this viewer held, and the
 * hand-back is also asked for over the gateway, after a takeover still on its way has its answer.
 * A screen link that drops is made again with the same viewer id, so control held stays held, as
 * Hermes keeps it for a dropped link. A view that ended for good is not started again.
 */
export class ScreenSession {
  view: ScreenView = startView;
  private gateway: GatewayLike | null = null;
  private socket: SocketLike | null = null;
  private rfb: RfbClient | null = null;
  private viewerId: string | null = null;
  private profileKey: string | null = null;
  private watch = new LeaseWatch();
  /** This viewer asked for control (perhaps without an answer yet) and has not handed it back. */
  private asked = false;
  /** A takeover or hand-back on its way: the end waits for it before handing back. */
  private switching: Promise<unknown> = Promise.resolve();
  /** The gateway socket that minted the viewer id is still the one open; a new one cannot use it. */
  private sameSocket = true;
  private relinks = 0;
  private relinkTimer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;
  private listeners = new Set<(view: ScreenView) => void>();
  private off: (() => void)[] = [];

  constructor(
    private profile: string | undefined,
    private canvas: ScreenCanvas,
    private deps: ScreenDeps = browserDeps,
  ) {}

  onChange(listener: (view: ScreenView) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private set(change: Partial<ScreenView>) {
    this.view = { ...this.view, ...change };
    this.listeners.forEach((listener) => listener(this.view));
  }

  private get scope(): Record<string, unknown> {
    return this.profile ? { profile: this.profile } : {};
  }

  async start(): Promise<void> {
    const gateway = (this.gateway = this.deps.gateway());
    this.off.push(
      gateway.onEvent((event) => {
        const payload = event.payload as { profile_key?: unknown; lease?: ScreenLease } | undefined;
        if (event.type !== "display.lease" || !this.profileKey || payload?.profile_key !== this.profileKey) return;
        if (this.watch.update(payload.lease)) this.set({ holder: this.watch.holder });
      }),
      // The screen link does not need the gateway, so watching (and control held) goes on; but the
      // viewer id belongs to the socket that asked for it, and a new socket cannot use it.
      gateway.onState((state) => {
        if (state !== "open" && this.viewerId) this.sameSocket = false;
      }),
    );
    await this.attach();
  }

  /** Asks for a ticket (keeping this viewer's id after the first) and opens the screen with it. */
  private async attach(): Promise<void> {
    const gateway = this.gateway;
    if (!gateway || this.stopped) return;
    const again = this.viewerId !== null;
    try {
      const grant = await gateway.call<{ ticket?: unknown; viewer_id?: unknown; profile_key?: unknown; lease?: ScreenLease }>(
        "display.observe",
        again ? { ...this.scope, viewer_id: this.viewerId } : this.scope,
        30_000,
      );
      if (this.stopped) return;
      if (typeof grant?.ticket !== "string" || typeof grant.viewer_id !== "string") throw new Error(t.screenRefused);
      // Hermes keeps an id only for the socket that minted it; a new one holds nothing yet.
      if (grant.viewer_id !== this.viewerId) this.asked = false;
      this.viewerId = grant.viewer_id;
      this.profileKey = typeof grant.profile_key === "string" ? grant.profile_key : null;
      this.watch.mine = viewerHash(grant.viewer_id);
      this.watch.update(grant.lease);
      this.set({ holder: this.watch.holder, mine: this.watch.mine });
      this.open(this.deps.url(DISPLAY_PATH, { display_ticket: grant.ticket }));
    } catch (e) {
      if (again) this.dropped(errorText(e));
      else this.end(errorText(e));
    }
  }

  private open(url: string) {
    const socket = (this.socket = this.deps.socket(url));
    socket.binaryType = "arraybuffer";
    const rfb = (this.rfb = new RfbClient({
      send: (bytes) => {
        if (socket.readyState === OPEN) socket.send(bytes);
      },
      resize: (width, height) => {
        this.canvas.resize(width, height, rfb.pixels);
        this.relinks = 0;
        this.set({ phase: "live", width, height, error: null });
      },
      update: (x, y, width, height) => this.canvas.update(x, y, width, height),
    }));
    socket.onmessage = (message) => {
      if (this.socket !== socket || !(message.data instanceof ArrayBuffer)) return;
      try {
        rfb.feed(new Uint8Array(message.data));
      } catch {
        // What it says is about the protocol; the reader gets a sentence in their language.
        this.end(t.screenUnreadable);
      }
    };
    socket.onclose = (close) => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.rfb = null;
      const closing = closingOf(close.code);
      if (closing === "taken") this.end(null, { taken: true });
      // Anything but a deliberate close (Hermes's own codes, or a clean one) is a dropped link.
      else if (closing === "closed" && close.code !== 1000 && close.code !== 1001) this.dropped(t.screenClosed);
      else this.end(closingText(closing));
    };
    socket.onerror = () => {
      // onclose follows with the code.
    };
  }

  /** The screen link dropped: make it again a few times, then wait for `resume` or `stop`. */
  private dropped(error: string) {
    if (this.stopped) return;
    // Without the socket that minted the viewer id there is nothing to link again with.
    if (!this.sameSocket) {
      this.end(error);
      return;
    }
    if (this.relinks < RELINK_DELAYS_MS.length) {
      const delay = RELINK_DELAYS_MS[this.relinks++];
      this.set({ phase: "connecting", switching: false });
      this.relinkTimer = setTimeout(() => void this.attach(), delay);
      return;
    }
    this.set({ phase: "ended", switching: false, error, resumable: true });
  }

  /** Tries a dropped screen link again, as the same viewer. */
  resume() {
    if (this.stopped || !this.view.resumable) return;
    this.relinks = 0;
    this.set({ phase: "connecting", error: null, resumable: false });
    void this.attach();
  }

  /** Asks for the keyboard and pointer. */
  async take(): Promise<void> {
    await this.switchLease(true);
  }

  /** Hands the keyboard and pointer back to the bot. */
  async giveBack(): Promise<void> {
    await this.switchLease(false);
  }

  private async switchLease(acquire: boolean) {
    const gateway = this.gateway;
    if (!gateway || !this.viewerId || this.view.phase !== "live" || this.view.switching) return;
    if (!this.sameSocket) {
      // The calls would be refused. A clean close hands back control this viewer held, and the
      // next view asks on the new socket.
      this.end(null, { renew: true });
      return;
    }
    this.set({ switching: true, error: null, taken: false });
    const params = { ...this.scope, viewer_id: this.viewerId };
    // Counted before it is sent: Hermes applies a takeover it has read even if this view ends first.
    if (acquire) this.asked = true;
    const call = gateway.call<{ lease?: ScreenLease }>(
      acquire ? "display.lease.acquire" : "display.lease.release",
      acquire ? { ...params, reason: "Talaria" } : params,
      30_000,
    );
    this.switching = call.catch(() => {});
    try {
      const answer = await call;
      this.watch.update(answer?.lease);
      if (!acquire) this.asked = this.watch.holder === "you";
      if (!this.stopped) this.set({ switching: false, holder: this.watch.holder });
    } catch (e) {
      if (!this.stopped) this.set({ switching: false, error: errorText(e) });
    }
  }

  /** Input goes to the screen only while this viewer holds control; Hermes drops it otherwise too. */
  get controls(): boolean {
    return this.view.phase === "live" && this.view.holder === "you";
  }

  pointer(x: number, y: number, mask: number) {
    if (this.controls) this.rfb?.pointer(x, y, mask);
  }

  key(keysym: number, down: boolean) {
    if (this.controls) this.rfb?.key(keysym, down);
  }

  /** Presses and releases one key. */
  press(keysym: number) {
    this.key(keysym, true);
    this.key(keysym, false);
  }

  type(text: string) {
    for (const keysym of textKeysyms(text)) this.press(keysym);
  }

  /** Ends the view: the socket closes as a window does, and control goes back to the bot. */
  stop() {
    this.end(null);
  }

  private end(error: string | null, how: { taken?: boolean; renew?: boolean } = {}) {
    if (this.stopped) return;
    this.stopped = true;
    clearTimeout(this.relinkTimer);
    this.off.forEach((off) => off());
    this.off = [];
    const socket = this.socket;
    this.socket = null;
    this.rfb = null;
    // A clean close (1000) is what makes Hermes hand back control this viewer held.
    if (socket && socket.readyState <= OPEN) socket.close(1000);
    const gateway = this.gateway;
    this.gateway = null;
    if (gateway) {
      const viewer = this.viewerId;
      const scope = this.scope;
      const sameSocket = this.sameSocket;
      // After a takeover on its way has its answer, so the hand-back is not overtaken by it.
      this.switching
        .then(() =>
          this.asked && viewer && sameSocket
            ? gateway.call("display.lease.release", { ...scope, viewer_id: viewer }, RELEASE_TIMEOUT_MS)
            : undefined,
        )
        .catch(() => {})
        .finally(() => gateway.close());
    }
    this.set({
      phase: "ended",
      holder: "agent",
      switching: false,
      error,
      taken: how.taken ?? false,
      renew: how.renew ?? false,
      resumable: false,
    });
  }
}

/** Starts a view of `profile`'s screen. */
export function watchScreen(profile: string | undefined, canvas: ScreenCanvas, deps?: ScreenDeps): ScreenSession {
  const session = new ScreenSession(profile, canvas, deps);
  void session.start();
  return session;
}

import { afterEach, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { ConnectionLost, Gateway, pingTick, probeVerdict, type ConnectionState, type PingWatch } from "../src/gateway";

// A socket that does what the test tells it: nothing arrives, opens or closes by itself.
class FakeSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static all: FakeSocket[] = [];
  readyState = FakeSocket.CONNECTING;
  sent: any[] = [];
  onmessage: ((message: { data: string }) => void) | null = null;
  onclose: ((close: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  send(data: string) {
    // As a browser does: a frame for a socket that is closing is dropped without an error.
    if (this.readyState === FakeSocket.OPEN) this.sent.push(JSON.parse(data));
  }
  /** Asks to close. The close itself is reported only when the test says so (`closed`). */
  close() {
    if (this.readyState < FakeSocket.CLOSING) this.readyState = FakeSocket.CLOSING;
  }
  receive(frame: unknown) {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
  ready() {
    this.readyState = FakeSocket.OPEN;
    this.receive({ jsonrpc: "2.0", method: "event", params: { type: "gateway.ready", payload: { session_authority: true } } });
  }
  closed(code = 1006) {
    this.readyState = FakeSocket.CLOSED;
    this.onclose?.({ code });
  }
  calls(method: string) {
    return this.sent.filter((frame) => frame.method === method);
  }
}

/** The window's and the document's listeners, so a test can say the tab came back. */
function listenerTable() {
  const table = new Map<string, Set<() => void>>();
  return {
    table,
    addEventListener: (type: string, listener: () => void) => {
      if (!table.has(type)) table.set(type, new Set());
      table.get(type)!.add(listener);
    },
    removeEventListener: (type: string, listener: () => void) => void table.get(type)?.delete(listener),
  };
}
const windowListeners = listenerTable();
const documentListeners = listenerTable();
Object.assign(globalThis, { WebSocket: FakeSocket, addEventListener: windowListeners.addEventListener, removeEventListener: windowListeners.removeEventListener });
Object.assign(document, { addEventListener: documentListeners.addEventListener, removeEventListener: documentListeners.removeEventListener, visibilityState: "visible" });
const fire = (target: "window" | "document", type: string) =>
  [...((target === "window" ? windowListeners : documentListeners).table.get(type) ?? [])].forEach((listener) => listener());
const listening = () =>
  [...windowListeners.table.values(), ...documentListeners.table.values()].reduce((sum, set) => sum + set.size, 0);
// Signs the socket in without a request for a ticket.
(window as any).__HERMES_SESSION_TOKEN__ = "test-token";

/** Lets promise chains run; timers move only when the test moves them. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
const last = () => FakeSocket.all[FakeSocket.all.length - 1];
/**
 * Lets `ms` go by a ping interval at a time. Inside one `tick` the mocked clock already reads the
 * end of it for every timer that fires, which no real timer sees.
 */
const pass = (ms: number) => {
  for (let left = ms; left > 0; left -= 15_000) mock.timers.tick(Math.min(left, 15_000));
};

let gateway: Gateway;
let states: [ConnectionState, boolean][];

/** A gateway whose first socket is open and ready. */
async function connected() {
  const opening = gateway.connect();
  await settle();
  const socket = last();
  socket.ready();
  await opening;
  return socket;
}

/** A call, with its request frame once it is on the wire. */
async function calling(socket: FakeSocket, method: string) {
  const outcome = gateway.call(method, {}).then(
    (value) => ({ value }),
    (error: Error) => ({ error }),
  );
  await settle();
  return { outcome, frame: socket.calls(method).at(-1) };
}

beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  FakeSocket.all = [];
  gateway = new Gateway();
  states = [];
  gateway.onState((state, reconnected) => states.push([state, reconnected]));
});

afterEach(() => {
  gateway.close();
  mock.timers.reset();
});

test("a socket that is ready announces what the client answers, and calls get their replies", async () => {
  const socket = await connected();
  assert.deepEqual(states, [["open", false]]);
  assert.equal(gateway.sessionAuthority, true);
  assert.deepEqual(socket.calls("client.capabilities")[0].params, { server_requests: true });

  const { outcome, frame } = await calling(socket, "session.resume");
  socket.receive({ jsonrpc: "2.0", id: frame.id, result: { session_id: "abc" } });
  assert.deepEqual(await outcome, { value: { session_id: "abc" } });
});

test("a gateway closed while its socket opens adopts nothing and pings nothing", async () => {
  const opening = gateway.call("display.observe", {}).then(
    () => "answered",
    (error: Error) => error,
  );
  await settle();
  const socket = last();
  gateway.close();
  socket.ready();
  assert.ok((await opening) instanceof ConnectionLost);
  assert.equal(socket.readyState, FakeSocket.CLOSING, "the late socket is closed");
  assert.equal(socket.calls("display.observe").length, 0);
  assert.equal(socket.calls("client.capabilities").length, 0);
  mock.timers.tick(60_000);
  await settle();
  assert.equal(socket.calls("gateway.ping").length, 0);
  assert.equal(FakeSocket.all.length, 1, "and opens no other");
});

test("a closed socket fails the calls sent on it and a new one is opened", async () => {
  const socket = await connected();
  const { outcome } = await calling(socket, "prompt.submit");
  socket.closed();
  const result = await outcome;
  assert.ok("error" in result && result.error instanceof ConnectionLost);
  assert.deepEqual(states.at(-1), ["reconnecting", false]);

  assert.equal(FakeSocket.all.length, 1);
  mock.timers.tick(500);
  await settle();
  assert.equal(FakeSocket.all.length, 2);
  last().ready();
  await settle();
  // `true`: the chat reads its history again after this one.
  assert.deepEqual(states.at(-1), ["open", true]);
});

test("each failed try waits longer, and a connection that opens starts the waits over", async () => {
  const socket = await connected();
  socket.closed();
  for (const wait of [500, 1000, 2000]) {
    const before = FakeSocket.all.length;
    mock.timers.tick(wait - 1);
    await settle();
    assert.equal(FakeSocket.all.length, before, `no try before ${wait} ms`);
    mock.timers.tick(1);
    await settle();
    assert.equal(FakeSocket.all.length, before + 1, `a try after ${wait} ms`);
    last().closed();
    await settle();
  }
  mock.timers.tick(4000);
  await settle();
  last().ready();
  await settle();
  last().closed();
  const before = FakeSocket.all.length;
  mock.timers.tick(500);
  await settle();
  assert.equal(FakeSocket.all.length, before + 1);
});

test("a socket's late close fails only its own calls, not those on the socket that replaced it", async () => {
  const old = await connected();
  const onOld = await calling(old, "session.resume");
  // Nothing arrives for a minute: the socket is given up on (see the ping test).
  pass(60_000);
  const failed = await onOld.outcome;
  assert.ok("error" in failed && failed.error instanceof ConnectionLost);

  mock.timers.tick(500);
  await settle();
  const fresh = last();
  assert.notEqual(fresh, old);
  fresh.ready();
  await settle();
  const onFresh = await calling(fresh, "session.resume");

  // The browser reports the old socket's close only now.
  old.closed();
  await settle();
  assert.deepEqual(states.at(-1), ["open", true]);
  assert.equal(FakeSocket.all.length, 2, "no reconnect for a socket already replaced");
  fresh.receive({ jsonrpc: "2.0", id: onFresh.frame.id, result: { ok: true } });
  assert.deepEqual(await onFresh.outcome, { value: { ok: true } });
});

test("a socket is pinged, and one that stays silent is dropped without waiting for its close", async () => {
  const socket = await connected();
  const events: string[] = [];
  gateway.onEvent((event) => events.push(event.type));
  const { outcome } = await calling(socket, "prompt.submit");

  mock.timers.tick(15_000);
  assert.equal(socket.calls("gateway.ping").length, 1);
  // Anything that arrives counts as a sign of life.
  socket.receive({ jsonrpc: "2.0", method: "event", params: { type: "message.delta", session_id: "s" } });
  pass(45_000);
  assert.deepEqual(states.at(-1), ["open", false]);
  assert.equal(socket.readyState, FakeSocket.OPEN);

  // 45 s and more with nothing inbound.
  mock.timers.tick(15_000);
  assert.deepEqual(states.at(-1), ["reconnecting", false]);
  assert.equal(socket.readyState, FakeSocket.CLOSING);
  const result = await outcome;
  assert.ok("error" in result && result.error instanceof ConnectionLost);
  assert.equal(gateway.respond("srq-1", {}), false);

  // What the dropped socket still says is not passed on, and it is no longer pinged.
  const pings = socket.calls("gateway.ping").length;
  socket.readyState = FakeSocket.OPEN;
  socket.receive({ jsonrpc: "2.0", method: "event", params: { type: "message.delta", session_id: "s" } });
  assert.deepEqual(events, ["message.delta"]);

  // The new connection does not wait for the old socket's close event.
  mock.timers.tick(500);
  await settle();
  assert.equal(FakeSocket.all.length, 2);
  assert.equal(socket.calls("gateway.ping").length, pings);
  last().ready();
  await settle();
  assert.deepEqual(states.at(-1), ["open", true]);
});

test("an answer to a server request is sent only on an open socket, and says whether it went", async () => {
  assert.equal(gateway.respond("srq-0", { choice: "once" }), false);
  const socket = await connected();
  const asked: string[] = [];
  gateway.onRequest((request) => asked.push(`${request.method}:${request.id}`));
  socket.receive({ jsonrpc: "2.0", id: "srq-1", method: "approval", params: { session_id: "s" } });
  assert.deepEqual(asked, ["approval:srq-1"]);

  assert.equal(gateway.respond("srq-1", { choice: "once" }), true);
  assert.deepEqual(socket.sent.at(-1), { jsonrpc: "2.0", id: "srq-1", result: { choice: "once" } });
  assert.equal(gateway.respondError("srq-2", -32000, "skipped"), true);
  assert.deepEqual(socket.sent.at(-1), { jsonrpc: "2.0", id: "srq-2", error: { code: -32000, message: "skipped" } });

  // Down, and not yet back: nothing to send it on.
  socket.closed();
  assert.equal(gateway.respond("srq-3", { choice: "once" }), false);
  assert.equal(gateway.respondError("srq-3", -32000, "skipped"), false);
});

/** Runs the ping's ticks at the given times (ms); `inbound(at)` says when the socket last spoke. */
function ticks(times: number[], inbound: (at: number) => number) {
  const watch: PingWatch = { lastTick: 0, unanswered: null, graced: false };
  return times.map((at) => pingTick(watch, at, inbound(at)));
}

test("a healthy socket is kept when a hidden tab's timers fire a minute apart", () => {
  // Every ping is answered 50 ms later; nothing else arrives in between.
  const times = [15_000, 75_000, 135_000, 195_000, 255_000];
  const lastAnswer = (at: number) => Math.max(0, ...times.filter((t) => t < at).map((t) => t + 50));
  assert.deepEqual(ticks(times, lastAnswer), ["ping", "ping", "ping", "ping", "ping"]);
});

test("a dead socket is dropped a deadline after the ping it left unanswered", () => {
  const silent = () => 0;
  assert.deepEqual(ticks([15_000, 30_000, 45_000, 60_000], silent), ["ping", "ping", "ping", "drop"]);
});

test("a tick that comes late only pings, and the next one judges", () => {
  // The machine slept right after a ping: on waking, the answer may still be waiting to be read.
  const answeredOnWaking = (at: number) => (at > 600_000 ? 600_010 : 0);
  assert.deepEqual(ticks([15_000, 600_000, 615_000, 630_000], answeredOnWaking), ["ping", "ping", "ping", "ping"]);
  // Nothing came after the grace round either, in a tab whose timers stay throttled: gone.
  assert.deepEqual(ticks([15_000, 75_000, 135_000], () => 0), ["ping", "ping", "drop"]);
  assert.deepEqual(ticks([15_000, 600_000, 615_000], () => 0), ["ping", "ping", "drop"]);
});

test("a socket that goes quiet in a throttled tab is still dropped", async () => {
  const socket = await connected();
  // One on-time tick, answered; then the timer fires only once a minute and nothing more arrives.
  mock.timers.tick(15_000);
  socket.receive({ jsonrpc: "2.0", id: socket.calls("gateway.ping")[0].id, result: {} });
  // The clock runs 45 s ahead of the timer at each tick from here on: every tick is a minute after the last.
  const clock = Date;
  const now = clock.now.bind(clock);
  let ahead = 0;
  clock.now = () => now() + ahead;
  const lateTick = () => {
    ahead += 45_000;
    mock.timers.tick(15_000);
  };
  try {
    lateTick();
    assert.equal(socket.readyState, FakeSocket.OPEN);
    lateTick();
    // A minute of silence after a ping, but the tick was late: one more ping, no drop yet.
    assert.equal(socket.readyState, FakeSocket.OPEN);
    assert.equal(socket.calls("gateway.ping").length, 3);
    lateTick();
    assert.equal(socket.readyState, FakeSocket.CLOSING);
    assert.deepEqual(states.at(-1), ["reconnecting", false]);
  } finally {
    clock.now = now;
  }
});

test("a ping judged a moment short of the deadline still drops the socket", () => {
  const silent = () => 0;
  // Ticks are never exactly 15 s apart: 44.999 s after the ping is the deadline, not one tick before it.
  assert.deepEqual(ticks([15_000, 30_000, 45_000, 59_999], silent), ["ping", "ping", "ping", "drop"]);
  assert.deepEqual(ticks([15_000, 30_000, 45_000, 58_000], silent), ["ping", "ping", "ping", "ping"]);
});

test("an unanswered probe drops at once when nothing runs, and is asked once more while a reply runs", () => {
  assert.equal(probeVerdict({ working: false, failures: 1 }), "drop");
  assert.equal(probeVerdict({ working: true, failures: 1 }), "reprobe");
  assert.equal(probeVerdict({ working: true, failures: 2 }), "drop");
});

test("coming back with a socket that closed without a word replaces it at once", async () => {
  const socket = await connected();
  const { outcome } = await calling(socket, "session.resume");
  // A page restored from the back/forward cache: the socket is closed, its close event not yet run.
  socket.readyState = FakeSocket.CLOSED;
  fire("window", "pageshow");
  const result = await outcome;
  assert.ok("error" in result && result.error instanceof ConnectionLost);
  await settle();
  assert.equal(FakeSocket.all.length, 2, "no waiting out a back-off");
  last().ready();
  await settle();
  assert.deepEqual(states.at(-1), ["open", true]);
  // The late close of the old one changes nothing.
  socket.closed();
  await settle();
  assert.equal(FakeSocket.all.length, 2);
});

test("coming back with no socket connects now", async () => {
  const socket = await connected();
  socket.closed();
  // Waiting 500 ms before the next try; the network is back.
  fire("window", "online");
  await settle();
  assert.equal(FakeSocket.all.length, 2);
});

test("coming back with an open socket asks it for a sign of life, and keeps it when it answers", async () => {
  const socket = await connected();
  fire("document", "visibilitychange");
  fire("window", "focus");
  fire("document", "resume");
  // Several signals at once: one probe.
  assert.equal(socket.calls("gateway.ping").length, 1);
  // Any frame counts, not only the pong.
  mock.timers.tick(1_000);
  socket.receive({ jsonrpc: "2.0", method: "event", params: { type: "message.delta", session_id: "s" } });
  mock.timers.tick(4_000);
  await settle();
  assert.equal(socket.readyState, FakeSocket.OPEN);
  assert.deepEqual(states.at(-1), ["open", false]);
  // A later return probes again.
  fire("window", "focus");
  assert.equal(socket.calls("gateway.ping").length, 2);
});

test("a silent socket is dropped 5 s after the probe when nothing runs", async () => {
  const socket = await connected();
  fire("window", "focus");
  mock.timers.tick(4_999);
  assert.equal(socket.readyState, FakeSocket.OPEN);
  mock.timers.tick(1);
  await settle();
  assert.equal(socket.readyState, FakeSocket.CLOSING);
  // Replaced at once.
  assert.equal(FakeSocket.all.length, 2);
  last().ready();
  await settle();
  assert.deepEqual(states.at(-1), ["open", true]);
});

test("while a reply runs, a silent socket is asked once more 3 s later before it is dropped", async () => {
  const socket = await connected();
  gateway.working = true;
  fire("window", "focus");
  mock.timers.tick(5_000);
  assert.equal(socket.readyState, FakeSocket.OPEN);
  mock.timers.tick(3_000);
  assert.equal(socket.calls("gateway.ping").length, 2);
  mock.timers.tick(5_000);
  await settle();
  assert.equal(socket.readyState, FakeSocket.CLOSING);
  assert.equal(FakeSocket.all.length, 2);
});

test("a call still waiting also earns the second probe, and an answer to it keeps the socket", async () => {
  const socket = await connected();
  await calling(socket, "session.resume");
  fire("window", "focus");
  mock.timers.tick(5_000);
  mock.timers.tick(3_000);
  assert.equal(socket.calls("gateway.ping").length, 2);
  socket.receive({ jsonrpc: "2.0", id: socket.calls("gateway.ping")[1].id, result: {} });
  mock.timers.tick(5_000);
  await settle();
  assert.equal(socket.readyState, FakeSocket.OPEN);
  assert.equal(FakeSocket.all.length, 1);
});

test("a gateway that was never asked to connect, or was closed, ignores the signals and drops its listeners", async () => {
  fire("window", "focus");
  fire("window", "pageshow");
  await settle();
  assert.equal(FakeSocket.all.length, 0);
  const before = listening();
  const other = new Gateway();
  assert.equal(listening(), before + 5);
  other.close();
  assert.equal(listening(), before);
});

test("the first failed connection is visible and Retry skips the back-off", async () => {
  const opening = gateway.connect();
  await settle();
  last().closed();
  await assert.rejects(opening);
  assert.deepEqual(states.at(-1), ["reconnecting", false]);
  gateway.wake();
  await settle();
  assert.equal(FakeSocket.all.length, 2);
  last().ready();
  await settle();
  assert.deepEqual(states.at(-1), ["open", false]);
});

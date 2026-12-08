import { afterEach, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { ConnectionLost, Gateway, type ConnectionState } from "../src/gateway";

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

const noop = () => {};
Object.assign(globalThis, { WebSocket: FakeSocket, addEventListener: noop, removeEventListener: noop });
Object.assign(document, { addEventListener: noop, removeEventListener: noop, visibilityState: "visible" });
// Signs the socket in without a request for a ticket.
(window as any).__HERMES_SESSION_TOKEN__ = "test-token";

/** Lets promise chains run; timers move only when the test moves them. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
const last = () => FakeSocket.all[FakeSocket.all.length - 1];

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
  mock.timers.tick(60_000);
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
  mock.timers.tick(45_000);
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

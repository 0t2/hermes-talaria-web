import { mock, test } from "node:test";
import assert from "node:assert/strict";
import {
  buttonMask,
  closingOf,
  humanHolds,
  leaseHolder,
  LeaseWatch,
  screenKind,
  screenSummary,
  ScreenSession,
  leavesScreen,
  pressAtOnce,
  RELINK_DELAYS_MS,
  viewerHash,
  wheelSteps,
  type ScreenDeps,
  type ScreenView,
} from "../src/display";
import { sha256Hex } from "../src/sha256";
import { RpcError, type GatewayEvent } from "../src/gateway";

test("a status says what the screen can do, Hermes's own words kept", () => {
  assert.equal(screenKind({ supported: false, installed: false, running: false }), "unsupported");
  assert.equal(screenKind({ supported: true, installed: false, running: false }), "missing");
  assert.equal(screenKind({ supported: true, installed: true, running: false, blocker: "Not enough memory" }), "blocked");
  assert.equal(screenKind({ supported: true, installed: true, running: false }), "stopped");
  assert.equal(screenKind({ supported: true, installed: true, running: true, blocker: null }), "running");
  assert.equal(screenSummary({ running: true, geometry: "1440x900" }), "Running at 1440x900.");
  assert.equal(screenSummary({ running: true }), "Running.");
  assert.equal(screenSummary({ supported: true, installed: true, blocker: "Not enough memory" }), "Not enough memory");
  assert.equal(screenSummary({ supported: false }), "Bot screens need a Hermes host that runs Linux.");
});

test("who holds the screen, by the lease and this viewer's hash", () => {
  assert.equal(leaseHolder(undefined, null), "agent");
  assert.equal(leaseHolder({ holder: "agent", viewer_hash: null }, "abc"), "agent");
  assert.equal(leaseHolder({ holder: "human", viewer_hash: "abc" }, "abc"), "you");
  assert.equal(leaseHolder({ holder: "human", viewer_hash: "abc" }, null), "other");
  assert.equal(leaseHolder({ holder: "human", viewer_hash: "def" }, "abc"), "other");
});

test("an older lease than the one seen is ignored", () => {
  const watch = new LeaseWatch();
  watch.mine = "abc";
  assert.equal(watch.update({ holder: "human", viewer_hash: "abc", epoch: 3 }), true);
  assert.equal(watch.holder, "you");
  assert.equal(watch.update({ holder: "agent", epoch: 2 }), false);
  assert.equal(watch.holder, "you");
  assert.equal(watch.update({ holder: "human", viewer_hash: "def", epoch: 4 }), true);
  assert.equal(watch.holder, "other");
  assert.equal(watch.update(null), false);
});

test("close codes and refusals", () => {
  assert.equal(closingOf(4000), "taken");
  assert.equal(closingOf(4001), "stopped");
  assert.equal(closingOf(4401), "ticket");
  assert.equal(closingOf(4403), "refused");
  assert.equal(closingOf(1006), "closed");
  assert.equal(humanHolds(new RpcError(5300, "a human holds this screen", { code: "viewer_mismatch" })), true);
  assert.equal(humanHolds(new RpcError(5300, "not running")), false);
});

test("mouse buttons map to RFB's order", () => {
  assert.equal(buttonMask(0), 0);
  assert.equal(buttonMask(1), 1);
  assert.equal(buttonMask(2), 4);
  assert.equal(buttonMask(4), 2);
  assert.equal(buttonMask(7), 7);
});

// ---- A whole view, over a fake gateway and socket --------------------------------------------

class FakeGateway {
  calls: { method: string; params: any }[] = [];
  answers: Record<string, (params: any) => any> = {};
  events = new Set<(event: GatewayEvent) => void>();
  states = new Set<(state: string) => void>();
  closed = false;
  async call(method: string, params: any = {}) {
    this.calls.push({ method, params });
    const answer = this.answers[method];
    if (!answer) throw new RpcError(-32601, `unknown method ${method}`);
    return answer(params);
  }
  onEvent(listener: (event: GatewayEvent) => void) {
    this.events.add(listener);
    return () => this.events.delete(listener);
  }
  onState(listener: (state: string) => void) {
    this.states.add(listener);
    return () => this.states.delete(listener);
  }
  close() {
    this.closed = true;
  }
  emit(type: string, payload: Record<string, unknown>) {
    this.events.forEach((listener) => listener({ type, session_id: "", payload }));
  }
}

class FakeSocket {
  binaryType = "blob";
  readyState = 1;
  sent: Uint8Array[] = [];
  closedWith: number | null = null;
  onmessage: ((message: { data: unknown }) => void) | null = null;
  onclose: ((close: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {}
  send(data: Uint8Array) {
    this.sent.push(data);
  }
  close(code?: number) {
    this.closedWith = code ?? 1005;
    this.readyState = 2;
  }
  receive(bytes: number[]) {
    this.onmessage?.({ data: Uint8Array.from(bytes).buffer });
  }
  dropped(code = 1006) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

const ascii = (text: string) => Array.from(new TextEncoder().encode(text));
const handshake = [...ascii("RFB 003.008\n"), 1, 1, 0, 0, 0, 0, 0, 4, 0, 2, ...new Array(16).fill(0), 0, 0, 0, 0];
// setImmediate, which the mocked timers leave alone.
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

function setup() {
  const gateway = new FakeGateway();
  const sockets: FakeSocket[] = [];
  gateway.answers["display.observe"] = () => ({ ticket: "t1", viewer_id: "v1", path: "/api/display/ws", profile_key: "/home/bot", lease: { holder: "agent", epoch: 0 } });
  gateway.answers["display.lease.acquire"] = () => ({ lease: { holder: "human", viewer_hash: viewerHash("v1"), epoch: 1 } });
  gateway.answers["display.lease.release"] = () => ({ lease: { holder: "agent", viewer_hash: null, epoch: 2 } });
  const deps: ScreenDeps = {
    gateway: () => gateway,
    socket: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
    url: (path, params) => `ws://host${path}?${new URLSearchParams(params)}`,
  };
  const sizes: number[][] = [];
  const session = new ScreenSession("research", { resize: (w, h) => sizes.push([w, h]), update: () => {} }, deps);
  const views: ScreenView[] = [];
  session.onChange((view) => views.push(view));
  return { gateway, sockets, session, sizes, views };
}

test("a view asks for a ticket on its own socket, opens the screen with it and goes live", async () => {
  const { gateway, sockets, session, sizes } = setup();
  await session.start();
  assert.deepEqual(gateway.calls[0], { method: "display.observe", params: { profile: "research" } });
  assert.equal(sockets.length, 1);
  assert.equal(sockets[0].url, "ws://host/api/display/ws?display_ticket=t1");
  assert.equal(sockets[0].binaryType, "arraybuffer");
  assert.equal(session.view.phase, "connecting");
  sockets[0].receive(handshake);
  assert.equal(session.view.phase, "live");
  assert.deepEqual(sizes, [[4, 2]]);
  assert.equal(session.view.holder, "agent");
});

test("input waits for control; the takeover names this viewer and the bot gets control back at the end", async () => {
  const { gateway, sockets, session } = setup();
  await session.start();
  const socket = sockets[0];
  socket.receive(handshake);
  socket.sent.length = 0;

  session.pointer(1, 1, 1);
  session.press(0x61);
  assert.equal(socket.sent.length, 0, "watching sends nothing");

  await session.take();
  assert.deepEqual(gateway.calls.at(-1), { method: "display.lease.acquire", params: { profile: "research", viewer_id: "v1", reason: "Talaria" } });
  assert.equal(session.view.holder, "you");
  session.pointer(1, 1, 1);
  session.type("a");
  assert.deepEqual(socket.sent.map((bytes) => bytes[0]), [5, 4, 4]);

  // Someone else's takeover, as Hermes announces it.
  gateway.emit("display.lease", { profile_key: "/home/other", lease: { holder: "human", viewer_hash: "h2", epoch: 5 } });
  assert.equal(session.view.holder, "you", "another bot's screen is not this one");
  gateway.emit("display.lease", { profile_key: "/home/bot", lease: { holder: "human", viewer_hash: "h2", epoch: 5 } });
  assert.equal(session.view.holder, "other");

  session.stop();
  assert.equal(socket.closedWith, 1000, "a clean close, which hands control back");
  assert.equal(session.view.phase, "ended");
  await tick();
  assert.deepEqual(gateway.calls.at(-1), { method: "display.lease.release", params: { profile: "research", viewer_id: "v1" } });
  assert.equal(gateway.closed, true);
});

test("a viewer that never took control releases nothing when it closes", async () => {
  const { gateway, sockets, session } = setup();
  await session.start();
  sockets[0].receive(handshake);
  session.stop();
  await tick();
  assert.deepEqual(gateway.calls.map((call) => call.method), ["display.observe"]);
  assert.equal(gateway.closed, true);
});

test("the screen closing says why; being taken over is told apart", async () => {
  const taken = setup();
  await taken.session.start();
  taken.sockets[0].receive(handshake);
  taken.sockets[0].onclose?.({ code: 4000 });
  assert.equal(taken.session.view.phase, "ended");
  assert.equal(taken.session.view.taken, true);
  assert.equal(taken.session.view.error, null);

  const gone = setup();
  await gone.session.start();
  gone.sockets[0].onclose?.({ code: 4001 });
  assert.equal(gone.session.view.error, "The screen stopped.");
  assert.equal(gone.session.view.taken, false);
});

test("a screen that is not running ends the view with the failed method and code", async () => {
  const { gateway, sockets, session } = setup();
  gateway.answers["display.observe"] = () => {
    throw new RpcError(5300, "this profile's Bot Desktop is not running; call display.start first", undefined, "display.observe");
  };
  await session.start();
  assert.equal(sockets.length, 0);
  assert.equal(session.view.phase, "ended");
  assert.match(session.view.error ?? "", /display\.observe.*RPC 5300/);
  assert.doesNotMatch(session.view.error ?? "", /not running|display\.start/);
  await tick();
  assert.equal(gateway.closed, true);
});

test("bytes the viewer cannot follow end the view", async () => {
  const { sockets, session } = setup();
  await session.start();
  sockets[0].receive([...ascii("RFB 003.003\n")]);
  assert.equal(session.view.phase, "ended");
  assert.equal(sockets[0].closedWith, 1000);
});

test("losing the gateway socket keeps the view; handing back then closes the screen cleanly and starts anew", async () => {
  const { gateway, sockets, session } = setup();
  await session.start();
  sockets[0].receive(handshake);
  await session.take();
  gateway.states.forEach((listener) => listener("reconnecting"));
  assert.equal(session.view.phase, "live", "the screen link does not need the gateway");
  assert.equal(sockets[0].closedWith, null);
  assert.equal(session.view.holder, "you");

  const calls = gateway.calls.length;
  await session.giveBack();
  assert.equal(sockets[0].closedWith, 1000, "a clean close, which hands control back");
  assert.equal(session.view.phase, "ended");
  assert.equal(session.view.renew, true);
  await tick();
  assert.equal(gateway.calls.length, calls, "no call the new socket would refuse");
});

test("this viewer is known by its hash from the start, so its own takeover never reads as someone else's", async () => {
  const { gateway, sockets, session } = setup();
  await session.start();
  sockets[0].receive(handshake);
  assert.equal(session.view.mine, viewerHash("v1"));
  // Hermes announces the takeover before it answers it.
  gateway.answers["display.lease.acquire"] = () => {
    gateway.emit("display.lease", { profile_key: "/home/bot", lease: { holder: "human", viewer_hash: viewerHash("v1"), epoch: 1 } });
    assert.equal(session.view.holder, "you");
    return { lease: { holder: "human", viewer_hash: viewerHash("v1"), epoch: 1 } };
  };
  await session.take();
  assert.equal(session.view.holder, "you");
});

test("closing while a takeover is on its way hands back once its answer is in", async () => {
  const { gateway, sockets, session } = setup();
  await session.start();
  sockets[0].receive(handshake);
  let answer: (value: unknown) => void = () => {};
  gateway.answers["display.lease.acquire"] = () => new Promise((resolve) => (answer = resolve));
  const taking = session.take();
  await tick();
  session.stop();
  await tick();
  assert.equal(gateway.closed, false, "the gateway waits for the answer");
  assert.equal(gateway.calls.at(-1)?.method, "display.lease.acquire");
  answer({ lease: { holder: "human", viewer_hash: viewerHash("v1"), epoch: 1 } });
  await taking;
  await tick();
  assert.deepEqual(gateway.calls.at(-1), { method: "display.lease.release", params: { profile: "research", viewer_id: "v1" } });
  assert.equal(gateway.closed, true);
});

test("a dropped screen link is made again as the same viewer, keeping control", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const { gateway, sockets, session } = setup();
    await session.start();
    sockets[0].receive(handshake);
    await session.take();
    sockets[0].dropped(1006);
    assert.equal(session.view.phase, "connecting");
    assert.equal(gateway.calls.some((call) => call.method === "display.lease.release"), false, "a dropped link hands nothing back");
    mock.timers.tick(RELINK_DELAYS_MS[0]);
    await tick();
    assert.deepEqual(gateway.calls.at(-1), { method: "display.observe", params: { profile: "research", viewer_id: "v1" } });
    assert.equal(sockets.length, 2);
    sockets[1].receive(handshake);
    assert.equal(session.view.phase, "live");
    assert.equal(session.view.holder, "you");

    // It keeps dropping: after the last try the view waits, still holding, for Retry or Close.
    for (const delay of RELINK_DELAYS_MS) {
      sockets.at(-1)!.dropped(1006);
      mock.timers.tick(delay);
      await tick();
    }
    sockets.at(-1)!.dropped(1006);
    assert.equal(session.view.phase, "ended");
    assert.equal(session.view.resumable, true);
    const opened = sockets.length;
    session.resume();
    await tick();
    assert.equal(sockets.length, opened + 1);
    session.stop();
    await tick();
    assert.equal(gateway.calls.at(-1)?.method, "display.lease.release");
  } finally {
    mock.timers.reset();
  }
});

test("a screen that ends cleanly or in Hermes's words is not linked again", async () => {
  for (const code of [1000, 4001, 4401, 4403]) {
    const { sockets, session } = setup();
    await session.start();
    sockets[0].receive(handshake);
    sockets[0].dropped(code);
    assert.equal(session.view.phase, "ended", String(code));
    assert.equal(session.view.resumable, false, String(code));
    assert.equal(sockets.length, 1, String(code));
  }
});

test("bytes the viewer cannot follow say so in the reader's language", async () => {
  const { sockets, session } = setup();
  await session.start();
  sockets[0].receive([...ascii("RFB 003.003\n")]);
  assert.equal(session.view.error, "Talaria could not read what the screen sent.");
});

test("wheel movement is added up into steps of 50 pixels, one an axis an event", () => {
  const sum = { x: 0, y: 0 };
  const trackpad = Array.from({ length: 30 }, () => wheelSteps(sum, 0, 4, 0)).flat();
  assert.deepEqual(trackpad, [16, 16], "120 pixels of small moves: two steps down");
  assert.deepEqual(wheelSteps({ x: 0, y: 0 }, 0, -3, 1), [8], "three lines up");
  assert.deepEqual(wheelSteps({ x: 0, y: 0 }, -60, 0, 0), [32]);
  assert.deepEqual(wheelSteps({ x: 0, y: 0 }, 300, 300, 0), [16, 64], "never more than one step an axis");
});

test("keys pressed with Command on a Mac are let go at once; Shift+Escape leaves the screen", () => {
  assert.equal(pressAtOnce("v", true, true), true);
  assert.equal(pressAtOnce("Shift", true, true), false);
  assert.equal(pressAtOnce("v", true, false), false);
  assert.equal(pressAtOnce("v", false, true), false);
  assert.equal(leavesScreen("Escape", true), true);
  assert.equal(leavesScreen("Escape", false), false);
  assert.equal(leavesScreen("Tab", true), false);
});

test("SHA-256, and the viewer hash Hermes names a lease's holder by", () => {
  assert.equal(sha256Hex(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  assert.equal(sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(
    sha256Hex("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
    "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
  );
  assert.equal(sha256Hex("a".repeat(1000)), "41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3");
  assert.equal(viewerHash("abc"), "ba7816bf8f01");
});

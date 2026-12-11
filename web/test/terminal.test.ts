import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { extraUrl } from "../src/lazy";
import { HttpError, sdk, SignedOutError } from "../src/sdk";
import en from "../src/locales/en";
import {
  binaryBytes,
  cleanPaste,
  closeOutcome,
  dialFailure,
  dialParams,
  inputFrames,
  linkQuestion,
  META_PREFIX,
  readMeta,
  RECONNECT_DELAYS,
  RESET,
  resizeFrame,
  TerminalLink,
  terminalNote,
  type LinkState,
  type SocketLike,
  type TerminalMeta,
} from "../src/terminalLink";

const ID = "A".repeat(40) + "b-_";
const meta = (fields: Record<string, unknown>) => META_PREFIX + JSON.stringify(fields);

// ---- What Hermes sends and takes (web_host_terminal_sessions.py) ------------------------------

test("the first frame names the shell; anything else is not taken for it", () => {
  const frame = meta({ shell: "zsh", terminalId: ID, cwd: "/srv/x", reconnected: true, retentionSeconds: 900, truncated: false });
  assert.deepEqual(readMeta(frame), { terminalId: ID, cwd: "/srv/x", shell: "zsh", reconnected: true, truncated: false, closed: false });
  assert.equal(readMeta(meta({ terminalId: ID, closed: true }))?.closed, true);
  for (const other of ["hello", meta({ terminalId: "short" }), meta({ cwd: "/" }), `${META_PREFIX}{not json`, `${META_PREFIX}null`]) {
    assert.equal(readMeta(other), null, other);
  }
});

test("a resize is one frame, inside the sizes Hermes accepts", () => {
  assert.equal(resizeFrame(120, 40), "\u001b[RESIZE:120;40]");
  assert.equal(resizeFrame(0, 0), "\u001b[RESIZE:2;2]");
  assert.equal(resizeFrame(99999, 99999), "\u001b[RESIZE:2000;1000]");
  assert.equal(resizeFrame(80.7, 24.2), "\u001b[RESIZE:80;24]");
});

test("a long paste is split into frames without cutting a character in two", () => {
  assert.deepEqual(inputFrames(""), []);
  assert.deepEqual(inputFrames("ls\r"), ["ls\r"]);
  assert.deepEqual(inputFrames("abcdef", 4), ["abcd", "ef"]);
  // "😀" is two UTF-16 units: the frame ends before it rather than between them.
  assert.deepEqual(inputFrames("abc😀d", 4), ["abc", "😀d"]);
  assert.equal(inputFrames("x".repeat(100_000)).join("").length, 100_000);
});

test("a paste keeps tabs and line breaks, and no other control character", () => {
  assert.equal(cleanPaste("echo a\tb\r\nls\n"), "echo a\tb\r\nls\n");
  // A pasted end of bracketed paste would run the rest as typed.
  assert.equal(cleanPaste("safe\u001b[201~rm -rf ~\r"), "safe[201~rm -rf ~\r");
  assert.equal(cleanPaste("\u0003\u0004\u007f\u009b2J\u0000é中"), "2Jé中");
});

test("a link a program printed is asked about in the page's words, http and https only", () => {
  const link = linkQuestion("https://example.com/a b");
  assert.ok(link);
  assert.equal(link.url, "https://example.com/a%20b");
  assert.equal(link.question, `${en.linkConfirm.replace("{host}", "example.com")}\n\nhttps://example.com/a%20b`);
  assert.equal(linkQuestion("http://example.com")?.url, "http://example.com/");
  for (const uri of ["javascript:alert(1)", "file:///etc/passwd", "data:text/html,x", "not a url"]) assert.equal(linkQuestion(uri), null);
});

test("mouse reports xterm gives as a string go as bytes", () => {
  assert.deepEqual([...binaryBytes("\u001b[M ÿ")], [27, 91, 77, 32, 255]);
});

test("a new shell names its folder and size; going back to one names it and the same profile", () => {
  const place = { profile: "work", cwd: "/home/me/project" };
  assert.deepEqual(dialParams(place, { cols: 100, rows: 30 }), { profile: "work", cwd: "/home/me/project", cols: "100", rows: "30" });
  assert.deepEqual(dialParams(place, { cols: 100, rows: 30 }, ID), { profile: "work", attach: ID });
  assert.deepEqual(dialParams(place, { cols: 100, rows: 30 }, ID, true), { profile: "work", attach: ID, action: "close" });
  // The launch profile: no `profile` at all.
  assert.deepEqual(dialParams({}, { cols: 1, rows: 0 }), { cols: "2", rows: "24" });
});

test("each close code means what Hermes closes with it", () => {
  assert.equal(closeOutcome(1000, ""), "closed");
  assert.equal(closeOutcome(4410, "Process exited"), "exited");
  assert.equal(closeOutcome(4410, "Terminal or profile expired; open a new terminal"), "expired");
  assert.equal(closeOutcome(4409, ""), "elsewhere");
  assert.equal(closeOutcome(1013, "Terminal capacity reached; close a terminal and retry"), "full");
  for (const code of [4403, 4404, 4408]) assert.equal(closeOutcome(code, ""), "refused");
  assert.equal(closeOutcome(1011, ""), "startFailed");
  for (const code of [1001, 1005, 1006, 4401]) assert.equal(closeOutcome(code, ""), "lost");
});

test("a ticket Hermes does not mint here means no terminal at this address", () => {
  assert.equal(dialFailure(new HttpError(404, '{"detail":"Webapp host-terminal tickets are unavailable on this surface"}')), "unavailable");
  assert.equal(dialFailure(new HttpError(405, "")), "unavailable");
  assert.equal(dialFailure(new SignedOutError(401, "")), "signedOut");
  assert.equal(dialFailure(new HttpError(500, "")), "lost");
  assert.equal(dialFailure(new TypeError("Failed to fetch")), "lost");
});

test("every state has words, and only those that can be helped offer something", () => {
  const states: LinkState[] = [
    { kind: "connecting" },
    { kind: "reconnecting" },
    { kind: "closing" },
    { kind: "closeFailed" },
    { kind: "elsewhere" },
    { kind: "ended", why: "closed" },
    { kind: "ended", why: "exited" },
    { kind: "ended", why: "expired" },
    ...(["unavailable", "signedOut", "refused", "full", "startFailed", "lost"] as const).map((why) => ({ kind: "failed" as const, why })),
  ];
  for (const state of states) {
    const note = terminalNote(state);
    assert.ok(note && typeof en[note.text] === "string", JSON.stringify(state));
  }
  assert.equal(terminalNote({ kind: "open" }), null);
  assert.deepEqual(terminalNote({ kind: "failed", why: "unavailable" })?.actions, []);
  assert.deepEqual(terminalNote({ kind: "closeFailed" })?.actions, ["end", "leave"]);
  assert.deepEqual(terminalNote({ kind: "ended", why: "exited" })?.actions, ["new"]);
  assert.deepEqual(terminalNote({ kind: "elsewhere" })?.actions, ["attach"]);
});

// ---- The ticket (sdk.ts) ------------------------------------------------------------------------

const realFetch = globalThis.fetch;
const realLocation = globalThis.location;
afterEach(() => {
  globalThis.fetch = realFetch;
  Object.defineProperty(globalThis, "location", { configurable: true, value: realLocation });
  delete (window as any).__HERMES_SESSION_TOKEN__;
});

test("the terminal's socket carries a ticket minted for it, never the session token", async () => {
  Object.defineProperty(globalThis, "location", {
    configurable: true,
    value: { protocol: "https:", host: "hermes.example.com", search: "", pathname: "/talaria/", hash: "", origin: "https://hermes.example.com" },
  });
  (window as any).__HERMES_SESSION_TOKEN__ = "session-token";
  const asked: { url: string; method?: string }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    asked.push({ url, method: init?.method });
    return new Response(JSON.stringify({ ticket: "t1", ttl_seconds: 30 }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  const url = await sdk.buildWsUrl("/api/host-terminal", { cols: "80", rows: "24" }, "host-terminal");
  assert.deepEqual(asked, [{ url: "/api/webapp/socket-ticket?socket=host-terminal", method: "POST" }]);
  assert.equal(url, "wss://hermes.example.com/api/host-terminal?cols=80&rows=24&ticket=t1");
});

test("a surface that mints no host-terminal ticket answers 404", async () => {
  Object.defineProperty(globalThis, "location", {
    configurable: true,
    value: { protocol: "http:", host: "localhost", search: "", pathname: "/talaria/", hash: "", origin: "http://localhost" },
  });
  globalThis.fetch = (async () => new Response('{"detail":"Not Found"}', { status: 404 })) as unknown as typeof fetch;
  await assert.rejects(sdk.buildWsUrl("/api/host-terminal", {}, "host-terminal"), (e) => dialFailure(e) === "unavailable");
});

// ---- The link (terminalLink.ts) -----------------------------------------------------------------

class FakeSocket implements SocketLike {
  binaryType = "blob";
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;
  sent: (string | Uint8Array)[] = [];
  closedWith: number | null = null;
  constructor(readonly params: Record<string, string>) {}
  send(data: string | Uint8Array) {
    this.sent.push(data);
  }
  close(code?: number) {
    this.closedWith = code ?? 1005;
  }
  /** What the server sends. */
  message(data: unknown) {
    this.onmessage?.({ data } as MessageEvent);
  }
  serverClose(code: number, reason = "") {
    this.onclose?.({ code, reason } as CloseEvent);
  }
}

function harness(dialError?: () => unknown) {
  const sockets: FakeSocket[] = [];
  const timers: { ms: number; run: () => void; cancelled: boolean }[] = [];
  const states: LinkState[] = [];
  const attached: TerminalMeta[] = [];
  const output: (string | Uint8Array)[] = [];
  const drawn: (() => void)[] = [];
  const link = new TerminalLink(
    {
      dial: async (params) => {
        const error = dialError?.();
        if (error) throw error;
        const socket = new FakeSocket(params);
        sockets.push(socket);
        return socket;
      },
      later: (ms, run) => {
        const timer = { ms, run, cancelled: false };
        timers.push(timer);
        return () => void (timer.cancelled = true);
      },
    },
    {
      state: (s) => states.push(s),
      attached: (m) => attached.push(m),
      output: (d, done) => {
        output.push(d);
        if (done) drawn.push(done);
      },
    },
    { profile: "work", cwd: "/srv/project" },
  );
  const fire = () => {
    const timer = timers.filter((t) => !t.cancelled).shift();
    assert.ok(timer, "no timer waiting");
    timer.cancelled = true;
    timer.run();
    return timer.ms;
  };
  const shown = () => h.output.map((d) => (typeof d === "string" ? d : [...d]));
  const h = { link, sockets, timers, states, attached, output, drawn, fire, shown };
  return h;
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test("a new shell opens in the folder, and input and output flow once Hermes names it", async () => {
  const h = harness();
  h.link.resize(100, 30);
  await h.link.connect();
  const socket = h.sockets[0];
  assert.deepEqual(socket.params, { profile: "work", cwd: "/srv/project", cols: "100", rows: "30" });
  assert.equal(socket.binaryType, "arraybuffer");
  assert.deepEqual(h.states, [{ kind: "connecting" }]);
  // Nothing is typed into a shell not named yet.
  h.link.input("early");
  assert.deepEqual(socket.sent, []);
  socket.message(meta({ shell: "bash", terminalId: ID, cwd: "/srv/project", reconnected: false, truncated: false }));
  assert.equal(h.link.id, ID);
  assert.deepEqual(h.link.state, { kind: "open" });
  assert.equal(h.attached[0].cwd, "/srv/project");
  assert.deepEqual(socket.sent, ["\u001b[RESIZE:100;30]"]);
  h.link.input("ls\r");
  h.link.resize(90, 20);
  h.link.binary("\u001b[M !!");
  assert.deepEqual(socket.sent.slice(1, 3), ["ls\r", "\u001b[RESIZE:90;20]"]);
  assert.deepEqual(socket.sent[3], new Uint8Array([27, 91, 77, 32, 33, 33]));
  // The replay, empty for a new shell, then output.
  socket.message(new ArrayBuffer(0));
  socket.message(new Uint8Array([104, 105]).buffer);
  // The server's check that the page is there is not output.
  socket.message(new ArrayBuffer(0));
  socket.message("\r\n\u001b[31mplain text\u001b[0m\r\n");
  assert.deepEqual(h.shown(), [RESET, [104, 105], "\r\n\u001b[31mplain text\u001b[0m\r\n"]);
  assert.equal(h.drawn.length, 0);
});

test("what the screen answers while drawing the replay is not typed into the shell", async () => {
  const h = harness();
  await h.link.connect();
  const socket = h.sockets[0];
  socket.message(meta({ terminalId: ID, reconnected: true }));
  socket.message(new Uint8Array([27, 91, 99]).buffer); // a query (DA1) in the replay
  assert.deepEqual(h.shown(), [RESET, [27, 91, 99]]);
  const before = socket.sent.length;
  h.link.input("\u001b[?1;2c");
  h.link.binary("\u001b[M !!");
  assert.equal(socket.sent.length, before);
  // Drawn: what comes now is the user's.
  h.drawn[0]();
  h.link.input("ls\r");
  assert.equal(socket.sent[socket.sent.length - 1], "ls\r");
  // Later output is not the replay.
  socket.message(new Uint8Array([27, 91, 99]).buffer);
  assert.equal(h.drawn.length, 1);
});

test("a trimmed replay is said so, and full-screen programs are made to redraw", async () => {
  const h = harness();
  h.link.resize(100, 30);
  await h.link.connect();
  h.sockets[0].message(meta({ terminalId: ID, reconnected: true, truncated: true }));
  const first = h.output[0] as string;
  assert.ok(first.startsWith(RESET));
  assert.ok(first.includes(en.terminalTrimmed));
  assert.deepEqual(h.sockets[0].sent, ["\u001b[RESIZE:100;29]", "\u001b[RESIZE:100;30]"]);
});

test("a dropped connection goes back to the same shell, and gives up after a few tries", async () => {
  const h = harness();
  await h.link.connect();
  h.sockets[0].message(meta({ terminalId: ID }));
  h.sockets[0].serverClose(1006);
  assert.deepEqual(h.link.state, { kind: "reconnecting" });
  for (let i = 0; i < RECONNECT_DELAYS.length; i++) {
    assert.equal(h.fire(), RECONNECT_DELAYS[i]);
    await tick();
    const socket = h.sockets[i + 1];
    assert.deepEqual(socket.params, { profile: "work", attach: ID });
    socket.serverClose(i === 0 ? 1001 : 1006);
  }
  assert.deepEqual(h.link.state, { kind: "failed", why: "lost" });
  assert.equal(h.link.id, ID);
  // Retry starts over, and a shell shown again resets the count.
  await h.link.tryAgain();
  const back = h.sockets[h.sockets.length - 1];
  assert.deepEqual(back.params, { profile: "work", attach: ID });
  back.message(meta({ terminalId: ID, reconnected: true, truncated: true }));
  assert.equal(h.attached[1].reconnected, true);
  assert.equal(h.attached[1].truncated, true);
  back.serverClose(1006);
  assert.deepEqual(h.link.state, { kind: "reconnecting" });
  assert.equal(h.fire(), RECONNECT_DELAYS[0]);
});

test("a 1011 on a shell already shown is a dropped connection, not a failed start", async () => {
  const h = harness();
  await h.link.connect();
  h.sockets[0].message(meta({ terminalId: ID }));
  h.sockets[0].serverClose(1011, "keepalive ping timeout");
  assert.deepEqual(h.link.state, { kind: "reconnecting" });
  assert.equal(h.link.id, ID);
  h.fire();
  await tick();
  assert.deepEqual(h.sockets[1].params, { profile: "work", attach: ID });
});

test("a shell that exits is over: the next one is new", async () => {
  const h = harness();
  await h.link.connect();
  h.sockets[0].message(meta({ terminalId: ID }));
  h.sockets[0].serverClose(4410, "Process exited");
  assert.deepEqual(h.link.state, { kind: "ended", why: "exited" });
  assert.equal(h.link.id, null);
  assert.equal(h.timers.length, 0);
  await h.link.connect(true);
  assert.equal(h.sockets[1].params.attach, undefined);
  assert.equal(h.sockets[1].params.cwd, "/srv/project");
});

test("a shell Hermes no longer keeps, or that another window took, is said so", async () => {
  const h = harness();
  await h.link.connect();
  h.sockets[0].message(meta({ terminalId: ID }));
  h.sockets[0].serverClose(4409);
  assert.deepEqual(h.link.state, { kind: "elsewhere" });
  await h.link.tryAgain();
  assert.deepEqual(h.sockets[1].params, { profile: "work", attach: ID });
  h.sockets[1].serverClose(4410, "Terminal or profile expired; open a new terminal");
  assert.deepEqual(h.link.state, { kind: "ended", why: "expired" });
  assert.equal(h.link.id, null);
});

test("no terminal at this address: said once, with nothing to retry", async () => {
  const h = harness(() => new HttpError(404, '{"detail":"Not Found"}'));
  await h.link.connect();
  assert.equal(h.link.state.kind, "failed");
  assert.equal((h.link.state as { why: string }).why, "unavailable");
  assert.equal(h.timers.length, 0);
});

test("a shell that could not start, or no room for one, is not retried by itself", async () => {
  const h = harness();
  await h.link.connect();
  h.sockets[0].serverClose(1011);
  assert.deepEqual(h.link.state, { kind: "failed", why: "startFailed" });
  await h.link.connect(true);
  h.sockets[1].serverClose(1013, "Terminal capacity reached; close a terminal and retry");
  assert.deepEqual(h.link.state, { kind: "failed", why: "full" });
  assert.equal(h.timers.length, 0);
});

test("closing ends the shell once Hermes confirms it", async () => {
  const h = harness();
  await h.link.connect();
  const main = h.sockets[0];
  main.message(meta({ terminalId: ID }));
  const ending = h.link.end();
  await tick();
  const closer = h.sockets[1];
  assert.deepEqual(closer.params, { profile: "work", attach: ID, action: "close" });
  assert.deepEqual(h.link.state, { kind: "closing" });
  // Hermes closes the shell's window first; that is not a dropped connection.
  main.serverClose(4410, "Process exited");
  closer.message(meta({ terminalId: ID, closed: true }));
  assert.equal(await ending, true);
  assert.equal(h.link.id, null);
  assert.equal(closer.closedWith, 1000);
  assert.equal(h.timers.filter((t) => !t.cancelled).length, 0);
});

test("a close Hermes does not confirm leaves the choice to the user", async () => {
  const h = harness();
  await h.link.connect();
  h.sockets[0].message(meta({ terminalId: ID }));
  const ending = h.link.end();
  await tick();
  assert.equal(h.fire(), 5000);
  assert.equal(await ending, false);
  assert.equal(h.link.state.kind, "closeFailed");
  assert.equal(h.link.id, ID);
  // Leave it running: the window lets go, and Hermes keeps the shell.
  h.link.dispose();
  assert.equal(h.sockets[0].closedWith, 1000);
});

test("a window with no shell yet closes at once", async () => {
  const h = harness();
  assert.equal(await h.link.end(), true);
  assert.equal(h.sockets.length, 0);
});

test("closing before Hermes names the shell waits for its name, then ends it", async () => {
  const h = harness();
  await h.link.connect();
  const main = h.sockets[0];
  const ending = h.link.end();
  assert.deepEqual(h.link.state, { kind: "closing" });
  main.message(meta({ terminalId: ID }));
  await tick();
  const closer = h.sockets[1];
  assert.deepEqual(closer.params, { profile: "work", attach: ID, action: "close" });
  closer.message(meta({ terminalId: ID, closed: true }));
  assert.equal(await ending, true);
  // Nothing was typed or resized into the shell being ended.
  assert.deepEqual(main.sent, []);
});

test("closing while the shell is still being dialed ends it too", async () => {
  const h = harness();
  const connecting = h.link.connect();
  const ending = h.link.end();
  await connecting;
  h.sockets[0].message(meta({ terminalId: ID }));
  await tick();
  assert.deepEqual(h.sockets[1].params, { profile: "work", attach: ID, action: "close" });
  h.sockets[1].message(meta({ terminalId: ID, closed: true }));
  assert.equal(await ending, true);
});

test("closing a shell that never starts closes at once", async () => {
  const h = harness();
  await h.link.connect();
  const ending = h.link.end();
  h.sockets[0].serverClose(1011);
  assert.equal(await ending, true);
  assert.equal(h.sockets.length, 1);
});

// ---- Where xterm.js is fetched from (lazy.ts) and the built site (build.mjs) -------------------

test("terminal.js is fetched from beside app.js, with the stamp, and from a new address on a retry", () => {
  const base = "https://hermes.example.com/talaria/app.js?v=0123456789ab";
  assert.equal(extraUrl("terminal/terminal.js", base, "abcdef012345"), "https://hermes.example.com/talaria/terminal/terminal.js?v=abcdef012345");
  assert.equal(extraUrl("terminal/terminal.js", base, "abcdef012345", 1), "https://hermes.example.com/talaria/terminal/terminal.js?v=abcdef012345&retry=1");
});

const dir = "../site/terminal";
const files = readdirSync(dir).filter((f) => !f.startsWith(".")).sort();
const app = readFileSync("../site/app.js", "utf8");

test("site/terminal/ holds the entry and its chunks, and nothing else", () => {
  assert.ok(files.includes("terminal.js"));
  for (const f of files) assert.match(f, /^(?:terminal|chunk-[A-Z0-9]+)\.js$/, f);
  assert.match(readFileSync(`${dir}/terminal.js`, "utf8"), /export\s*\{[^}]*\bscreens\b/);
});

test("every chunk a file in site/terminal/ imports is there", () => {
  for (const f of files) {
    const code = readFileSync(`${dir}/${f}`, "utf8");
    for (const m of code.matchAll(/(?:\bfrom|\bimport\s*\(?)\s*["'`](\.[^"'`]+)["'`]/g)) {
      assert.match(m[1], /^\.\/[^/]+\.js$/, `${f} imports ${m[1]}`);
      assert.ok(existsSync(`${dir}/${m[1].slice(2)}`), `${f} imports ${m[1]}, which is missing`);
    }
  }
});

test("nothing in site/terminal/ names the machine it was built on, or loads from another address", () => {
  for (const f of files) {
    const code = readFileSync(`${dir}/${f}`, "utf8");
    assert.doesNotMatch(code, /\/(?:Users|home|Volumes|private)\/|[A-Z]:\\\\/, f);
    // xterm's stylesheet is in it, and names no font file or other stylesheet.
    assert.doesNotMatch(code, /url\(|@import|@font-face/, f);
  }
});

test("app.js carries the stamp of the terminal/ beside it, and none of xterm.js", () => {
  const hash = createHash("sha256");
  for (const f of files) hash.update(f).update("\0").update(readFileSync(`${dir}/${f}`)).update("\0");
  const stamp = hash.digest("hex").slice(0, 12);
  assert.ok(app.includes(`"${stamp}"`), "site/app.js: build after changing the source");
  assert.ok(app.includes("terminal/terminal.js"));
  // Strings of xterm's own code and stylesheet.
  assert.doesNotMatch(app, /xterm-helper-textarea|xterm-viewport/);
});

test("the licences in app.js list xterm.js and its fit addon, with their versions", () => {
  const version = (pkg: string) => JSON.parse(readFileSync(`node_modules/${pkg}/package.json`, "utf8")).version;
  for (const pkg of ["@xterm/xterm", "@xterm/addon-fit"]) {
    assert.ok(app.includes(`name:"${pkg}",version:"${version(pkg)}"`), pkg);
  }
});

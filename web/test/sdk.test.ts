import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiUnavailable, availability, HttpError, loginTarget, sdk, session, SessionWatch, SignedOutError } from "../src/sdk";
import { listSessions } from "../src/api";
import { RpcError } from "../src/gateway";
import { errorText, httpStatus, message } from "../src/util";
import { t } from "../src/strings";

const ORIGIN = "https://hermes.example.com";
const BACK = "/talaria/?profile=a#x";

test("a sign-in page at this address is taken, with the way back", () => {
  assert.equal(loginTarget("/login", ORIGIN, BACK), `${ORIGIN}/login?next=%2Ftalaria%2F%3Fprofile%3Da%23x`);
  // The gateway's own `next` is replaced by the page's.
  assert.equal(loginTarget("/login?next=%2Fapi%2Fsessions", ORIGIN, "/talaria/"), `${ORIGIN}/login?next=%2Ftalaria%2F`);
  assert.equal(loginTarget(`${ORIGIN}/auth/login`, ORIGIN, "/talaria/"), `${ORIGIN}/auth/login?next=%2Ftalaria%2F`);
});

test("a sign-in page anywhere else is refused", () => {
  const elsewhere = [
    "//evil.example/x",
    "/\\evil.example/x",
    "\\\\evil.example/x",
    "/\t/evil.example/x",
    "/\n/evil.example/x",
    "https://evil.example/login",
    "http://hermes.example.com/login",
    "https://hermes.example.com:8443/login",
    "https://hermes.example.com@evil.example/login",
    "javascript:alert(1)",
    "data:text/html,x",
  ];
  for (const url of elsewhere) assert.equal(loginTarget(url, ORIGIN, BACK), null, JSON.stringify(url));
});

test("a missing or malformed sign-in page is refused", () => {
  for (const url of [undefined, null, "", 7, {}, "https://"]) assert.equal(loginTarget(url, ORIGIN, BACK), null, String(url));
});

test("a page that has shown nothing leaves for the sign-in page at once", () => {
  const watch = new SessionWatch();
  const seen: (string | null)[] = [];
  watch.onChange((value) => seen.push(value));
  assert.equal(watch.refused("/login"), true);
  assert.equal(watch.signedOut, null);
  assert.deepEqual(seen, []);
});

test("a page in use stays, says it is signed out, and takes that back when a call is answered", () => {
  const watch = new SessionWatch();
  const seen: (string | null)[] = [];
  const off = watch.onChange((value) => seen.push(value));
  watch.answered();
  assert.equal(watch.refused("/login"), false);
  assert.equal(watch.signedOut, "/login");
  // Every poll is refused the same way: said once.
  assert.equal(watch.refused("/login"), false);
  assert.deepEqual(seen, ["/login"]);
  watch.answered();
  assert.equal(watch.signedOut, null);
  assert.deepEqual(seen, ["/login", null]);
  off();
  watch.refused("/login");
  assert.deepEqual(seen, ["/login", null]);
});

// ---- Calls refused for want of a session ------------------------------------------------------

const GATE_401 = '{"error":"unauthenticated","detail":"Unauthorized","reason":"no_cookie","login_url":"/login"}';

/** Answers the next calls with these replies, in order, and says which addresses were asked. */
function answerWith(...replies: [number, string][]) {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => {
    asked.push(url);
    const [status, body] = replies.shift()!;
    return new Response(body, { status });
  }) as typeof fetch;
  return asked;
}

test("a call refused for want of a session fails as SignedOutError, and other 401s as they were", async () => {
  Object.assign(location, { origin: ORIGIN, hash: "" });
  answerWith([200, '{"sessions":[]}'], [401, GATE_401], [401, '{"detail":"Unauthorized"}'], [401, GATE_401], [200, '{"user_id":"u"}']);
  const seen: (string | null)[] = [];
  const off = session.onChange((value) => seen.push(value));

  // The page has shown something: from here on it stays.
  await sdk.fetchJSON("/api/sessions");
  const refused = await sdk.fetchJSON("/api/sessions/abc/messages").catch((e) => e);
  assert.ok(refused instanceof SignedOutError);
  assert.equal(refused.status, 401);
  assert.equal(session.signedOut, `${ORIGIN}/login?next=%2Ftalaria`);

  // A 401 specific to one call names the request.
  const denied = await sdk.fetchJSON("/api/env").catch((e) => e);
  assert.ok(denied instanceof HttpError && !(denied instanceof SignedOutError));
  assert.equal(errorText(denied), t.apiRequestFailed.replace("{request}", "GET /api/env").replace("{status}", "HTTP 401"));

  // The same for calls that read the reply themselves (uploads, downloads).
  await assert.rejects(sdk.authedFetch("/api/fs/download?path=a"), SignedOutError);

  await sdk.checkSession();
  assert.equal(session.signedOut, null);
  assert.deepEqual(seen, [`${ORIGIN}/login?next=%2Ftalaria`, null]);
  off();
});

test("what shows errors gives a short sentence for a sign-out, not the gate's reply", () => {
  const refused = new SignedOutError(401, GATE_401);
  for (const text of [message(refused), errorText(refused)]) {
    assert.equal(text, t.signedOutError);
    assert.doesNotMatch(text, /login_url|unauthenticated|401/);
  }
  // Callers can still read the status without retaining the reply.
  assert.equal(refused.status, 401);
  assert.equal(refused.message, "HTTP 401");
  assert.doesNotMatch(JSON.stringify(refused), /login_url|unauthenticated/);
});

test("the session check asks who is signed in, and a failure of its own is not an error", async () => {
  const asked = answerWith([200, '{"user_id":"u"}']);
  await sdk.checkSession();
  assert.deepEqual(asked, ["/api/auth/me"]);
  globalThis.fetch = (async () => {
    throw new TypeError("network");
  }) as typeof fetch;
  await sdk.checkSession();
  assert.equal(availability.offline, true);
  answerWith([200, '{"user_id":"u"}']);
  await sdk.checkSession();
  assert.equal(availability.offline, false);
});

test("a misrouted proxy is reported once until a signed-in REST check succeeds", async () => {
  const changes: boolean[] = [];
  const off = availability.onChange((offline) => changes.push(offline));
  const page = "<!doctype html><style>" + "private".repeat(3000);
  globalThis.fetch = async () => new Response(page, { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } });
  const proxy = await sdk.fetchJSON("/api/sessions?profile=private").catch((e) => e);
  assert.ok(proxy instanceof ApiUnavailable);
  assert.equal(httpStatus(proxy), null);
  assert.match(message(proxy), /GET \/api\/sessions.*404/);
  assert.equal(errorText(proxy), message(proxy));
  assert.doesNotMatch(message(proxy) + JSON.stringify(proxy), /private|html|style/);
  answerWith([404, page], [200, page], [200, "{}"], [200, '{"ticket":"hello"}'], [200, '{"user_id":"u"}']);
  await assert.rejects(sdk.fetchJSON("/api/sessions/abc/messages"), ApiUnavailable);
  await assert.rejects(sdk.fetchJSON("/api/sessions"), ApiUnavailable);
  await sdk.fetchJSON("/api/status");
  await sdk.buildWsUrl("/api/ws");
  assert.equal(availability.offline, true);
  await sdk.checkSession();
  off();
  assert.deepEqual(changes, [true, false]);
});

test("REST and RPC failures identify the request without showing the reply or parameters", async () => {
  answerWith([404, '{"detail":"Session not found"}'], [422, '{"detail":[{"input":"private"}]}'], [403, "private"]);
  const missing = await sdk.fetchJSON("/api/sessions/private/messages").catch((e) => e);
  assert.equal(httpStatus(missing), 404);
  assert.match(message(missing), /GET \/api\/sessions\/…\/messages.*404/);
  const rejected = await sdk.fetchJSON("/api/cron/jobs?profile=private", { method: "POST" }).catch((e) => e);
  assert.match(message(rejected), /POST \/api\/cron\/jobs.*422/);
  const download = await sdk.authedFetch("/api/fs/download?path=private").catch((e) => e);
  assert.match(message(download), /GET \/api\/fs\/download.*403/);
  for (const error of [missing, rejected, download]) {
    assert.doesNotMatch(String(error) + message(error) + JSON.stringify(error), /private|Session not found/);
  }
  const rpc = new RpcError(4001, "private", { input: "private" }, "profiles.list");
  assert.equal(message(rpc), t.apiRequestFailed.replace("{request}", "profiles.list").replace("{status}", "RPC 4001"));
  assert.equal(availability.offline, false);
});

test("a proxy page or an unusable ticket never ends a sign-out", async () => {
  session.answered();
  session.refused("/login");
  answerWith([401, "<html>login</html>"], [200, "{}"], [200, '{"ticket":"  "}'], [200, '{"user_id":"u"}']);
  await sdk.checkSession();
  await assert.rejects(sdk.buildWsUrl("/api/ws"), ApiUnavailable);
  await assert.rejects(sdk.buildWsUrl("/api/host-terminal", {}, "host-terminal"), ApiUnavailable);
  assert.equal(session.signedOut, "/login");
  assert.equal(availability.offline, true);
  await sdk.checkSession();
  assert.equal(session.signedOut, null);
  assert.equal(availability.offline, false);
});

test("late and cancelled calls cannot undo a more recent availability check", async () => {
  let finish!: (response: Response) => void;
  globalThis.fetch = () => new Promise<Response>((resolve) => { finish = resolve; });
  const old = sdk.checkSession();
  answerWith([200, '{"sessions":[]}']);
  await sdk.fetchJSON("/api/sessions");
  finish(new Response("bad gateway", { status: 502 }));
  await old;
  globalThis.fetch = async () => { throw new DOMException("cancelled", "AbortError"); };
  await assert.rejects(sdk.fetchJSON("/api/sessions"), { name: "AbortError" });
  assert.equal(availability.offline, false);
});

test("an HTML file explicitly served as a download is still a file", async () => {
  const headers = { "Content-Type": "text/html", "Content-Disposition": "attachment; filename=page.html" };
  globalThis.fetch = async () => new Response("<html>hello</html>", { headers });
  const download = await sdk.authedFetch("/api/fs/download?path=page.html");
  assert.equal(await download.text(), "<html>hello</html>");
});

test("the socket's ticket request is bounded, so a hung one cannot hold a reconnect", async () => {
  const seen: (RequestInit | undefined)[] = [];
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    seen.push(init);
    return new Response('{"ticket":"t1"}', { status: 200 });
  }) as typeof fetch;
  const url = await sdk.buildWsUrl("/api/ws");
  assert.match(url, /ticket=t1/);
  assert.ok(seen[0]?.signal instanceof AbortSignal);
  assert.equal(seen[0]?.method, "POST");

  // A request given up on fails the URL, and the gateway tries again.
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    throw init?.signal?.reason ?? new DOMException("The operation timed out.", "TimeoutError");
  }) as typeof fetch;
  await assert.rejects(sdk.buildWsUrl("/api/ws"));
});

test("a JSON proxy refusal is neither an absent chat nor a busy session store", async () => {
  answerWith([404, '{"detail":"Not Found"}'], [503, '{"detail":"Session store is busy"}'],
    [502, '{"error":"upstream"}'], [200, '{"sessions":[]}']);
  await assert.rejects(sdk.fetchJSON("/api/sessions/abc"), ApiUnavailable);
  await assert.rejects(sdk.fetchJSON("/api/sessions"), { status: 503 });
  assert.equal(availability.offline, false);
  await sdk.checkSession();
  assert.equal(availability.offline, true);
  await sdk.fetchJSON("/api/sessions");
  assert.equal(availability.offline, false);
});

test("another bot's list cannot mark the selected profile offline or hide an outage", async () => {
  const view = { kind: "own" } as const;
  const ok: [number, string] = [200, '{"sessions":[]}'];
  const missing: [number, string] = [404, '{"detail":"Unknown profile"}'];
  answerWith(ok, missing, [502, '{"error":"proxy"}'], ok, ok);
  await listSessions(view);
  await assert.rejects(listSessions(view, 0, "gone"));
  assert.equal(availability.offline, false);
  await assert.rejects(listSessions(view), ApiUnavailable);
  assert.equal(availability.offline, true);
  await listSessions(view, 0, "work");
  assert.equal(availability.offline, true);
  await listSessions(view);
  assert.equal(availability.offline, false);
});

test("a background profile still reports an expired sign-in, but cannot sign back in", async () => {
  answerWith([401, GATE_401], [200, '{"sessions":[]}'], [200, '{"user_id":"u"}']);
  session.answered();
  await assert.rejects(listSessions({ kind: "own" }, 0, "work"), SignedOutError);
  await listSessions({ kind: "own" }, 0, "work");
  assert.ok(session.signedOut);
  await sdk.checkSession();
  assert.equal(session.signedOut, null);
});

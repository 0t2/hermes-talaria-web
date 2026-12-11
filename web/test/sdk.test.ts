import { test } from "node:test";
import assert from "node:assert/strict";
import { HttpError, loginTarget, sdk, session, SessionWatch, SignedOutError } from "../src/sdk";
import { errorText, message } from "../src/util";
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
  answerWith([200, "{}"], [401, GATE_401], [401, '{"detail":"Unauthorized"}'], [401, GATE_401], [200, '{"user_id":"u"}']);
  const seen: (string | null)[] = [];
  const off = session.onChange((value) => seen.push(value));

  // The page has shown something: from here on it stays.
  await sdk.fetchJSON("/api/sessions");
  const refused = await sdk.fetchJSON("/api/sessions/abc/messages").catch((e) => e);
  assert.ok(refused instanceof SignedOutError);
  assert.equal(refused.status, 401);
  assert.equal(session.signedOut, `${ORIGIN}/login?next=%2Ftalaria`);

  // A 401 that is this one call's answer: not a sign-out, and shown as before.
  const denied = await sdk.fetchJSON("/api/env").catch((e) => e);
  assert.ok(denied instanceof HttpError && !(denied instanceof SignedOutError));
  assert.equal(errorText(denied), "Unauthorized");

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
  // Code that reads the status or the raw message still can.
  assert.equal(refused.status, 401);
  assert.match(refused.message, /^401: /);
});

test("the session check asks who is signed in, and a failure of its own is not an error", async () => {
  const asked = answerWith([200, '{"user_id":"u"}']);
  await sdk.checkSession();
  assert.deepEqual(asked, ["/api/auth/me"]);
  globalThis.fetch = (async () => {
    throw new TypeError("network");
  }) as typeof fetch;
  await sdk.checkSession();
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

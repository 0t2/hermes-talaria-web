import { test } from "node:test";
import assert from "node:assert/strict";
import { loginTarget, SessionWatch } from "../src/sdk";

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

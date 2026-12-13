import { test } from "node:test";
import assert from "node:assert/strict";
import { canAnswer, credentialRequest, loginParams, loginSecret, siteOrigin, websiteLogins } from "../src/credentials";
import { withCredential } from "../src/noticeList";

test("vault.add is bound to a named profile and HTTPS origin, server replies use the smaller schema", () => {
  for (const input of ["", "http://a.com", "https://a.com@evil.com", "https://x/y", "https://a.com?x", "https://a.com\\evil"]) {
    assert.equal(siteOrigin(input), null);
  }
  assert.throws(() => loginParams("", "https://a.com", "a", "x"));
  const data = loginParams("work", "https://EXAMPLE.invalid/", " user@test.invalid ", " x ");
  assert.equal(data.profile, "work");
  assert.equal(data.origin, "https://example.invalid");
  assert.equal(data.secret.identifier_type, "email");
  assert.equal(loginParams("work", data.origin, "+123", "a").secret.identifier_type, "phone");
  assert.deepEqual(loginSecret(" bob ", " x "), { identifier: "bob", password: " x " });
  assert.deepEqual(websiteLogins([{...data, id: "id" }, {kind:"payment", id:"card"}]),
    [{id:"id", origin:data.origin, label:"example.invalid"}]);
});

test("credentials are only answered on the owning live session with the same request", () => {
  const req = { method: "vault.code", params: {session_id: "a"}, id: "r" };
  assert.ok(credentialRequest(req.method));
  assert.ok(canAnswer(req, "a", [req]));
  assert.ok(!canAnswer(req, "b", [req]));
  assert.ok(!canAnswer(req, "a", [{...req}]));
  assert.ok(!canAnswer(req, null, [req]));
});

test("a live credential replaces stale bot and chat notices only for its owner", () => {
  const row = { kind: "reply" as const, where: "chat" as const, id: "one", title: "title", profile: "writer" };
  const other = {...row, profile:"other"};
  const items = withCredential([row, {...row, where:"bot",id:"writer"}, other], {id:"one", bot:"writer", profile:"writer"});
  assert.equal(items.length, 2);
  assert.equal(items[0].kind, "ask");
  assert.equal(items[0].where, "bot");
  assert.deepEqual(items[1], other);
});

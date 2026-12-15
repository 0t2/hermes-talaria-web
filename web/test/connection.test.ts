import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { connectionState, installLink } from "../src/connection";
import { LANGUAGES } from "../src/languages";

test("sign-in takes priority and creation waits for both the API and socket", () => {
  assert.equal(connectionState("connecting", false, null), "starting");
  assert.equal(connectionState("reconnecting", false, null), "socket");
  assert.equal(connectionState("reconnecting", true, null), "offline");
  assert.equal(connectionState("open", true, null), "offline");
  assert.equal(connectionState("open", false, null), "ready");
  assert.equal(connectionState("reconnecting", true, "/login"), "signedOut");
});

test("every language links to the proxy step in its own README", () => {
  for (const { code } of LANGUAGES) {
    const link = new URL(installLink(code));
    const path = code === "en" ? "README.md" : `docs/README.${code}.md`;
    assert.equal(link.pathname, `/0t2/hermes-talaria-web/blob/main/${path}`);
    assert.ok(readFileSync(`../${path}`, "utf8").includes(`<a name="${link.hash.slice(1)}"></a>`));
  }
});

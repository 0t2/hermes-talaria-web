import { test } from "node:test";
import assert from "node:assert/strict";
import { envCommand } from "../src/commands";

test("local /env accepts a name only, including during a turn", () => {
  assert.equal(envCommand(" /ENV webclaw_api_key "), "WEBCLAW_API_KEY");
  for (const line of ["/env", "/env KEY=sample", "/env KEY sample", "/env=sample", "/env KEY\nmore"]) {
    assert.equal(envCommand(line), "");
  }
  for (const line of ["/environment", "explain /env", "//env", "hello"]) assert.equal(envCommand(line), null);
});

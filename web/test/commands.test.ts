import { test } from "node:test";
import assert from "node:assert/strict";
import { replyCommand, typedCommand, matchCommands, parseCatalog, routeCommand } from "../src/commands";

const catalog = parseCatalog({
  categories: [{ pairs: [["/model", "Pick a model"], ["/new", "New chat"], ["/compress", "Shrink"], ["/browser", "Open a window"]] }],
  pairs: [["/Deploy", "Ship it"], ["/model", "again"], ["/review", "Look it over"], ["/modern", "A skill"], ["/remodel", "Another"]],
  commands: { "/browser": { desktop: {} } },
  skills: { "/deploy": { usage: 2 }, "/review": { usage: 9 }, "/modern": {} },
  canon: { "/m": "/model", "/halt": "/stop", "/squash": "/compress", "/later": "/queue" },
});

test("a reply offers only a standalone command, respecting this gateway's catalog", () => {
  assert.equal(replyCommand("/restart", catalog), "restart");
  assert.equal(replyCommand("/restart", parseCatalog({ pairs: [["/restart", "Restart"]] })), "restart");
  assert.equal(replyCommand("/browser", catalog), "unavailable");
  for (const name of ["/model", "/compact", "/halt", "/deploy"]) assert.equal(replyCommand(name, catalog), "draft");
  for (const path of ["/tmp", "/model/info", "/restart.txt", "/model X", "//model", "/model\n/stop"]) {
    assert.equal(replyCommand(path, catalog), null);
  }
});

test("the catalogue drops what the page does itself, what needs a desktop window, and repeats", () => {
  assert.deepEqual(catalog.entries.map((e) => e.name), ["/model", "/compress", "/Deploy", "/review", "/modern", "/remodel"]);
  assert.deepEqual(catalog.entries.filter((e) => e.skill).map((e) => [e.name, e.usage]), [["/Deploy", 2], ["/review", 9], ["/modern", 0]]);
  assert.deepEqual(parseCatalog(null), { entries: [], canon: {}, skills: new Set(), unavailable: new Set() });
});

test("the menu lists matches only while the draft is one slash word", () => {
  assert.deepEqual(matchCommands(catalog, "hello"), []);
  assert.deepEqual(matchCommands(catalog, "/model x"), []);
  assert.deepEqual(matchCommands(catalog, "/a/b"), []);
  assert.deepEqual(matchCommands(null, "/m"), []);
  // Names that start with the word come first; built-ins before skills, skills by use.
  assert.deepEqual(matchCommands(catalog, "/mod").map((e) => e.name), ["/model", "/modern", "/remodel"]);
  assert.deepEqual(matchCommands(catalog, "/").map((e) => e.name), ["/compress", "/model", "/remodel", "/review", "/Deploy", "/modern"]);
  assert.deepEqual(matchCommands(catalog, "/DEP").map((e) => e.name), ["/Deploy"]);
});

test("only an exact command or alias gets a badge and runs", () => {
  for (const text of ["/", "//comment", "/v1/limits： 還剩多少？", "/tmp", "/restart/log", "/mod", "/browser", "/other arg", "a /model"]) {
    assert.equal(typedCommand(text, catalog), undefined);
  }
  assert.equal(typedCommand("/review", null), undefined);
  assert.equal(typedCommand(" /M provider/model", catalog), "/model");
  assert.equal(typedCommand("/deploy /tmp/file", catalog), "/deploy");
  assert.equal(typedCommand("/steer /v1/limits", null), "/steer");
  assert.equal(typedCommand("/RESTART", null), "/restart");
});

test("typed commands are routed by their canonical name", () => {
  assert.deepEqual(routeCommand("/halt", catalog), { kind: "stop" });
  assert.deepEqual(routeCommand("/STOP now", null), { kind: "stop" });
  assert.deepEqual(routeCommand("/m", catalog), { kind: "model" });
  assert.deepEqual(routeCommand("/squash  the plan ", catalog), { kind: "compress", focus: "the plan" });
  assert.deepEqual(routeCommand("/compact", null), { kind: "compress", focus: "" });
  assert.deepEqual(routeCommand("/later ship it", catalog), { kind: "queue", text: "ship it" });
  assert.deepEqual(routeCommand("/q ship it", null), { kind: "queue", text: "ship it" });
  assert.deepEqual(routeCommand("/steer\tleft", null), { kind: "steer", text: "left" });
});

test("a command with nothing to act on, or one the page does not know, goes to the server as typed", () => {
  // /model with a name is the server's; /queue and /steer need words.
  assert.deepEqual(routeCommand("/model gpt", catalog), { kind: "server", name: "/model", arg: "gpt", line: "/model gpt", skill: false });
  assert.equal(routeCommand("/queue", null).kind, "server");
  assert.equal(routeCommand("/steer", null).kind, "server");
  assert.deepEqual(routeCommand("/review this", catalog), { kind: "server", name: "/review", arg: "this", line: "/review this", skill: true });
  assert.deepEqual(routeCommand("/unknown", null), { kind: "server", name: "/unknown", arg: "", line: "/unknown", skill: false });
});

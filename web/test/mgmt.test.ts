import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  canFilterTools,
  cancelMcpFlow,
  checkKey,
  configIssues,
  fillDays,
  hubUpdateAll,
  hubUpdates,
  forgetToolFilterRoute,
  mcpFlow,
  putToolFilter,
  readToolFilter,
  SecretRefused,
  setKey,
  startMcpSignIn,
  submitSignIn,
  testMcp,
  toolFilterChange,
  toolOn,
  toolPattern,
  type UsageDay,
} from "../src/mgmt";
import { HttpError } from "../src/sdk";

const realFetch = globalThis.fetch;
afterEach(() => void (globalThis.fetch = realFetch));

test("MCP Test requests a fresh probe and accepts a tools-only response", async () => {
  const reply = { ok: true, tools: [{ name: "search" }] };
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    assert.equal(url, "/api/mcp/servers/local%20search/test?profile=kai&refresh=true");
    assert.equal(init?.method, "POST");
    return Response.json(reply);
  }) as typeof fetch;
  assert.deepEqual(await testMcp("kai", "local search"), reply);
});

test("an MCP sign-in is followed and given up under the profile it was started for", async () => {
  const seen: { url: string; method: string }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    seen.push({ url, method: init?.method ?? "GET" });
    return Response.json({ flow_id: "f 1", status: "authorization_required" });
  }) as typeof fetch;
  await startMcpSignIn("kai", "git");
  await mcpFlow("kai", "f 1");
  await cancelMcpFlow("kai", "f 1");
  // Hermes 1.0.0 looks under its own profile when none is named, and finds no flow there.
  assert.deepEqual(seen, [
    { url: "/api/mcp/servers/git/auth?profile=kai", method: "POST" },
    { url: "/api/mcp/oauth/flows/f%201?profile=kai", method: "GET" },
    { url: "/api/mcp/oauth/flows/f%201?profile=kai", method: "DELETE" },
  ]);
});

/** Every call is answered with this status, the request's own body echoed back as a server would. */
function answer(status: number) {
  const seen: { url: string; body: string }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const body = String(init?.body ?? "");
    seen.push({ url, body });
    return new Response(JSON.stringify({ detail: [{ msg: "value is not valid", input: JSON.parse(body || "{}") }] }), { status });
  }) as typeof fetch;
  return seen;
}

test("a key the server refuses as malformed never comes back in the error", async () => {
  const seen = answer(422);
  for (const call of [() => setKey("kai", "OPENAI_API_KEY", "sk-very-secret"), () => checkKey("OPENAI_API_KEY", "sk-very-secret")]) {
    const error = await call().then(
      () => null,
      (e: unknown) => e,
    );
    assert.ok(error instanceof SecretRefused);
    assert.doesNotMatch(String((error as Error).message) + JSON.stringify(error), /sk-very-secret/);
  }
  assert.equal(seen[0].url, "/api/env?profile=kai");
  assert.match(seen[0].body, /sk-very-secret/);
});

test("another failure of a call that carries a key keeps just the status and request", async () => {
  answer(500);
  const error = await setKey("kai", "OPENAI_API_KEY", "sk-very-secret").catch((e: unknown) => e);
  assert.ok(error instanceof HttpError);
  assert.ok(!(error instanceof SecretRefused));
  assert.equal((error as HttpError).status, 500);
  assert.doesNotMatch(String(error) + JSON.stringify(error), /sk-very-secret/);
});

test("a sign-in code is never echoed, whatever the failure", async () => {
  answer(500);
  const error = await submitSignIn("kai", "openai", "s1", "code-very-secret").catch((e: unknown) => e);
  assert.ok(error instanceof SecretRefused);
  assert.doesNotMatch(String((error as Error).message), /code-very-secret/);
});

const day = (name: string, input: number): UsageDay => ({ day: name, input_tokens: input, output_tokens: 1, sessions: 1, api_calls: 1 });
const TODAY = new Date(2026, 2, 2, 15, 30);

test("days without use are drawn as empty days, oldest first", () => {
  const filled = fillDays([day("2026-03-02", 5), day("2026-02-27", 7)], 5, TODAY);
  assert.deepEqual(filled.map((d) => d.day), ["2026-02-25", "2026-02-26", "2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02"]);
  assert.deepEqual(filled.map((d) => d.input_tokens), [0, 0, 7, 0, 0, 5]);
  assert.deepEqual(filled[0], { day: "2026-02-25", input_tokens: 0, output_tokens: 0, sessions: 0, api_calls: 0 });
});

test("a chat on the partial first day of Hermes's window still gets a bar per day", () => {
  // Hermes counts 5 × 24 hours back from now, so its answer can start on the 5th day back.
  const filled = fillDays([day("2026-02-25", 3), day("2026-03-02", 5)], 5, TODAY);
  assert.deepEqual(filled.map((d) => d.day), ["2026-02-25", "2026-02-26", "2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02"]);
  assert.deepEqual(filled.map((d) => d.input_tokens), [3, 0, 0, 0, 0, 5]);
});

test("no rows stay no rows, and rows outside this calendar are kept as they came", () => {
  assert.deepEqual(fillDays([], 7, TODAY), []);
  // A server a day ahead: dropping its newest day would hide today's use.
  const ahead = [day("2026-03-02", 5), day("2026-03-03", 9)];
  assert.deepEqual(fillDays(ahead, 7, TODAY), ahead);
});

test("a server's tool filter is read as Hermes applies it", () => {
  assert.equal(readToolFilter(null), null);
  assert.equal(readToolFilter({ exclude: [] }), null);
  assert.equal(readToolFilter({ resources: false }), null);
  assert.deepEqual(readToolFilter({ include: ["a"], exclude: ["b"] }), { include: ["a"] });
  assert.deepEqual(readToolFilter({ include: [] }), { include: [] });
  assert.deepEqual(readToolFilter({ exclude: "b", prompts: false }), { exclude: ["b"] });
});

test("tools are on or off by exact name or glob, and a glob locks its tools", () => {
  const exclude = { exclude: ["delete_*", "drop"] };
  assert.equal(toolOn(null, "x"), true);
  assert.equal(toolOn(exclude, "search"), true);
  assert.equal(toolOn(exclude, "drop"), false);
  assert.equal(toolOn(exclude, "delete_repo"), false);
  assert.equal(toolPattern(exclude, "delete_repo"), "delete_*");
  assert.equal(toolPattern(exclude, "drop"), undefined);
  const include = { include: ["get_?", "list[ab]", "read.me"] };
  assert.equal(toolOn(include, "get_x"), true);
  assert.equal(toolOn(include, "get_xy"), false);
  assert.equal(toolOn(include, "lista"), true);
  assert.equal(toolOn(include, "listc"), false);
  assert.equal(toolOn(include, "readxme"), false);
  assert.equal(toolOn({ include: ["x[!a]"] }, "xb"), true);
  assert.equal(toolOn({ include: ["x[!a]"] }, "xa"), false);
  assert.equal(toolOn({ include: [] }, "anything"), false);
});

test("a switch edits the exclude list, or the include list when the server has one", () => {
  assert.deepEqual(toolFilterChange(null, "drop", false), { exclude: ["drop"] });
  assert.deepEqual(toolFilterChange({ exclude: ["drop", "x"] }, "drop", true), { exclude: ["x"] });
  // Hermes reads an empty exclude list as no filter.
  assert.deepEqual(toolFilterChange({ exclude: ["drop"] }, "drop", true), { exclude: [] });
  assert.deepEqual(toolFilterChange({ include: ["a", "b"] }, "a", false), { include: ["b"] });
  assert.deepEqual(toolFilterChange({ include: ["a"] }, "c", true), { include: ["a", "c"] });
  assert.deepEqual(toolFilterChange({ include: ["a"] }, "a", false), { include: [] });
});

test("a tool filter is saved under the bot it belongs to", async () => {
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    assert.equal(url, "/api/mcp/servers/git/tools?profile=kai");
    assert.equal(init?.method, "PUT");
    assert.deepEqual(JSON.parse(String(init?.body)), { exclude: ["push"], profile: "kai" });
    return Response.json({ ok: true, name: "git", tools: { exclude: ["push"] } });
  }) as typeof fetch;
  assert.deepEqual((await putToolFilter("kai", "git", { exclude: ["push"] })).tools, { exclude: ["push"] });
});

/** Answers every call with `status`, counting them. */
function routeAnswers(status: number) {
  const calls: { url: string; body: string }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, body: String(init?.body) });
    return new Response(JSON.stringify({ detail: "x" }), { status });
  }) as typeof fetch;
  return calls;
}

test("the tool filter route is found by a body it refuses, and the answer is kept", async () => {
  forgetToolFilterRoute();
  const calls = routeAnswers(422);
  assert.equal(await canFilterTools(), true);
  assert.equal(await canFilterTools(), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/api/mcp/servers/_/tools");
  assert.deepEqual(JSON.parse(calls[0].body), { include: "" });
});

test("a Hermes without the route (405 or 404) shows no switches, and is asked once", async () => {
  for (const status of [405, 404]) {
    forgetToolFilterRoute();
    const calls = routeAnswers(status);
    assert.equal(await canFilterTools(), false);
    assert.equal(await canFilterTools(), false);
    assert.equal(calls.length, 1);
  }
});

test("any other answer hides the switches this time and asks again next time", async () => {
  forgetToolFilterRoute();
  const calls = routeAnswers(502);
  assert.equal(await canFilterTools(), false);
  assert.equal(await canFilterTools(), false);
  assert.equal(calls.length, 2);
  forgetToolFilterRoute();
});

test("config warnings are none when the route is missing or the config cannot be read", async () => {
  for (const status of [404, 503]) {
    routeAnswers(status);
    assert.deepEqual(await configIssues("kai"), []);
  }
  globalThis.fetch = (async (url: string) => {
    assert.equal(url, "/api/config/issues?profile=kai");
    return Response.json({ issues: [{ severity: "warning", message: "Unknown timezone", hint: "Use an IANA name" }] });
  }) as typeof fetch;
  assert.deepEqual(await configIssues("kai"), [{ severity: "warning", message: "Unknown timezone", hint: "Use an IANA name" }]);
});

test("skill updates are asked for and run under the bot's profile, all at once", async () => {
  const seen: { url: string; method: string; body?: string }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    seen.push({ url, method: init?.method ?? "GET", body: init?.body as string | undefined });
    if (url.startsWith("/api/skills/hub/updates")) {
      return Response.json({ updates: [{ name: "one-three-one-rule", identifier: "official/communication/one-three-one-rule", source: "official" }, { name: "", identifier: "x", source: "" }] });
    }
    return Response.json({ ok: true, pid: 7, name: "skills-update" });
  }) as typeof fetch;
  assert.deepEqual(await hubUpdates("kai"), [{ name: "one-three-one-rule", identifier: "official/communication/one-three-one-rule", source: "official" }]);
  assert.equal((await hubUpdateAll("kai")).name, "skills-update");
  assert.deepEqual(seen, [
    { url: "/api/skills/hub/updates?profile=kai", method: "GET", body: undefined },
    // The route takes no skill name: `hermes skills update` for the whole profile.
    { url: "/api/skills/hub/update?profile=kai", method: "POST", body: JSON.stringify({ profile: "kai" }) },
  ]);
});

test("a failed update check reports just its route and status", async () => {
  globalThis.fetch = (async () => Response.json({ detail: "Update check failed: timed out" }, { status: 502 })) as typeof fetch;
  await assert.rejects(hubUpdates("kai"), { message: "HTTP 502 GET /api/skills/hub/updates" });
});

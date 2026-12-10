import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { cancelMcpFlow, checkKey, fillDays, mcpFlow, SecretRefused, setKey, startMcpSignIn, submitSignIn, testMcp, type UsageDay } from "../src/mgmt";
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

test("any other failure of a call that carries a key is passed on as it is", async () => {
  answer(500);
  const error = await setKey("kai", "OPENAI_API_KEY", "sk-very-secret").catch((e: unknown) => e);
  assert.ok(error instanceof HttpError);
  assert.ok(!(error instanceof SecretRefused));
  assert.equal((error as HttpError).status, 500);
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
  assert.deepEqual(filled.map((d) => d.day), ["2026-02-26", "2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02"]);
  assert.deepEqual(filled.map((d) => d.input_tokens), [0, 7, 0, 0, 5]);
  assert.deepEqual(filled[0], { day: "2026-02-26", input_tokens: 0, output_tokens: 0, sessions: 0, api_calls: 0 });
});

test("no rows stay no rows, and rows outside this calendar are kept as they came", () => {
  assert.deepEqual(fillDays([], 7, TODAY), []);
  // A server a day ahead: dropping its newest day would hide today's use.
  const ahead = [day("2026-03-02", 5), day("2026-03-03", 9)];
  assert.deepEqual(fillDays(ahead, 7, TODAY), ahead);
});

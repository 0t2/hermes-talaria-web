import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  backendIsLocal,
  renameAnswer,
  renameByRoute,
  renameInPlace,
  renamePlan,
  renameRouteMissing,
  renameSupport,
} from "../src/ops";

const realFetch = globalThis.fetch;
afterEach(() => void (globalThis.fetch = realFetch));

test("the host's own terminal is an unset, empty or \"local\" backend, as Hermes reads it", () => {
  for (const value of [undefined, null, "", "local", " Local ", "LOCAL"]) assert.equal(backendIsLocal(value), true, String(value));
  for (const value of ["ssh", "docker", "modal", "  ", "locals"]) assert.equal(backendIsLocal(value), false, String(value));
});

test("the route is used only where Hermes announces it, for a bot whose terminal is the host", () => {
  assert.equal(renameByRoute({ announced: true, local: true }, false), true);
  assert.equal(renameByRoute({ announced: true, local: false }, false), false);
  assert.equal(renameByRoute({ announced: true, local: null }, false), false);
  assert.equal(renameByRoute({ announced: false, local: true }, false), false);
  assert.equal(renameByRoute(null, false), false);
  // It answered once as a Hermes without it: not asked again.
  assert.equal(renameByRoute({ announced: true, local: true }, true), false);
});

test("without the route a file is carried, and a folder or a link is not renamed", () => {
  const file = { is_directory: false };
  const folder = { is_directory: true };
  assert.equal(renamePlan(file, false, true), "route");
  assert.equal(renamePlan(folder, false, true), "route");
  assert.equal(renamePlan(file, true, true), "route");
  assert.equal(renamePlan(file, false, false), "carry");
  assert.equal(renamePlan(folder, false, false), "none");
  assert.equal(renamePlan(file, true, false), "none");
  assert.equal(renamePlan(folder, true, false), "none");
});

test("Hermes's answers to a rename: done, no route, not here, or refused", () => {
  assert.deepEqual(renameAnswer(200, { ok: true, path: "/w/b.txt" }), { kind: "done" });
  // Hermes 0.23.6: its page catch-all serves GET only.
  assert.deepEqual(renameAnswer(405, { detail: "Method Not Allowed" }), { kind: "missing" });
  assert.deepEqual(renameAnswer(404, { detail: "Not Found" }), { kind: "missing" });
  assert.deepEqual(renameAnswer(404, { detail: "No such API endpoint: /api/fs/rename" }), { kind: "missing" });
  // The route's own 404 names what is missing.
  assert.deepEqual(renameAnswer(404, { detail: "Path not found" }), { kind: "refused" });
  assert.deepEqual(renameAnswer(501, { code: "rename_backend_unsupported", detail: "x" }), { kind: "unsupported" });
  assert.deepEqual(renameAnswer(501, { code: "atomic_rename_unsupported", detail: "x" }), { kind: "unsupported" });
  assert.equal(renameAnswer(501, { detail: "SSH rename requires Python 3" }).kind, "refused");
  // A name already there is never replaced.
  assert.deepEqual(renameAnswer(409, { detail: "Path already exists" }), { kind: "taken" });
  assert.deepEqual(renameAnswer(409, { detail: "database is open" }), { kind: "refused" });
  assert.deepEqual(renameAnswer(403, null), { kind: "refused" });
});

test("a rename sends the path and the bare name for the bot, and remembers a missing route", async () => {
  const sent: { url: string; method?: string; body: unknown }[] = [];
  let status = 200;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    sent.push({ url, method: init?.method, body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify(status === 200 ? { ok: true, path: "/w/new" } : { detail: "Method Not Allowed" }), { status });
  }) as typeof fetch;
  assert.deepEqual(await renameInPlace("/w/old", "new", "kai"), { kind: "done" });
  assert.deepEqual(sent, [{ url: "/api/fs/rename?profile=kai", method: "POST", body: { path: "/w/old", name: "new" } }]);
  assert.equal(renameRouteMissing(), false);
  status = 405;
  assert.deepEqual(await renameInPlace("/w/old", "new", null), { kind: "missing" });
  assert.equal(sent[1].url, "/api/fs/rename");
  assert.equal(renameRouteMissing(), true);
});

test("a rename rejection carries no server text, and a taken name still has its own outcome", async () => {
  globalThis.fetch = async () => Response.json({ detail: "private" }, { status: 403 });
  await assert.rejects(renameInPlace("/w/old", "new"), { message: "HTTP 403 POST /api/fs/rename" });
  globalThis.fetch = async () => Response.json({ detail: "Path already exists" }, { status: 409 });
  const taken = await renameInPlace("/w/old", "new");
  assert.equal(taken.kind, "taken");
});

test("what to offer comes from /api/status and the bot's terminal.backend", async () => {
  let status: Record<string, unknown> = { fs_rename: true };
  let config: Record<string, unknown> | null = { terminal: { backend: "local" } };
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => {
    asked.push(url);
    if (url.startsWith("/api/status")) return new Response(JSON.stringify(status));
    if (config === null) return new Response("{}", { status: 500 });
    return new Response(JSON.stringify(config));
  }) as typeof fetch;
  assert.deepEqual(await renameSupport("kai"), { announced: true, local: true });
  assert.deepEqual(asked.sort(), ["/api/config?profile=kai", "/api/status?profile=kai"]);
  config = { terminal: {} };
  assert.deepEqual(await renameSupport("kai"), { announced: true, local: true });
  config = { terminal: { backend: "ssh" } };
  assert.deepEqual(await renameSupport("kai"), { announced: true, local: false });
  config = null;
  assert.deepEqual(await renameSupport("kai"), { announced: true, local: null });
  // Hermes 0.23.6 says nothing of it.
  status = { version: "0.23.6" };
  config = { terminal: { backend: "local" } };
  assert.deepEqual(await renameSupport(), { announced: false, local: true });
});

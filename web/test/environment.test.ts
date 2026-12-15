import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { envNames, saveEnvVariable, deleteEnvVariable, normalizeEnvName, SecretRefused, validEnvName, validEnvValue } from "../src/mgmt";

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });

const key = "EXAMPLE_TOKEN_2";
const value = "  fixture=a+B  ";
const add = (signal = new AbortController().signal) => saveEnvVariable("work-a", key, value, signal, "add", () => false);

test("typed and pasted names use uppercase ASCII and replace whitespace without hiding invalid characters", () => {
  assert.equal(normalizeEnvName("my api Key_2"), "MY_API_KEY_2");
  assert.equal(normalizeEnvName("foo\tbar\r\nbaz　TOKEN"), "FOO_BAR_BAZ_TOKEN");
  assert.equal(normalizeEnvName("my-key"), "MY-KEY");
  assert.equal(validEnvName("my_key"), false);
  assert.equal(validEnvName(normalizeEnvName("my key")), true);
  assert.equal(validEnvName(normalizeEnvName("1st key")), false);
});

test("a new variable preserves value case and spaces and targets one profile without provider setup", async () => {
  const seen: [unknown, RequestInit | undefined][] = [];
  globalThis.fetch = async (url, init) => {
    seen.push([url, init]);
    return Response.json(init?.method === "PUT" ? { ok: true, key } : { [key]: { is_set: false } });
  };
  assert.equal(await add(), "saved");
  assert.deepEqual(seen.map(([url]) => url), ["/api/env?profile=work-a", "/api/env?profile=work-a"]);
  assert.equal(seen[0][1]?.cache, "no-store");
  assert.equal(seen[1][1]?.method, "PUT");
  assert.deepEqual(JSON.parse(String(seen[1][1]?.body)), { key, value, profile: "work-a" });
});

test("existing keys, including blank custom values, require confirmation before overwriting", async () => {
  for (const row of [{ is_set: true }, { is_set: false, custom: true }]) {
    let calls = 0;
    globalThis.fetch = async () => { calls++; return Response.json({ [key]: row }); };
    assert.equal(await add(), "cancelled");
    assert.equal(calls, 1);
  }
});

test("closing a profile during the name check stops the write", async () => {
  const controller = new AbortController();
  let calls = 0;
  globalThis.fetch = async () => { calls++; controller.abort(); return Response.json({}); };
  await assert.rejects(add(controller.signal), SecretRefused);
  assert.equal(calls, 1);
});

test("invalid input never reaches Hermes", async () => {
  for (const name of ["", "A=B", "1KEY", "bad-name", "X Y", "A\nB"]) assert.equal(validEnvName(name), false);
  for (const text of ["", "a\rb", "a\nb", "a\0b", "***", "«redacted:xxx»"]) assert.equal(validEnvValue(text), false);
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({}); };
  for (const args of [["", key, value], ["work", "1", value], ["work", "lower", value], ["work", key, "a\nb"]]) {
    await assert.rejects(saveEnvVariable(args[0], args[1], args[2], new AbortController().signal, "add", () => true), SecretRefused);
  }
  assert.equal(calls, 0);
});

test("a refused write or invalid receipt never exposes the value or reports success", async () => {
  for (const status of [400, 422, 500, 200]) {
    globalThis.fetch = async (_, init) => init?.method === "PUT"
      ? Response.json({ ok: true, key: "different", detail: value }, { status }) : Response.json({});
    await assert.rejects(add(), (e: Error) => e instanceof SecretRefused && !String(e).includes("fixture"));
  }
});

test("the list drops unconfigured variables and all server previews", async () => {
  globalThis.fetch = async () => Response.json({
    unused: { is_set: false }, EMPTY: { is_set: false, custom: true },
    LegacyKey: { is_set: true, redacted_value: "preview" }, "not valid": { is_set: true },
  });
  assert.deepEqual(await envNames("work-a", new AbortController().signal), ["EMPTY", "LegacyKey"]);
});

test("overwrites and explicit edits confirm exactly once before writing to the original name", async () => {
  for (const mode of ["add", "edit"] as const) {
    const name = mode === "add" ? key : "LegacyKey";
    const steps: string[] = [];
    globalThis.fetch = async (_, init) => {
      if (init?.method !== "PUT") {
        steps.push("check");
        return Response.json({ [name]: { is_set: true } });
      }
      steps.push("write");
      assert.deepEqual(JSON.parse(String(init.body)), { key: name, profile: "work-a", value });
      return Response.json({ ok: true, key: name });
    };
    const result = await saveEnvVariable("work-a", name, value, new AbortController().signal, mode, () => {
      steps.push("confirm");
      return true;
    });
    assert.equal(result, "saved");
    assert.deepEqual(steps, ["check", "confirm", "write"]);
  }
});

test("a stale edit cannot recreate a removed variable", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({}); };
  await assert.rejects(saveEnvVariable("work-a", key, value, new AbortController().signal, "edit", () => true), SecretRefused);
  assert.equal(calls, 1);
});

test("delete pins the profile in both query and JSON and sends no value", async () => {
  globalThis.fetch = async (url, init) => {
    assert.equal(url, "/api/env?profile=work-a");
    assert.equal(init?.method, "DELETE");
    assert.deepEqual(JSON.parse(String(init?.body)), { key: "LegacyKey", profile: "work-a" });
    return Response.json({ ok: true, removed: true, key: "LegacyKey" });
  };
  await deleteEnvVariable("work-a", "LegacyKey");
  for (const reply of [{ ok: true, removed: false }, { ok: false }, { ok: true, key: "other" }]) {
    globalThis.fetch = async () => Response.json(reply);
    await assert.rejects(deleteEnvVariable("work-a", key), SecretRefused);
  }
});

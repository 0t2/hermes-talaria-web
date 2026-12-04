import { test } from "node:test";
import assert from "node:assert/strict";

// groups.ts pulls in the gateway, which listens on `window` and `document` when it loads: give it
// something to call.
for (const target of [globalThis, (globalThis as { document?: object }).document] as Record<string, unknown>[]) {
  target.addEventListener ??= () => {};
  target.removeEventListener ??= () => {};
}
const { sha256, storedUserEventId } = await import("../src/groups");

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

test("the hand-written SHA-256 matches crypto.subtle", async () => {
  // Around the 55/56/64-byte padding edges, multi-block, non-ASCII, and a real event id.
  const inputs = ["", "abc", "a".repeat(55), "a".repeat(56), "a".repeat(64), "b".repeat(1000), "héllo wörld ✓ 🎉", crypto.randomUUID()];
  for (const input of inputs) {
    const bytes = new TextEncoder().encode(input);
    const expected = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
    assert.equal(hex(sha256(bytes)), expected, JSON.stringify(input));
  }
  assert.equal(hex(sha256(new TextEncoder().encode("abc"))), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("stored user event ids are the same with or without crypto.subtle", async () => {
  const id = crypto.randomUUID();
  const withSubtle = await storedUserEventId(id);
  const saved = Object.getOwnPropertyDescriptor(globalThis, "crypto")!;
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: { getRandomValues: crypto.getRandomValues.bind(crypto) } });
  try {
    assert.equal(await storedUserEventId(id), withSubtle);
  } finally {
    Object.defineProperty(globalThis, "crypto", saved);
  }
  assert.match(withSubtle, /^user:[0-9a-f]{64}$/);
});

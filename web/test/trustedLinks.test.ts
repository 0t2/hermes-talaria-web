import { test } from "node:test";
import assert from "node:assert/strict";
import { chatLink, linkAction, setTrusted, trustableHost, trustedDomains } from "../src/trustedLinks";

test("chat links are web-only and private addresses stay blocked", () => {
  for (const href of ["javascript:void(0)", "file:///tmp/a", "/relative", "://bad"]) {
    assert.equal(chatLink(href), null);
  }
  for (const host of ["localhost.", "127.0.0.1", "192.168.1.2", "100.64.1.2", "[::1]", "dev.local"]) {
    const url = chatLink("https://" + host)!;
    assert.equal(linkAction(url), "block");
    assert.equal(trustableHost(url), null);
  }
});

test("trust stores only the exact HTTPS host and port and can be removed", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let stored: string | null = null;
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: () => stored,
    setItem: (_key: string, value: string) => { stored = value; },
    removeItem: () => { stored = null; },
  } });
  try {
    const first = chatLink("https://Docs.example.org:443/issue?private=1#item")!;
    assert.equal(linkAction(first), "ask");
    setTrusted(trustableHost(first)!, true);
    assert.deepEqual(trustedDomains(), ["docs.example.org"]);
    assert.equal(linkAction(chatLink("https://docs.example.org/another")!), "open");
    for (const href of ["http://docs.example.org", "https://docs.example.org:8443", "https://sub.docs.example.org",
      "https://docs.example.org.other.test", "https://name:pw@docs.example.org", "https://docs.example.org@elsewhere.test"]) {
      assert.equal(linkAction(chatLink(href)!), "ask", href);
    }
    setTrusted("docs.example.org", false);
    assert.equal(linkAction(first), "ask");
    stored = "{";
    assert.equal(linkAction(first), "ask");
    Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw Error("blocked"); } });
    setTrusted("docs.example.org", true);
    assert.equal(linkAction(first), "ask");
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

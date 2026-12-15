import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { inboxSkillUrl } from "../src/inboxSkill";
import { validEnvValue } from "../src/mgmt";
import { parseKey, rowFor, decrypt, prepareChoice } from "../src/extras/inbox";

test("the inbox code ships separately and the main bundle names its exact build", () => {
  const app = readFileSync("../site/app.js", "utf8");
  const inbox = readFileSync("../site/inbox/inbox.js", "utf8");
  const stamp = createHash("sha256").update("inbox.js\0").update(inbox).update("\0").digest("hex").slice(0, 12);
  assert.ok(app.includes("inbox/inbox.js") && app.includes(`"${stamp}"`));
  assert.ok(inbox.includes("Talaria-Inbox-v1"));
  assert.ok(!app.includes("Talaria-Inbox-v1"));
});

const code = "talaria1.AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8";
const sample = "eyJhbGciOiJkaXIiLCJlbmMiOiJBMjU2R0NNIiwia2lkIjoiNjMwZGNkMjk2NmM0MzM2NjkxMTI1NDQ4In0..BwcHBwcHBwcHBwcH.dEjDJB8t7cb2rSOwuGfAq5Fwrxrpg6MjzItuyjTuAisXdN1c6CTWqCDOkc3yJ-kWi2WDeeWRLD-t2NHPVYizwGiVwAK5-BrxfOsHcNahPPirVjFFlJQ_RppfS3wcQn__7LWtSWPr8SryIKYEvOKCON9d6xQXYUYKiteOvw.qvxPqAQzSj0JTDnFQcwkaw";
const name = "630dcd2966c4336691125448.2000086400.00000000-0000-4000-8000-000000000001.jwe";

test("Swift compact JWE opens only on its device, with its authenticated id and expiry", async () => {
  const device = await parseKey(code);
  assert.equal(device.key.extractable, false);
  assert.equal(device.id, "630dcd2966c4336691125448");
  const row = rowFor("/here", device.id, name)!;
  const letter = await decrypt(device, row, sample);
  assert.equal(letter.text, "你好\n");
  assert.equal(letter.once, true);
  assert.equal(letter.title, "Demo");
  await assert.rejects(decrypt(device, { ...row, exp: row.exp + 1 }, sample));
  await assert.rejects(decrypt(device, { ...row, id: "renamed" }, sample));
  await assert.rejects(decrypt(device, row, sample.slice(0, -3) + "AAA"));
  await assert.rejects(decrypt(await parseKey(code.replace("AAE", "BAE")), row, sample));
  await assert.rejects(parseKey("talaria1.secret"));
  assert.equal(rowFor("/here", device.id, "../" + name), null);
  assert.equal(rowFor("/here", "other", name), null);
});

test("binary payloads stay binary and invalid payload shapes are rejected", async () => {
  const device = await parseKey(code);
  const row = rowFor("/here", device.id, name)!;
  const header = sample.split(".")[0];
  const key = await crypto.subtle.importKey("raw", Uint8Array.from({ length: 32 }, (_, i) => i), "AES-GCM", false, ["encrypt"]);
  async function seal(fields: object) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const message = JSON.stringify({ id: row.id, exp: row.exp, iat: row.exp - 600, once: false, title: "test", ...fields });
    const body = Buffer.from(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: Buffer.from(header) }, key, Buffer.from(message)));
    return [header, "", Buffer.from(iv), body.subarray(0, -16), body.subarray(-16)]
      .map(x => typeof x === "string" ? x : x.toString("base64url")).join(".");
  }
  const binary = await decrypt(device, row, await seal({ file: "AP8=" }));
  assert.equal(binary.file, "AP8=");
  assert.equal(binary.text, undefined);
  for (const fields of [{}, { text: "" }, { file: "" }, { text: 42, file: "AP8=" }, { text: "a", file: "AP8=" }]) {
    await assert.rejects(decrypt(device, row, await seal(fields)));
  }
});


test("the inbox setup draft links to a fixed revision of the Talaria CLI skill", () => {
  const url = new URL(inboxSkillUrl);
  assert.equal(url.origin, "https://raw.githubusercontent.com");
  assert.match(url.pathname, /^\/0t2\/talaria-cli\/[0-9a-f]{40}\/skills\/talaria-private-inbox\/SKILL\.md$/);
  assert.equal(url.search + url.hash, "");
});

test("picking never consumes unusable, cancelled or expired one-time messages", async () => {
  const base = { title: "hidden", exp: Math.floor(Date.now() / 1000) + 60, once: true, id: "test" };
  let deletes = 0;
  const accept = async () => { deletes++; };
  for (const body of [{ file: "AP8=" }, { text: "first\nsecond" }, { text: "***" }, { text: "\n" }]) {
    assert.equal(prepareChoice({ ...base, ...body }, validEnvValue, accept).use, undefined);
  }
  const letter = { ...base, text: "  example \r\n" };
  const choice = prepareChoice(letter, validEnvValue, accept);
  assert.equal("title" in choice || "text" in choice, false);
  await assert.rejects(prepareChoice({ ...letter, exp: 1 }, validEnvValue, accept).use!());
  await assert.rejects(prepareChoice(letter, validEnvValue, async () => { throw Error(); }).use!());
  assert.equal(deletes, 0);
  assert.equal(await choice.use!(), "  example ");
  assert.equal(deletes, 1);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { parseKey, rowFor, decrypt } from "../src/extras/inbox";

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

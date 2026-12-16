import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  blueprintInitial,
  blueprintReady,
  blueprintValues,
  fieldControl,
  instantiateBlueprint,
  listBlueprints,
  optionLabel,
  type Blueprint,
  type BlueprintField,
} from "../src/blueprints";
import { setSelectedProfile } from "../src/sdk";
import de from "../src/locales/de";
import en from "../src/locales/en";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  localStorage.clear();
});

// As Hermes 0.23.6 and 1.0.0 list it (cron/blueprint_catalog.py `blueprint_catalog_entry`).
const time: BlueprintField = { name: "time", type: "time", label: "What time?", default: "08:00", options: [], optional: false, strict: true, help: "24h local time, e.g. 08:00" };
const deliver: BlueprintField = {
  name: "deliver", type: "enum", label: "Where to deliver?", default: "origin",
  options: ["origin", "local", "telegram"], optional: false, strict: false, help: "",
};
const recurrence: BlueprintField = {
  name: "recurrence", type: "weekdays", label: "Repeat on", default: "everyday",
  options: ["everyday", "weekdays", "weekends"], optional: false, strict: true, help: "",
};
const count: BlueprintField = { name: "count", type: "enum", label: "How many bullets?", default: "5", options: ["3", "5", "8"], strict: true };
const topic: BlueprintField = { name: "topic", type: "text", label: "What topic?", default: null, optional: true };
const brief: Blueprint = { key: "morning-brief", title: "Morning briefing", fields: [time, deliver, recurrence, count, topic] };

test("a template's fields start at their defaults, as text", () => {
  assert.deepEqual(blueprintInitial(brief), { time: "08:00", deliver: "origin", recurrence: "everyday", count: "5", topic: "" });
  assert.deepEqual(blueprintInitial({ key: "x", title: "X", fields: [{ name: "n", type: "enum", label: "", default: 30 }] }), { n: "30" });
  assert.deepEqual(blueprintInitial({ key: "bare", title: "Bare" }), {});
});

test("only filled fields are sent, trimmed, and only the template's own", () => {
  const values = { time: " 07:15 ", deliver: "local", recurrence: "", count: "3", topic: "  ", typo: "x" };
  assert.deepEqual(blueprintValues(brief, values), { time: "07:15", deliver: "local", count: "3" });
});

test("Create waits for every field that is not optional", () => {
  const filled = blueprintInitial(brief);
  assert.equal(blueprintReady(brief, filled), true, "an empty optional field is fine");
  assert.equal(blueprintReady(brief, { ...filled, time: " " }), false);
  assert.equal(blueprintReady({ key: "none", title: "None" }, {}), true);
});

test("a field is a list, suggestions, a time or text", () => {
  assert.equal(fieldControl(count), "select");
  assert.equal(fieldControl(recurrence), "select");
  assert.equal(fieldControl(deliver), "suggest", "deliver accepts any platform");
  assert.equal(fieldControl(time), "time");
  assert.equal(fieldControl(topic), "text");
});

test("options get words where Hermes's values are codes, and stay as written otherwise", () => {
  const platform = (id: string) => `<${id}>`;
  assert.equal(optionLabel(deliver, "origin", en, platform), "Home channel");
  assert.equal(optionLabel(deliver, "local", en, platform), "Save only");
  assert.equal(optionLabel(deliver, "telegram", en, platform), "<telegram>");
  assert.equal(optionLabel(deliver, "telegram:-100123", en, platform), "telegram:-100123");
  assert.equal(optionLabel(recurrence, "everyday", en, platform), "Every day");
  assert.equal(optionLabel(recurrence, "weekdays", de, platform), "Montag bis Freitag");
  assert.equal(optionLabel(recurrence, "fortnightly", en, platform), "fortnightly");
  assert.equal(optionLabel(count, "5", en, platform), "5");
  const day: BlueprintField = { name: "day", type: "enum", label: "Which day?", options: ["sunday", "monday"] };
  assert.equal(optionLabel(day, "sunday", en, platform, "en"), "Sunday");
  assert.equal(optionLabel(day, "monday", de, platform, "de"), "Montag");
});

test("the list and the new job target the routines profile even when another agent is the default", async () => {
  const seen: { url: string; method: string; body?: string }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    seen.push({ url, method: init?.method ?? "GET", body: init?.body as string | undefined });
    return Response.json(url.includes("instantiate") ? { id: "job1", name: "Morning briefing", profile: "kai" } : { blueprints: [brief] });
  }) as typeof fetch;
  setSelectedProfile("writer");
  assert.deepEqual(await listBlueprints("kai"), [brief]);
  const job = await instantiateBlueprint(brief, { ...blueprintInitial(brief), time: "07:00" }, "kai");
  assert.equal(job.id, "job1");
  assert.deepEqual(seen, [
    // Instantiate falls back to "default", not the gateway's own profile, so the name is always sent.
    { url: "/api/cron/blueprints?profile=kai", method: "GET", body: undefined },
    {
      url: "/api/cron/blueprints/instantiate?profile=kai",
      method: "POST",
      body: JSON.stringify({ blueprint: "morning-brief", values: { time: "07:00", deliver: "origin", recurrence: "everyday", count: "5" } }),
    },
  ]);
});

test("a field Hermes refuses never comes back in the error", async () => {
  globalThis.fetch = (async () => Response.json({ detail: "invalid time '7' — use HH:MM (24h)" }, { status: 422 })) as typeof fetch;
  await assert.rejects(instantiateBlueprint(brief, { time: "7" }, "default"), { message: "HTTP 422 POST /api/cron/blueprints/instantiate" });
});

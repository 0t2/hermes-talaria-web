import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { LANGUAGES, type Language } from "../src/languages";
import de from "../src/locales/de";
import en, { type Strings } from "../src/locales/en";
import es from "../src/locales/es";
import fr from "../src/locales/fr";
import it from "../src/locales/it";
import ja from "../src/locales/ja";
import ko from "../src/locales/ko";
import ptBR from "../src/locales/pt-BR";
import zhCN from "../src/locales/zh-CN";
import zhTW from "../src/locales/zh-TW";

// Check the tables directly. Reading t after setStrings would hide a missing translation.
const tables: Record<Language, Strings> = { en, de, es, fr, it, ja, ko, "pt-BR": ptBR, "zh-CN": zhCN, "zh-TW": zhTW };
const keys = Object.keys(en).sort() as (keyof Strings)[];

test("every language in Settings has exactly one locale file and translation table", () => {
  const codes = LANGUAGES.map(({ code }) => code).sort();
  const files = readdirSync("src/locales").filter((file) => !file.startsWith(".") && file.endsWith(".ts"));
  assert.deepEqual(files.sort(), codes.map((code) => code + ".ts"));
  assert.deepEqual(Object.keys(tables).sort(), codes);
});

test("each language has the English keys and a nonempty string for every key", (context) => {
  for (const { code } of LANGUAGES) {
    const table = tables[code];
    assert.deepEqual(Object.keys(table).sort(), keys, code);
    for (const key of keys) {
      assert.equal(typeof table[key], "string", `${code}.${key}`);
      assert.ok(table[key].trim(), `${code}.${key} is blank`);
    }
  }
  context.diagnostic(`Checked ${keys.length} keys in ${LANGUAGES.length} languages.`);
});

// Word order can change. Keep duplicate occurrences and stray braces visible in the diff.
const placeholders = (text: string) => (text.match(/\{[^{}]*\}|[{}]/g) ?? []).sort();

test("translations preserve placeholder names and counts in any order", () => {
  for (const { code } of LANGUAGES) {
    for (const key of keys) {
      assert.deepEqual(placeholders(tables[code][key]), placeholders(en[key]), `${code}.${key}`);
    }
  }
});

test("report possible unused translations without failing on indirect lookups", (context) => {
  const used = new Set<string>();
  const prefixes = new Set<string>();
  for (const path of readdirSync("src", { recursive: true, encoding: "utf8" })) {
    if (!/\.tsx?$/.test(path) || /(^|[\\/])(locales[\\/]|\._)/.test(path)) continue;
    const source = readFileSync(`src/${path}`, "utf8");
    // Include keys in lookup maps and Pick<Strings, ...>, and families such as t[`level_${level}`].
    for (const [, key] of source.matchAll(/\bt\.(\w+)/g)) used.add(key);
    for (const [, key] of source.matchAll(/["'`](\w+)["'`]/g)) used.add(key);
    for (const [, prefix] of source.matchAll(/\[`(\w+)\$\{/g)) prefixes.add(prefix);
  }
  const families = [...prefixes];
  const unused = keys.filter((key) => !used.has(key) && !families.some((prefix) => key.startsWith(prefix)));
  if (unused.length) context.diagnostic(`No direct use found for ${unused.join(", ")}. Review dynamic lookups before removing keys.`);
});

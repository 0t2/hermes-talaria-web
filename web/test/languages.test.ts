import { test } from "node:test";
import assert from "node:assert/strict";
import { browserLanguage } from "../src/languages";

test("the first browser language Talaria has wins", () => {
  assert.equal(browserLanguage(["fr-CA", "en-US"]), "fr");
  assert.equal(browserLanguage(["nl", "de-DE", "en"]), "de");
  assert.equal(browserLanguage(["ja"]), "ja");
});

test("Chinese splits by script, Portuguese is Brazilian", () => {
  assert.equal(browserLanguage(["zh-TW"]), "zh-TW");
  assert.equal(browserLanguage(["zh-HK"]), "zh-TW");
  assert.equal(browserLanguage(["zh-Hant-TW"]), "zh-TW");
  assert.equal(browserLanguage(["zh-CN"]), "zh-CN");
  assert.equal(browserLanguage(["zh-Hans"]), "zh-CN");
  assert.equal(browserLanguage(["zh"]), "zh-CN");
  assert.equal(browserLanguage(["pt-PT"]), "pt-BR");
});

test("English when nothing matches", () => {
  assert.equal(browserLanguage(["nl", "sv"]), "en");
  assert.equal(browserLanguage([]), "en");
});

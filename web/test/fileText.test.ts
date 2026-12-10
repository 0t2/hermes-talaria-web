import { test } from "node:test";
import assert from "node:assert/strict";
import { base64OfBytes, canHighlightFile, decodeText, fromEditor, languageOf, linkTarget, looksBinary, sameBytes, toEditor, totalSize } from "../src/fileText";

const bytes = (...values: number[]) => new Uint8Array(values);
const utf8 = (text: string) => new TextEncoder().encode(text);

test("text that is valid UTF-8 and read whole can be saved back unchanged", () => {
  const file = decodeText(utf8("héllo\nwörld\n"), false);
  assert.deepEqual(file, { text: "héllo\nwörld\n", binary: false, editable: true });
  // A byte-order mark stays in the text, so a save writes it back.
  const marked = decodeText(bytes(0xef, 0xbb, 0xbf, 0x61), false);
  assert.equal(marked.editable, true);
  assert.deepEqual(new TextEncoder().encode(marked.text), bytes(0xef, 0xbb, 0xbf, 0x61));
});

test("a file in another encoding is shown but never offered for editing", () => {
  // "café" in Latin-1: the é is one byte that is not UTF-8.
  const latin = decodeText(bytes(0x63, 0x61, 0x66, 0xe9, 0x0a), false);
  assert.equal(latin.editable, false);
  assert.equal(latin.binary, false);
  assert.equal(latin.text, "caf�\n");
});

test("part of a file is not editable, even cut in the middle of a character", () => {
  const cut = decodeText(utf8("日本").slice(0, 4), true);
  assert.equal(cut.editable, false);
  assert.ok(cut.text.startsWith("日"));
});

test("line endings a text box would rewrite make a file uneditable unless they are all CRLF", () => {
  assert.equal(decodeText(utf8("a\r\nb\r\n"), false).editable, true);
  assert.equal(decodeText(utf8("a\r\nb\n"), false).editable, false);
  assert.equal(decodeText(utf8("a\rb"), false).editable, false);
});

test("a CRLF file is edited with plain newlines and saved with its own endings", () => {
  const original = "a\r\nb\r\n";
  assert.equal(toEditor(original), "a\nb\n");
  assert.equal(fromEditor("a\nb\nc\n", original), "a\r\nb\r\nc\r\n");
  // Nothing typed: the same bytes go back.
  assert.equal(fromEditor(toEditor(original), original), original);
  assert.equal(fromEditor("x\ny", "x\n"), "x\ny");
});

test("bytes that are not text are told apart as the server tells them", () => {
  assert.equal(looksBinary(bytes()), false);
  assert.equal(looksBinary(utf8("plain\ttext\r\n")), false);
  assert.equal(looksBinary(bytes(0x50, 0x4b, 0x00, 0x04)), true);
  assert.equal(looksBinary(bytes(1, 2, 3, 0x61, 0x62, 0x63, 0x64, 0x65)), true);
  assert.equal(decodeText(bytes(0x50, 0x4b, 0x00, 0x04), false).binary, true);
});

test("the stale check compares bytes, and a save carries them as base64", () => {
  assert.equal(sameBytes(bytes(1, 2), bytes(1, 2)), true);
  assert.equal(sameBytes(bytes(1, 2), bytes(1, 3)), false);
  assert.equal(sameBytes(bytes(1, 2), bytes(1, 2, 3)), false);
  assert.equal(base64OfBytes(utf8("héllo")), Buffer.from("héllo", "utf8").toString("base64"));
  const big = new Uint8Array(200_000).map((_, i) => i % 251);
  assert.equal(base64OfBytes(big), Buffer.from(big).toString("base64"));
});

test("the whole size of a file read in part comes from Content-Range", () => {
  assert.equal(totalSize("bytes 0-524287/9000000", 524288), 9_000_000);
  assert.equal(totalSize(null, 12), 12);
  assert.equal(totalSize("bytes 0-11/*", 12), 12);
});

test("a language is picked by the file's extension", () => {
  assert.equal(languageOf("/a/b/Main.KT"), "kotlin");
  assert.equal(languageOf("notes.md"), "markdown");
  assert.equal(languageOf("Makefile"), "text");
  assert.equal(languageOf(".env.example"), "text");
});

test("an entry whose path is not in the folder shown is a link to somewhere else", () => {
  const entry = (name: string, path: string, broken = false) => ({ name, path, broken_link: broken || undefined });
  assert.equal(linkTarget("/srv/site", entry("a.txt", "/srv/site/a.txt")), null);
  assert.equal(linkTarget("/", entry("etc", "/etc")), null);
  assert.equal(linkTarget("/srv/site/", entry("a.txt", "/srv/site/a.txt")), null);
  assert.equal(linkTarget("/srv/site", entry("data", "/mnt/big/data")), "/mnt/big/data");
  // A link whose target is gone is listed with the target it names.
  assert.equal(linkTarget("/srv/site", entry("old", "/srv/site/old", true)), "/srv/site/old");
});

test("code previews up to 300,000 characters can be coloured", () => {
  assert.equal(canHighlightFile("x".repeat(250_000)), true);
  assert.equal(canHighlightFile("x".repeat(300_000)), true);
  assert.equal(canHighlightFile("x".repeat(300_001)), false);
});

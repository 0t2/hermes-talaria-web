import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// The tests run from web/, so these are the files a release changes (AGENTS.md, "Releasing").
const read = (path: string) => readFileSync(path, "utf8");

test("the version is the same everywhere it is written", () => {
  const version = JSON.parse(read("package.json")).version;
  assert.match(version, /^\d+\.\d+\.\d+$/);

  const lock = JSON.parse(read("package-lock.json"));
  assert.equal(lock.version, version, "package-lock.json");
  assert.equal(lock.packages[""].version, version, "package-lock.json, the root package");
});

test("the built page names the app.js beside it", () => {
  // By what is in it, so a browser fetches the new app.js after any update (build.mjs).
  const stamp = createHash("sha256").update(readFileSync("../site/app.js")).digest("hex").slice(0, 12);
  assert.ok(read("../site/index.html").includes(`app.js?v=${stamp}"`), "site/index.html: build after changing the source");
});

test("the built page lets no frame in it load an address", () => {
  // What keeps an agent-written preview from leaving for another site (build.mjs, agentFiles.ts).
  const page = read("../site/index.html");
  const policy = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(page)?.[1];
  assert.equal(policy, "frame-src 'none'");
  // A policy in the page counts only from where it stands: it must come before the script.
  assert.ok(page.indexOf("Content-Security-Policy") < page.indexOf("<script"));
});

test("the changelog has a section for the version", () => {
  const version = JSON.parse(read("package.json")).version;
  assert.ok(read("../CHANGELOG.md").includes(`## [${version}]`), `CHANGELOG.md has no "## [${version}]"`);
});

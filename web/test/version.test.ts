import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The tests run from web/, so these are the files a release changes (AGENTS.md, "Releasing").
const read = (path: string) => readFileSync(path, "utf8");

test("the version is the same everywhere it is written", () => {
  const version = JSON.parse(read("package.json")).version;
  assert.match(version, /^\d+\.\d+\.\d+$/);

  const lock = JSON.parse(read("package-lock.json"));
  assert.equal(lock.version, version, "package-lock.json");
  assert.equal(lock.packages[""].version, version, "package-lock.json, the root package");
  assert.equal(JSON.parse(read("../dashboard/manifest.json")).version, version, "dashboard/manifest.json");
  assert.equal(/^version:\s*["']?([^"'\s]+)/m.exec(read("../plugin.yaml"))?.[1], version, "plugin.yaml");
});

test("the changelog has a section for the version", () => {
  const version = JSON.parse(read("package.json")).version;
  assert.ok(read("../CHANGELOG.md").includes(`## [${version}]`), `CHANGELOG.md has no "## [${version}]"`);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bugReportUrl } from "../src/bugReport";

test("the GitHub link fills only the Talaria version in the bug report form", () => {
  const version = JSON.parse(readFileSync("package.json", "utf8")).version;
  const url = new URL(bugReportUrl(version));
  assert.equal(url.origin + url.pathname, "https://github.com/0t2/hermes-talaria-web/issues/new");
  assert.deepEqual(Object.fromEntries(url.searchParams), { template: "bug_report.yml", talaria: version });
  const form = readFileSync("../.github/ISSUE_TEMPLATE/bug_report.yml", "utf8");
  assert.match(form, /^    id: talaria$/m);
});

test("an absent or unexpected version leaves the form available without a prefill", () => {
  for (const value of ["", "1.2.3&body=test", "https://example.com"]) {
    assert.equal(bugReportUrl(value), "https://github.com/0t2/hermes-talaria-web/issues/new?template=bug_report.yml");
  }
});

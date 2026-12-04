import { test } from "node:test";
import assert from "node:assert/strict";
import { parseReport, reportPreview } from "../src/reports";

test("reads Talaria's Bot Chat delivery", () => {
  const r = parseReport('[Cronjob "Morning news" output — 2026-12-04 08:00]\n# Headlines\r\n- one\n');
  assert.deepEqual(r, { job: "Morning news", body: "# Headlines\n- one" });
});

test("keeps quotes inside the job name", () => {
  assert.equal(parseReport('[Cronjob "say "hi"" output — x]\nbody')?.job, 'say "hi"');
});

test("reads stock Hermes mirror delivery", () => {
  assert.deepEqual(parseReport("[Cron delivery: backup]\nDone."), { job: "backup", body: "Done." });
});

test("a header without body is a report with an empty body", () => {
  assert.deepEqual(parseReport("[Cron delivery: ping]"), { job: "ping", body: "" });
});

test("ordinary text is not a report", () => {
  for (const text of ["hello", '[Cronjob "x" output — y', "[Cron delivery: ]\nbody", 'see [Cronjob "a" output — b]', '[Cronjob "" output — b]\nx']) {
    assert.equal(parseReport(text), null, text);
  }
});

test("preview drops Markdown marks, fences and blank lines", () => {
  const body = "# Title\n\n**Bold** item\n- [link](https://x.y)\n```\ncode\n```\n| a | b |\n|---|---|\nlast";
  assert.equal(reportPreview(body), "Title\nBold item\nlink");
  assert.equal(reportPreview(body, 10).split("\n").includes("last"), true);
});

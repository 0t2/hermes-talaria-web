import { test } from "node:test";
import assert from "node:assert/strict";
import { errorHint, readIssues, readSurface, severityLabel } from "../src/problemText";
import { t } from "../src/strings";

test("a failed turn's classification is read from error_surface, then failure_reason or code", () => {
  assert.deepEqual(readSurface({ error_surface: { layer: "auth", code: "auth_permanent", retryable: false, provider: "openai" } }), {
    layer: "auth",
    code: "auth_permanent",
  });
  assert.deepEqual(readSurface({ error_surface: { layer: "provider", code: "rate_limit", resets_at: 1_900_000_000.5 } }), {
    layer: "provider",
    code: "rate_limit",
    resetsAt: 1_900_000_000.5,
  });
  assert.deepEqual(readSurface({ failure_reason: "billing" }), { code: "billing" });
  assert.deepEqual(readSurface({ message: "No provider", code: "provider_not_configured" }), { code: "provider_not_configured" });
  // What older servers send: nothing to classify by.
  assert.equal(readSurface({ error: "boom", status: "error" }), undefined);
  assert.equal(readSurface({ error_surface: "odd" }), undefined);
  assert.deepEqual(readSurface({ error_surface: { layer: "disk", resets_at: "soon" } }), { layer: "disk" });
});

test("each layer has its own hint", () => {
  const cases: [string, string][] = [
    ["auth", t.errHintAuth],
    ["billing", t.errHintBilling],
    ["endpoint", t.errHintEndpoint],
    ["streaming", t.errHintStreaming],
    ["gateway", t.errHintGateway],
    ["disk", t.errHintDisk],
    ["provider", t.errHintProvider],
  ];
  for (const [layer, hint] of cases) assert.equal(errorHint({ layer, code: "x" }), hint);
  assert.equal(errorHint({ layer: "runtime", code: "agent_init_failed" }), undefined);
  assert.equal(errorHint({ layer: "toString" }), undefined);
  assert.equal(errorHint(undefined), undefined);
});

test("a context overflow points at compressing, whatever its layer", () => {
  assert.equal(errorHint({ layer: "provider", code: "context_overflow" }), t.errHintContext);
  assert.equal(errorHint({ layer: "provider", code: "payload_too_large" }), t.errHintContext);
});

test("a limit that lifts later names when; one already lifted falls back to the layer", () => {
  const now = 1_800_000_000;
  const later = errorHint({ layer: "provider", code: "rate_limit", resetsAt: now + 600 }, now);
  assert.ok(later?.startsWith(t.errHintRetryAfter.split("{time}")[0]));
  assert.doesNotMatch(later!, /\{time\}/);
  assert.equal(errorHint({ layer: "provider", code: "rate_limit", resetsAt: now - 1 }, now), t.errHintProvider);
});

test("a missing provider on the error event has its own hint", () => {
  assert.equal(errorHint({ code: "provider_not_configured" }), t.errHintNoProvider);
});

test("config issues keep entries with a message and default the rest", () => {
  assert.deepEqual(
    readIssues({
      issues: [
        { severity: "error", message: "custom_providers[0] has no base_url", hint: "Add base_url" },
        { severity: "warning", message: "Unknown timezone", hint: null },
        { message: "No severity" },
        { severity: "warning", message: "" },
        "junk",
        null,
      ],
    }),
    [
      { severity: "error", message: "custom_providers[0] has no base_url", hint: "Add base_url" },
      { severity: "warning", message: "Unknown timezone", hint: "" },
      { severity: "warning", message: "No severity", hint: "" },
    ],
  );
  assert.deepEqual(readIssues({ issues: [] }), []);
  assert.deepEqual(readIssues({ detail: "No such API endpoint: /api/config/issues" }), []);
  assert.deepEqual(readIssues(null), []);
});

test("severities get words, an unknown one is shown as sent", () => {
  assert.equal(severityLabel("error"), t.configError);
  assert.equal(severityLabel("warning"), t.configWarning);
  assert.equal(severityLabel("notice"), "notice");
});

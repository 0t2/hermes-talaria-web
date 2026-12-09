import { test } from "node:test";
import assert from "node:assert/strict";
import { clockTime, dayLabel, shortDateTime } from "../src/util";

// The formatters are made once; they must give the same words as the per-call toLocale* forms.
const now = Date.now() / 1000;
const samples = [0, 1_700_000_000, 1_700_043_210, now - 86400 * 3, now - 86400 * 40, now - 86400 * 400, now + 86400 * 2];

test("clockTime matches toLocaleTimeString with hour and minute", () => {
  for (const s of samples) {
    assert.equal(clockTime(s), new Date(s * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
  }
});

test("dayLabel matches toLocaleDateString, with the year only for other years", () => {
  const thisYear = new Date().getFullYear();
  for (const s of samples.filter((s) => Math.abs(now - s) > 86400 * 2)) {
    const date = new Date(s * 1000);
    const expected = date.toLocaleDateString([], {
      year: date.getFullYear() === thisYear ? undefined : "numeric",
      month: "long",
      day: "numeric",
      weekday: "short",
    });
    assert.equal(dayLabel(s), expected);
  }
});

test("shortDateTime matches the per-call forms", () => {
  assert.equal(shortDateTime(now), new Date(now * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
  // 0 is "no time" there and gives an empty string.
  const thisYear = new Date().getFullYear();
  for (const s of samples.filter((s) => s && Math.abs(now - s) > 86400 * 2)) {
    const date = new Date(s * 1000);
    // The year is named only when it is not this one.
    const year = date.getFullYear() === thisYear ? undefined : "numeric";
    const expected = date.toLocaleString([], { year, month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    assert.equal(shortDateTime(s), expected);
    assert.equal(/\d{4}/.test(shortDateTime(s)), date.getFullYear() !== thisYear);
  }
});

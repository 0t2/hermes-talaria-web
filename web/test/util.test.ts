import { test } from "node:test";
import assert from "node:assert/strict";
import { clockTime, dayLabel, messageTime, shortDateTime } from "../src/util";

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

test("chat times follow local midnight, including New Year and leap day", () => {
  const today = new Date(2026, 0, 1, 0, 5);
  const seconds = (d: Date) => d.getTime() / 1000;
  assert.equal(messageTime(seconds(today), today), clockTime(seconds(today)));
  for (const [day, previous] of [
    [today, new Date(2025, 11, 31, 23, 58)],
    [new Date(2024, 2, 1, 23, 50), new Date(2024, 1, 29, 0, 1)],
  ]) {
    assert.equal(messageTime(seconds(previous), day), "Yesterday " + clockTime(seconds(previous)));
  }
  for (const previous of [new Date(2025, 11, 30, 10, 42), new Date(2026, 0, 2, 10, 42)]) {
    const day = new Date(2026, 0, 4);
    assert.equal(messageTime(seconds(previous), day), previous.toLocaleString([], {
      ...(previous.getFullYear() !== day.getFullYear() && {year: "numeric"}),
      month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
    }));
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

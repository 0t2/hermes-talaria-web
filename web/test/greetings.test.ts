import { test } from "node:test";
import assert from "node:assert/strict";
import { greetingPicker, greetingsFor } from "../src/greetings";
import { t } from "../src/strings";

test("greeting periods follow the local clock, including midnight", () => {
  for (const [from, to, line] of [
    [0, 5, t.welcomeNight1], [5, 9, t.welcomeDawn1], [9, 12, t.welcomeMorning1],
    [12, 18, t.welcomeAfternoon1], [18, 22, t.welcomeEvening1], [22, 24, t.welcomeNight1],
  ] as const) {
    for (let hour = from; hour < to; hour++) assert.ok(greetingsFor(hour).includes(line));
  }
});

test("the first greeting fits the hour, all eight appear before repeating and a new period resets the pool", () => {
  const next = greetingPicker();
  let last;
  for (const hour of [23, 5, 9, 12, 18]) {
    for (let round = 0; round < 3; round++) {
      const lines = Array.from({ length: 8 }, () => next(hour));
      assert.equal(new Set(lines).size, 8);
      assert.ok(greetingsFor(hour).includes(lines[0]));
      assert.notEqual(lines[0], last);
      last = lines[7];
    }
    next(hour);
  }
});

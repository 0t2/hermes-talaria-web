import { test } from "node:test";
import assert from "node:assert/strict";
import { waitingChats } from "../src/bots";

test("waiting Bot Chats are found by stored or resolved id, keyed by runtime and activity", () => {
  const bots = [
    { name: "ada", canonical_session: { id: "s1" } },
    { name: "bob", canonical_session: { id: "s2", resolved_id: "s2b" } },
    { name: "cy", canonical_session: { id: "s3" } },
    { name: "dee", canonical_session: null },
  ];
  const active = [
    { id: "r1", session_key: "s1", status: "waiting", last_active: 10 },
    { id: "r2", session_key: "s2b", status: "waiting" },
    { id: "r3", session_key: "s3", status: "working" },
  ];
  const waiting = waitingChats(bots, active);
  assert.deepEqual([...waiting], [
    ["ada", { id: "r1", key: "r1:10" }],
    ["bob", { id: "r2", key: "r2:" }],
  ]);
  // New activity in the same wait changes the key, so approval.pending is asked again.
  const later = waitingChats(bots, [{ ...active[0], last_active: 11 }]);
  assert.equal(later.get("ada")?.key, "r1:11");
});

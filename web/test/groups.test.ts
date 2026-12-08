import { test } from "node:test";
import assert from "node:assert/strict";

// groups.ts pulls in the gateway, which listens on `window` and `document` when it loads: give it
// something to call.
for (const target of [globalThis, (globalThis as { document?: object }).document] as Record<string, unknown>[]) {
  target.addEventListener ??= () => {};
  target.removeEventListener ??= () => {};
}
const { buildRoomRows, RoomConnection, sha256, storedUserEventId } = await import("../src/groups");
const { gateway } = await import("../src/useChat");
type RoomEvent = import("../src/groups").RoomEvent;
type RoomSnapshot = import("../src/groups").RoomSnapshot;
type Room = import("../src/groups").Room;

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

test("the hand-written SHA-256 matches crypto.subtle", async () => {
  // Around the 55/56/64-byte padding edges, multi-block, non-ASCII, and a real event id.
  const inputs = ["", "abc", "a".repeat(55), "a".repeat(56), "a".repeat(64), "b".repeat(1000), "héllo wörld ✓ 🎉", crypto.randomUUID()];
  for (const input of inputs) {
    const bytes = new TextEncoder().encode(input);
    const expected = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
    assert.equal(hex(sha256(bytes)), expected, JSON.stringify(input));
  }
  assert.equal(hex(sha256(new TextEncoder().encode("abc"))), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("stored user event ids are the same with or without crypto.subtle", async () => {
  const id = crypto.randomUUID();
  const withSubtle = await storedUserEventId(id);
  const saved = Object.getOwnPropertyDescriptor(globalThis, "crypto")!;
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: { getRandomValues: crypto.getRandomValues.bind(crypto) } });
  try {
    assert.equal(await storedUserEventId(id), withSubtle);
  } finally {
    Object.defineProperty(globalThis, "crypto", saved);
  }
  assert.match(withSubtle, /^user:[0-9a-f]{64}$/);
});

const said = (seq: number, text = `m${seq}`, extra: Partial<RoomEvent> = {}): RoomEvent => ({
  seq,
  event_id: `e-${seq}`,
  kind: "message.user",
  actor: { kind: "user", id: "desktop" },
  payload: { text },
  created_at: seq,
  ...extra,
});

test("a room read that fails part-way does not skip the pages it had already read", async () => {
  const room = { room_id: "r1", name: "Room", members: [], authority_epoch: 1, latest_seq: 450 };
  const asked: number[] = [];
  let failSecondPage = true;
  const real = { connect: gateway.connect, call: gateway.call };
  gateway.connect = async () => {};
  gateway.call = (async (method: string, params: { since_seq?: number }) => {
    if (method === "groups.state") return { room, context: null, driver_status: null };
    if (method !== "groups.log") throw new Error(`unexpected ${method}`);
    const since = params.since_seq ?? 0;
    asked.push(since);
    if (since === 350 && failSecondPage) throw new Error("socket dropped");
    const events = Array.from({ length: Math.min(200, 450 - since) }, (_, i) => said(since + 1 + i));
    return { events, has_more: since + events.length < 450 };
  }) as typeof gateway.call;
  try {
    const drawn: RoomSnapshot[] = [];
    const connection = new RoomConnection("r1", (state) => void drawn.push(state));
    await connection.wake();
    assert.ok(drawn.at(-1)!.stale, "the failed read is reported");
    assert.deepEqual(drawn.at(-1)!.events, []);

    failSecondPage = false;
    await connection.wake();
    const snapshot = drawn.at(-1)!;
    const seqs = snapshot.events.map((e) => e.seq);
    // The last 300 events, every one of them: the page read before the failure is read again.
    assert.equal(seqs.length, 300);
    assert.equal(seqs[0], 151);
    assert.equal(seqs.at(-1), 450);
    assert.deepEqual(asked, [150, 350, 150, 350]);
    assert.equal(snapshot.hasEarlier, true);
    assert.equal(snapshot.stale, null);
    connection.close();
  } finally {
    Object.assign(gateway, real);
  }
});

test("room rows group a run by one author, name the members and mark replies to another thread", () => {
  const room: Room = {
    room_id: "r1",
    name: "Room",
    authority_epoch: 1,
    members: [{ member_id: "m1", profile: "kai", handle: "kai" } as Room["members"][number]],
  };
  const member = (seq: number, text: string, thread?: string): RoomEvent =>
    said(seq, text, { kind: "message.member", actor: { kind: "member", id: "m1" }, payload: { text, member_id: "m1", ...(thread ? { thread_id: thread } : {}) } });
  const rows = buildRoomRows(
    [
      said(1, "first question", { payload: { text: "first question", thread_id: "t1" } }),
      said(2, "second question", { payload: { text: "second question", thread_id: "t2" } }),
      member(3, "about the second", "t2"),
      member(4, "about the first", "t1"),
      said(5, "nightly digest", { actor: { kind: "user", id: "cron-notice:nightly" } }),
      member(6, "after the notice", "t1"),
      said(7, "from a job", { actor: { kind: "user", id: "cron:nightly", display_name: "Nightly" }, payload: { text: "from a job", attachments: [{ name: "a.txt", size: 3 }, {}] } }),
    ],
    room,
    (profile) => (profile === "kai" ? "Kai" : undefined),
  );
  assert.deepEqual(rows.map((r) => r.kind), ["message", "message", "message", "message", "notice", "message", "message"]);
  const messages = rows.filter((r) => r.kind === "message");
  // Two messages of mine in a row: only the first draws the name.
  assert.deepEqual(messages.map((r) => r.head), [true, false, true, false, true, true]);
  assert.deepEqual(messages.map((r) => r.mine), [true, true, false, false, false, false]);
  assert.equal(messages[2].label, "Kai");
  assert.equal(messages[2].replyTo, undefined);
  // Back to the first thread after talk about the second: says what it answers.
  assert.equal(messages[3].replyTo, "first question");
  // A notice between two messages by one author starts the run over.
  assert.equal(rows[4].kind === "notice" && rows[4].text, "nightly digest");
  assert.equal(messages[4].head, true);
  assert.match(messages[5].label, /Nightly$/);
  assert.deepEqual(messages[5].attachments.map((a) => a.name), ["a.txt", "file"]);
});

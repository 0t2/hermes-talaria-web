import { test } from "node:test";
import assert from "node:assert/strict";
import { reportJob, hasTopicDraft, draftKey, draftsFor, editDraft, emptyDraft, matchesFilter, matchesWords } from "../src/workspace";

test("idle requires a successful live read and excludes questions and working chats", () => {
  assert.equal(matchesFilter("idle", undefined, false, false, false), false);
  assert.equal(matchesFilter("idle", "waiting", true, true, false), false);
  assert.equal(matchesFilter("idle", "running", true, false, true), false);
  assert.equal(matchesFilter("idle", undefined, true, false, false), true);
  assert.equal(matchesFilter("waiting", "waiting", true, false, false), true);
  assert.equal(matchesFilter("running", "running", true, true, true), true);
  assert.equal(matchesFilter("waiting", "approval", true, false, false), true);
  assert.equal(matchesFilter("approval", "waiting", true, true, false), false);
  assert.equal(matchesFilter("unread", "running", true, true, false), false);
  assert.equal(matchesFilter("draft", "waiting", true, false, true), true);
});

test("drafts include unsent files and stay within a bot even for identical session ids", () => {
  const a = draftKey("a", "one");
  const b = draftKey("b", "one");
  const file = { id: "1", name: "hello.txt", kind: "file" as const, file: new File([], "hello.txt"), size: 0 };
  let store = editDraft(new Map(), a, (d) => ({ ...d, draft: "hello" }));
  store = editDraft(store, b, (d) => ({ ...d, pending: [file] }));
  store = editDraft(store, draftKey("b", null), (d) => ({ ...d, draft: "new" }));
  store = editDraft(store, draftKey("b", "two"), (d) => ({ ...d, draft: " " }));
  assert.deepEqual([...draftsFor(store, "b")], ["one"]);
  const sent = editDraft(store, a, () => emptyDraft);
  assert.equal(store.get(a)?.draft, "hello");
  assert.equal(sent.has(a), false);
  assert.equal(sent.get(b)?.pending[0], file);
  assert.equal(draftsFor(sent, "a").size, 0);
});

test("command labels, aliases and artifact paths match all words in any order", () => {
  assert.ok(matchesWords(" model  bot ", "Bots", "Model"));
  assert.ok(matchesWords("報告 PDF", "/tmp/報告/Feb.pdf"));
  assert.ok(matchesWords("", "Jobs"));
  assert.equal(matchesWords("image jpg", "/tmp/image.png"), false);
});

test("a report points only to a unique job in the inbox profile", () => {
  const jobs = [{ id: "x", profile: "writer" }, { id: "x", profile: "default" }];
  assert.equal(reportJob(jobs, "x"), jobs[1]);
  assert.equal(reportJob(jobs, "x", "writer"), jobs[0]);
  assert.equal(reportJob(jobs, "x", "other"), undefined);
  assert.equal(reportJob(jobs, null), undefined);
  assert.equal(reportJob([...jobs, jobs[0]], "x", "writer"), undefined);
});

test("local messages keep their order and files across creation and same-ID agent changes", async () => {
  const { Outboxes } = await import("../src/outboxes");
  const boxes = new Outboxes();
  const start = draftKey("a", null);
  const a = draftKey("a", "1");
  const b = draftKey("b", "1");
  const first = boxes.at(start);
  const file = { id: "1", name: "hello.txt", kind: "file" as const, file: new File(["x"], "hello.txt"), size: 1 };
  first.waiting.push({ id: "1", text: "first", attachments: [file] }, { id: "2", text: "second", attachments: [] });
  boxes.select(start, a, true);
  assert.equal(boxes.at(a).held, false);
  assert.equal(boxes.at(start).waiting.length, 0);
  boxes.select(a, b, false);
  first.unsure.push({ text: "late", attachments: [file], afterRow: 7, ahead: 0, submissionId: "once" });
  assert.equal(boxes.at(b).waiting.length, 0);
  assert.deepEqual([...boxes.counts()], [[a, 3]]);
  boxes.select(b, a, false);
  assert.equal(boxes.at(a).held, true);
  assert.deepEqual(boxes.at(a).waiting.map(item => item.text), ["first", "second"]);
  assert.equal(boxes.at(a).waiting[0].attachments[0], file);
  assert.equal(boxes.at(a).unsure[0].submissionId, "once");
});

test("setup avoids mixing a new topic with unsent text or files for that bot", () => {
  const existing = editDraft(new Map(), draftKey("work", "chat"), () => ({ draft: "private", pending: [] }));
  assert.equal(hasTopicDraft(existing, "work"), false);
  const typed = editDraft(existing, draftKey(undefined, null), () => ({ draft: "notes", pending: [] }));
  assert.equal(hasTopicDraft(typed, "default"), true);
  assert.equal(hasTopicDraft(typed, "work"), false);
  const attached = editDraft(typed, draftKey("work", null), () => ({ draft: "", pending: [{ id: "1", name: "file.txt", kind: "file", file: new File([], "hello.txt"), size: 0 }] }));
  assert.equal(hasTopicDraft(attached, "work"), true);
  assert.equal(hasTopicDraft(editDraft(attached, draftKey("work", null), () => emptyDraft), "work"), false);
});

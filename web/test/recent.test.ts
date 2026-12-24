import assert from "node:assert/strict";
import { test } from "node:test";
import type { BoardData, BoardMeta, Task, TaskDetail } from "../src/ops";
import {
  askAllText, askText, buildMatters, cardState, cardSteps, countOf, FOCUS_BOARD, groupDays, isLong, isNews, isStale, KEEP_DONE, look, markOf, mergeSteps, parseSeen, questionIn, readable, readIssues, RecentReader, resultLinks, rowLinks, safeLink, titleCodes, withoutCodes, type Matter, type Seen, type Step,
} from "../src/recent";

const NOW = 1_766_570_400; // 2025-12-24 10:00 UTC
const HOUR = 3600;

const task = (id: string, status: string, more: Partial<Task> = {}): Task => ({
  id, title: `Title ${id}`, body: null, assignee: "writer", status, priority: 0, created_at: NOW - 10 * HOUR,
  link_counts: { parents: 0, children: 0 }, comment_count: 0, progress: null, ...more,
});
const doneTask = (id: string, at: number, more: Partial<Task> = {}) => task(id, "done", { completed_at: at, latest_summary: `Result ${id}`, ...more });

type Ev = [kind: string, at: number, payload?: Record<string, unknown> | null, run?: number];
const detail = (of: Task, events: Ev[] = [], more: Partial<TaskDetail> = {}): TaskDetail => ({
  task: of, comments: [], links: { parents: [], children: [] }, link_tasks: [], runs: [],
  events: events.map(([kind, created_at, payload, run_id], i) => ({ id: i + 1, kind, created_at, payload: payload ?? null, run_id: run_id ?? null })),
  ...more,
});
const run = (id: number, more: Partial<TaskDetail["runs"][number]> = {}): TaskDetail["runs"][number] => ({
  id, profile: "writer", status: "done", started_at: NOW - 9 * HOUR, ended_at: null, outcome: null, summary: null, error: null, ...more,
});

const issue = (id: string, state: string, at: number, more: Record<string, unknown> = {}) => ({
  id, code: `LAB-${id}`, title: `Issue ${id}`, url: "https://multica.example/i/1", state, at, card: null, chat: null,
  steps: [{ at, kind: state === "stuck" ? "stuck" : state === "done" ? "done" : "started", by: "Agent", text: `Step ${id}` }], ...more,
});
const page = (n: number, items: unknown[], more: Record<string, unknown> = {}) =>
  task(`t_page${n}`, "blocked", { idempotency_key: `focus:recent:${n}`, body: JSON.stringify({ talaria: "recent", v: 1, page: n, pages: 8, ...(n ? {} : { at: NOW - 600 }), items, ...more }) });

/** A server with these boards; the calls made are kept. A board or card given as an Error fails. */
function server(boards: Record<string, Task[] | Error>, details: Record<string, TaskDetail | Error> = {}) {
  const calls: string[] = [];
  let busy = 0;
  const state = { boards, details, calls, most: 0 };
  const reader = new RecentReader({
    listBoards: async () => ({ boards: Object.keys(state.boards).map((slug) => ({ slug, name: slug.toUpperCase(), archived: false }) as BoardMeta) }),
    getBoard: async (slug) => {
      const tasks = state.boards[slug];
      if (tasks instanceof Error) throw tasks;
      return { columns: [{ name: "any", tasks }], assignees: [], latest_event_id: 0 } as BoardData;
    },
    getTask: async (_, id) => {
      calls.push(id);
      state.most = Math.max(state.most, ++busy);
      await new Promise((done) => setTimeout(done, 1));
      busy--;
      const found = state.details[id];
      if (found instanceof Error) throw found;
      return found ?? detail(Object.values(state.boards).flatMap((b) => (b instanceof Error ? [] : b)).find((x) => x.id === id)!);
    },
  }, () => NOW);
  return { ...state, state, reader };
}

test("text for programs gives its reason or nothing, and Markdown marks go", () => {
  assert.equal(readable('{"kind":"needs_input","reason":"Ship it?"}'), "Ship it?");
  assert.equal(readable('{"kind":"needs_input"}'), "");
  assert.equal(readable('[{"a":1}]'), "");
  assert.equal(readable('[swarm:blackboard] {"key":1}'), "");
  assert.equal(readable("[Draft] is ready"), "[Draft] is ready");
  assert.equal(readable("## Result\n**All** checks pass, 2 ** 3"), "Result\nAll checks pass, 2 ** 3");
  assert.equal(readable("SCHEDULED_UNTIL=2026-01-01T00:00:00Z wait for the build"), "wait for the build");
  assert.equal(readable("SCHEDULED: after Friday"), "after Friday");
  assert.equal(readable("BLOCKED: No key"), "No key");
  assert.equal(readable(null), "");
  assert.equal(readable({ a: 1 }), "");
});

test("a stuck row shows the question in a longer text", () => {
  assert.equal(questionIn("驗收通過，共 12 項。是否核准發布？核准後約 5 分鐘。"), "是否核准發布？");
  assert.equal(questionIn("All 1.2 checks pass. Which colour do you want? Blue is the default."), "Which colour do you want?");
  assert.equal(questionIn("See https://a.example/?q=1 for the log."), "See https://a.example/?q=1 for the log.");
  assert.equal(questionIn("No key for the mail server"), "No key for the mail server");
});

test("only addresses a browser can open safely become links", () => {
  assert.equal(safeLink("https://multica.example/i/1")?.host, "multica.example");
  for (const bad of ["javascript:alert(1)", "http://example.com", "https://a:b@example.com", "", null, "x"]) assert.equal(safeLink(bad), null, String(bad));
});

test("a card's status decides its state; triage only after trouble", () => {
  assert.equal(cardState(task("a", "blocked"), undefined), "stuck");
  for (const status of ["running", "ready", "review", "scheduled"]) assert.equal(cardState(task("a", status), undefined), "doing", status);
  assert.equal(cardState(task("a", "done"), undefined), "done");
  for (const status of ["todo", "archived", "later"]) assert.equal(cardState(task("a", status), undefined), null, status);
  const triage = task("a", "triage");
  assert.equal(cardState(triage, undefined), null);
  assert.equal(cardState(triage, detail(triage, [["created", 1], ["block_loop_detected", 2], ["commented", 3], ["edited", 4]])), "stuck");
  assert.equal(cardState(triage, detail(triage, [["gave_up", 2]])), "stuck");
  assert.equal(cardState(triage, detail(triage, [["block_loop_detected", 2], ["status", 3, { status: "triage" }]])), null);
  assert.equal(cardState(triage, detail(triage, [["created", 1]])), null);
});

test("a card's events, runs and notes become steps; what is no step is left out", () => {
  const card = task("a", "done", { created_at: 100 });
  const steps = cardSteps(detail(card, [
    ["created", 100, { assignee: "writer" }],
    ["promoted", 101],
    ["claimed", 200, { lock: "x" }, 1],
    ["spawned", 200, { pid: 1 }, 1],
    ["heartbeat", 250, { note: "x" }, 1],
    ["blocked", 300, { reason: '{"kind":"needs_input","reason":"Which one?"}', kind: "needs_input" }, 1],
    ["commented", 400, { author: "sam" }],
    ["unblocked", 401],
    ["claimed", 500, {}, 2],
    ["crashed", 600, { pid: 2 }, 2],
    ["gave_up", 601, { error: "pid 2 exited" }],
    ["promoted_manual", 700, { reason: null }],
    ["claimed", 701, {}, 3],
    ["something_new", 800],
    ["completed", 5000, { summary: "First line" }, 3],
  ], {
    runs: [run(1, { summary: "raw" }), run(2, { error: "pid 2 exited with 1" }), run(3, { summary: "First line\nand the rest", profile: "editor" })],
    comments: [
      { id: 1, author: "sam", body: "The blue one", created_at: 400 },
      { id: 2, author: "", body: "nobody", created_at: 420 },
      { id: 3, author: "bot", body: '{"kind":"x"}', created_at: 430 },
    ],
  }));
  assert.deepEqual(steps.map(({ at, kind, by, text }) => [at, kind, by, text]), [
    [100, "opened", "", ""],
    [200, "started", "writer", ""],
    [300, "stuck", "writer", "Which one?"],
    [400, "said", "sam", "The blue one"],
    [401, "resumed", "", ""],
    [500, "started", "writer", ""],
    [601, "failed", "writer", "pid 2 exited with 1"],
    [700, "resumed", "", ""],
    [701, "started", "editor", ""],
    [5000, "done", "editor", "First line\nand the rest"],
  ]);
  assert.equal(steps[6].outcome, "gave_up");
});

test("runs stand in for events Hermes has cleared, and its own notes are no steps", () => {
  const card = task("a", "done", { created_at: 100 });
  const steps = cardSteps(detail(card, [["decomposed", 150]], {
    runs: [run(1, { ended_at: 900, outcome: "completed", summary: "Done it" }), run(2, { ended_at: 950, outcome: "reclaimed" }), run(3)],
    comments: [{ id: 1, author: "orchestrator", body: "Decomposed into t_1, t_2.", created_at: 150 }],
  }));
  assert.deepEqual(steps.map((step) => [step.at, step.kind, step.text]), [[100, "opened", ""], [900, "done", "Done it"]]);
});

test("the same thing told twice at one moment is one step", () => {
  const step = (at: number, kind: Step["kind"], text: string, by = ""): Step => ({ at, kind, by, text });
  assert.deepEqual(mergeSteps([step(10, "said", "BLOCKED: No key", "writer"), step(12, "stuck", "No key")]), [step(12, "stuck", "No key", "writer")]);
  assert.equal(mergeSteps([step(10, "said", "No key"), step(500, "stuck", "No key")]).length, 2);
  assert.equal(mergeSteps([step(10, "said", "One"), step(10, "said", "Two")]).length, 2);
  assert.equal(mergeSteps([step(10, "started", ""), step(200, "started", "")]).length, 2);
  // Within a second the order given stays: stuck, then resumed.
  assert.deepEqual(mergeSteps([step(10, "stuck", "a"), step(10, "resumed", "")]).map((s) => s.kind), ["stuck", "resumed"]);
});

test("Focus's cards are read as issues; what this app does not know is left out quietly", () => {
  const read = readIssues([
    page(0, [issue("1", "stuck", NOW - 50), issue("2", "paused", NOW), { id: "x" }, null, "text"]),
    page(1, [issue("3", "doing", NOW - 40, { steps: [{ at: NOW, kind: "danced", text: "x" }, { at: "no", kind: "said" }, { at: NOW - 40, kind: "said", by: 4, text: 5 }], chat: { profile: "", chat_id: "c1" } })]),
    page(2, [issue("4", "done", NOW)], { v: 2 }),
    task("t_other", "todo", { body: "A person's own card" }),
  ]);
  assert.deepEqual(read.issues.map((x) => x.id), ["1", "3"]);
  assert.deepEqual(read.issues[1].steps, [{ at: NOW - 40, kind: "said", by: "", text: "" }]);
  assert.deepEqual(read.issues[1].chat, { profile: "default", id: "c1" });
  assert.equal(read.at, NOW - 600);
  assert.equal(read.broken, false);
  assert.equal(readIssues([task("t", "todo", { body: '{"talaria":"recent","v":1,"items":[{' })]).broken, true);
});

test("cards alone make the page, newest first; old finished ones go, old stuck ones stay", async () => {
  const blocked = task("t_b", "blocked");
  const { reader, calls } = server({
    default: [
      blocked, doneTask("t_new", NOW - HOUR), doneTask("t_old", NOW - KEEP_DONE - 1), task("t_todo", "todo"),
    ],
    ops: [task("t_r", "running")],
  }, {
    t_b: detail(blocked, [["created", 1], ["blocked", NOW - 30 * 24 * HOUR, { reason: "Tests pass. Ship it?" }]]),
    t_r: detail(task("t_r", "running"), [["claimed", NOW - 60, {}, 1]], { runs: [run(1)] }),
  });
  const { matters, partial, issuesAt } = await reader.read();
  assert.deepEqual(matters.map((m) => [m.key, m.state, m.at, m.line.text]), [
    ["ops/t_r", "doing", NOW - 60, ""],
    ["default/t_new", "done", NOW - HOUR, "Result t_new"],
    ["default/t_b", "stuck", NOW - 30 * 24 * HOUR, "Ship it?"],
  ]);
  assert.equal(matters[0].line.kind, "started");
  assert.deepEqual(matters[0].card, { board: "ops", boardName: "OPS", id: "t_r" });
  assert.deepEqual([partial, issuesAt], [false, null]);
  // Finished rows are not read one by one.
  assert.deepEqual(calls.sort(), ["t_b", "t_r"]);
});

test("an issue joins the row of its card; without one it is its own row", async () => {
  const card = doneTask("t_a", NOW - 2 * HOUR);
  const { reader } = server({
    default: [card],
    [FOCUS_BOARD]: [page(0, [
      issue("1", "stuck", NOW - HOUR, { card: "t_a", chat: { profile: "writer", chat_id: "c9" } }),
      issue("2", "done", NOW - 3 * HOUR, { card: "t_gone" }),
      issue("3", "done", NOW - KEEP_DONE - 5),
    ])],
  });
  const { matters, issuesAt } = await reader.read();
  assert.deepEqual(matters.map((m) => [m.key, m.title, m.state, m.at]), [
    ["default/t_a", "Title t_a", "stuck", NOW - HOUR],
    ["issue/2", "Issue 2", "done", NOW - 3 * HOUR],
  ]);
  assert.equal(matters[0].line.text, "Step 1");
  assert.deepEqual(matters[0].steps.map((s) => s.kind), ["opened", "done", "stuck"]);
  assert.deepEqual(matters[0].chat, { profile: "writer", id: "c9" });
  assert.deepEqual(matters[0].issues, [{ code: "LAB-1", url: "https://multica.example/i/1" }]);
  assert.equal(matters[1].card, null);
  assert.equal(matters[1].full, true);
  assert.equal(issuesAt, NOW - 600);
});

test("linked cards are rows of their own, and an issue joins the very card it names", async () => {
  const first = doneTask("t_1", NOW - 5 * HOUR, { link_counts: { parents: 0, children: 1 }, progress: { done: 0, total: 1 } });
  const second = task("t_2", "blocked", { link_counts: { parents: 1, children: 1 } });
  const third = doneTask("t_3", NOW - 6 * HOUR, { link_counts: { parents: 1, children: 0 } });
  const { reader, calls } = server({ default: [first, second, third], [FOCUS_BOARD]: [page(0, [issue("1", "doing", NOW - 3 * HOUR, { card: "t_3" })])] }, {
    t_2: detail(second, [["blocked", NOW - HOUR, { reason: "Need a key" }]], { links: { parents: ["t_1"], children: ["t_3"] } }),
  });
  const { matters } = await reader.read();
  assert.deepEqual(matters.map((m) => [m.key, m.state, m.line.text]), [
    ["default/t_2", "stuck", "Need a key"], ["default/t_3", "doing", "Step 1"], ["default/t_1", "done", "Result t_1"],
  ]);
  // Links cost no reads: only the open card is read.
  assert.deepEqual(calls, ["t_2"]);
});

test("an unchanged card is not read again, a changed one is, and only a few at a time", async () => {
  const open = Array.from({ length: 12 }, (_, i) => task(`t_${i}`, "running"));
  const { reader, state } = server({ default: open });
  await reader.read();
  assert.equal(state.calls.length, 12);
  assert.ok(state.most <= 4, String(state.most));
  // Times that tick by themselves are no change.
  state.boards.default = open.map((t) => ({ ...t, last_heartbeat_at: NOW, age: { created_age_seconds: 5 } }) as Task);
  await reader.read();
  assert.equal(state.calls.length, 12);
  state.boards.default = [{ ...open[0], comment_count: 1 }, ...open.slice(1)];
  await reader.read();
  assert.deepEqual(state.calls.slice(12), ["t_0"]);
  assert.notEqual(markOf(open[0]), markOf({ ...open[0], status: "blocked" }));
});

test("opening a finished row reads its course once, and the row stays where it was", async () => {
  const card = doneTask("t_a", NOW - HOUR);
  const { reader, calls } = server({ default: [card] }, {
    t_a: detail(card, [["created", NOW - 9 * HOUR], ["completed", NOW - HOUR, { summary: "Result t_a" }]], { comments: [{ id: 1, author: "sam", body: "Thanks", created_at: NOW - 5 }] }),
  });
  const before = (await reader.read()).matters[0];
  assert.equal(before.full, false);
  const after = (await reader.open("default/t_a")).matters[0];
  await reader.open("default/t_a");
  assert.deepEqual(calls, ["t_a"]);
  assert.equal(after.full, true);
  assert.deepEqual([after.at, after.line], [before.at, before.line]);
  assert.deepEqual(after.steps.map((s) => s.kind), ["opened", "done", "said"]);
});

test("a board, a card or a data card that cannot be read leaves the rest in place", async () => {
  const good = doneTask("t_a", NOW - HOUR);
  const { reader, state } = server({ default: [good], ops: new Error("500"), [FOCUS_BOARD]: [page(0, [issue("1", "doing", NOW)]), task("t_p", "todo", { idempotency_key: "focus:recent:1", body: "{broken" })] });
  let snapshot = await reader.read();
  assert.deepEqual(snapshot.matters.map((m) => m.key), ["issue/1", "default/t_a"]);
  assert.equal(snapshot.partial, true);

  state.boards.ops = [task("t_r", "running")];
  state.boards[FOCUS_BOARD] = [page(0, [])];
  state.details.t_r = Object.assign(new Error("500"), { status: 500 });
  snapshot = await reader.read();
  assert.deepEqual(snapshot.matters.map((m) => [m.key, m.full]), [["default/t_a", false], ["ops/t_r", false]]);
  assert.equal(snapshot.partial, true);

  // A card deleted between the two reads is no trouble.
  state.details.t_r = Object.assign(new Error("404"), { status: 404 });
  assert.equal((await reader.read()).partial, false);
  // A board that fails later keeps what it showed.
  state.boards.default = new Error("503");
  snapshot = await reader.read();
  assert.ok(snapshot.partial && snapshot.matters.some((m) => m.key === "default/t_a"));
  // Nothing at all could be read: that is an error, not an empty page.
  await assert.rejects(server({ default: new Error("down") }).reader.read(), /down/);
});

test("days are newest first; finished matters fold in All and are listed under Done", async () => {
  const { reader } = server({
    default: [doneTask("t_1", NOW - HOUR), doneTask("t_2", NOW - 2 * HOUR), doneTask("t_3", NOW - 30 * HOUR), task("t_b", "blocked", { started_at: NOW - 3 * HOUR })],
  }, { t_b: detail(task("t_b", "blocked"), [["blocked", NOW - 3 * HOUR, { reason: "?" }]]) });
  const { matters } = await reader.read();
  const all = groupDays(matters, "all");
  assert.deepEqual(all.map((d) => [d.rows.length, d.finished.length]), [[1, 2], [0, 1]]);
  assert.deepEqual(groupDays(matters, "done").map((d) => [d.rows.length, d.finished.length]), [[2, 0], [1, 0]]);
  assert.deepEqual(groupDays(matters, "doing"), []);
  assert.deepEqual([countOf(matters, "stuck"), countOf(matters, "doing"), countOf(matters, "done")], [1, 0, 3]);
});

test("Focus's part is called old after 30 minutes, and never when there is none", () => {
  assert.equal(isStale(null, NOW), false);
  assert.equal(isStale(NOW - 1799, NOW), false);
  assert.equal(isStale(NOW - 1801, NOW), true);
  assert.equal(isLong("short"), false);
  assert.equal(isLong("a\nb\nc\nd"), true);
});

test("an issue's number is told from what only looks like one, and leaves the title", () => {
  const letters = new Set(["LAB"]);
  assert.deepEqual(titleCodes("LAB-12 SHA-256 for DNS-01, see LAB-13 and LAB-12", letters), ["LAB-12", "LAB-13"]);
  assert.deepEqual(titleCodes("XLAB-12 LAB-12-b LAB-0 lab-3", letters), []);
  assert.deepEqual(titleCodes("修好LAB-12的登入", letters), ["LAB-12"]);
  assert.equal(withoutCodes("LAB-12：New login", ["LAB-12"]), "New login");
  assert.equal(withoutCodes("[LAB-12] New login（LAB-13）", ["LAB-12", "LAB-13"]), "New login");
  assert.equal(withoutCodes("LAB-12 / LAB-13 New login", ["LAB-12", "LAB-13"]), "New login");
  assert.equal(withoutCodes("After LAB-12 is live", ["LAB-12"]), "After LAB-12 is live");
  assert.equal(withoutCodes("LAB-123 stays", ["LAB-12"]), "LAB-123 stays");
  assert.equal(withoutCodes("LAB-12", ["LAB-12"]), "LAB-12");
});

test("a card shows the numbers in its title and notes, with or without Focus", async () => {
  const card = task("t_a", "running", { title: "LAB-7 New login" });
  const note = (body: string) => [{ id: 1, author: "writer", created_at: NOW - HOUR, body }];
  const other = doneTask("t_b", NOW - HOUR, { title: "Check LAB-8 with SHA-256" });
  const alone = server({ main: [card, other] }, { t_a: detail(card, [], { comments: note("Opened. MULTICA_ISSUE=LAB-9") }) });
  const [first, second] = ["main/t_a", "main/t_b"].map(((all) => (key: string) => all.find((m) => m.key === key)!)((await alone.reader.read()).matters));
  assert.deepEqual([first.title, first.issues.map((i) => i.code)], ["New login", ["LAB-7", "LAB-9"]]);
  assert.deepEqual([second.title, second.issues], ["Check LAB-8 with SHA-256", [{ code: "LAB-8", url: "" }]]);
  // Nothing shows which letters are Multica's: no guess.
  assert.deepEqual((await server({ main: [card, other] }).reader.read()).matters.flatMap((m) => m.issues), []);
});

test("an issue without a certain card joins the one open card that is about it alone", async () => {
  const card = (id: string, title: string, status = "blocked") => task(id, status, { title, completed_at: status === "done" ? NOW - HOUR : null });
  const data = page(0, [issue("1", "stuck", NOW - HOUR), issue("2", "doing", NOW - HOUR), issue("3", "stuck", NOW - HOUR)]);
  const { reader } = server({
    main: [card("t_a", "LAB-1 login"), card("t_b", "LAB-2 one"), card("t_c", "LAB-2 two"), card("t_d", "LAB-3 old", "done")], [FOCUS_BOARD]: [data],
  });
  const { matters } = await reader.read();
  assert.deepEqual(matters.map((m) => m.key).sort(), ["issue/2", "issue/3", "main/t_a", "main/t_b", "main/t_c", "main/t_d"]);
  assert.deepEqual(matters.find((m) => m.key === "main/t_a")!.issues, [{ code: "LAB-1", url: "https://multica.example/i/1" }]);
});

test("a number without an address of its own gets one from an issue of the same workspace", async () => {
  const at = (code: string, url: string) => issue(code, "doing", NOW - HOUR, { code, url });
  const { reader } = server({
    main: [task("t_a", "running", { title: "LAB-7 login" }), task("t_b", "running", { title: "OPS-3 disk" })],
    [FOCUS_BOARD]: [page(0, [at("LAB-1", "https://multica.example/w/issues/LAB-1"), at("OPS-1", "https://multica.example/i/9f")])],
  });
  const { matters } = await reader.read();
  const of = (key: string) => matters.find((m) => m.key === key)!.issues;
  assert.deepEqual(of("main/t_a"), [{ code: "LAB-7", url: "https://multica.example/w/issues/LAB-7" }]);
  assert.deepEqual(of("main/t_b"), [{ code: "OPS-3", url: "" }]);
});

test("the message for Hermes names the work, each issue with its address, and the card", () => {
  const issues = [{ code: "LAB-1", url: "https://multica.example/w/issues/LAB-1" }, { code: "LAB-2", url: "" }];
  assert.equal(askText({ title: "New login", issues, card: { board: "main", boardName: "Main board", id: "t_1" } }, "How is it going?"),
    "How is it going?\n\nNew login\nMultica LAB-1 https://multica.example/w/issues/LAB-1 (multica issue get LAB-1)\nMultica LAB-2 (multica issue get LAB-2)\nKanban t_1 (hermes kanban --board main show t_1)\n");
  assert.equal(askText({ title: "Alone", issues: [], card: null }, "How?"), "How?\n\nAlone\n");
});

test("what moved since the last visit is news, and stays so for the whole visit", () => {
  const at = (key: string, state: "stuck" | "doing" | "done", when: number) => ({ key, state, at: when }) as Matter;
  const news = (seen: Seen | null, matters: Matter[]) => matters.filter((m) => isNews(seen, m)).map((m) => m.key);
  const first = [at("a", "doing", 10), at("b", "doing", 10), at("c", "stuck", 10)];
  const visit = look(null, { matters: first, partial: false }, 1000);
  assert.deepEqual(news(visit, first), []);
  const later = [at("a", "doing", 20), at("b", "done", 10), at("c", "stuck", 10), at("d", "doing", 5)];
  // During the same visit, and after a short way off, what the visit began with still counts.
  assert.deepEqual(news(look(visit, { matters: later, partial: false }, 1030), later), ["a", "b", "d"]);
  const next = look(parseSeen(JSON.stringify(visit)), { matters: later, partial: false }, 9000);
  assert.deepEqual(news(next, later), ["a", "b", "d"]);
  assert.deepEqual(news(look(next, { matters: later, partial: false }, 9200), later), ["a", "b", "d"]);
  assert.deepEqual(news(look(next, { matters: later, partial: false }, 9900), later), []);
  // What a broken read left out does not come back as news.
  const broken = look(next, { matters: [at("a", "doing", 20)], partial: true }, 9900);
  assert.deepEqual(news(look(broken, { matters: later, partial: false }, 19900), later), []);
  assert.equal(look(null, { matters: [], partial: true }, 1), null);
  assert.equal(parseSeen("{broken"), null);
  assert.equal(parseSeen('{"at":1}'), null);
});

test("the message that sums up lists each state, what is finished only for a day, and says what it left out", () => {
  const matter = (i: number, state: "stuck" | "doing" | "done", at = NOW - HOUR, more = {}) =>
    ({ key: `k${i}`, title: `Work ${i}`, state, at, issues: [], card: { board: "main", boardName: "Main", id: `t_${i}` }, ...more }) as unknown as Matter;
  const words = { ask: "Sum up.", more: "and {n} more", stuck: "Stuck", doing: "Doing", done: "Done" };
  const text = askAllText([
    matter(1, "stuck", NOW, { issues: [{ code: "LAB-1", url: "https://multica.example/LAB-1" }] }),
    matter(2, "done"), matter(3, "done", NOW - 30 * HOUR),
  ], words, (m) => (m.key === "k1" ? "Ship it after LAB-2?" : "x".repeat(200)), NOW);
  assert.equal(text, `Sum up.\n\nStuck (1)\n- Work 1 · LAB-1 (multica issue get LAB-1) · Ship it after LAB\u20112?\n\nDone (1)\n- Work 2 · t_2 (hermes kanban --board main show t_2) · ${"x".repeat(119)}…\n`);
  const many = askAllText(Array.from({ length: 18 }, (_, i) => matter(i, "doing")), words, () => "", NOW);
  assert.match(many, /^Sum up\.\n\nDoing \(18\)\n/);
  assert.equal(many.match(/^- Work/gm)!.length, 15);
  assert.ok(many.endsWith("\n- and 3 more\n"));
});

test("a row offers the newest page and pull request that its steps name", () => {
  const text = "Look at https://preview.example/shop. Code: https://git.example/a/b/pulls/12/files, order https://multica.example/w/issues/LAB-1";
  const steps = [{ at: NOW - 60, kind: "said", by: "A", text: "Old https://old.example/x" }, { at: NOW - 30, kind: "stuck", by: "A", text }];
  const links = (more: Record<string, unknown>) =>
    buildMatters([], new Map(), readIssues([page(0, [issue("1", "stuck", NOW - 30, { steps, ...more })])]).issues, NOW)[0].links;
  const found = links({});
  assert.deepEqual(found.map((l) => l.url), ["https://preview.example/shop", "https://git.example/a/b/pulls/12", "https://old.example/x"]);
  assert.deepEqual(rowLinks(found).map((l) => l.label), ["preview.example", "PR #12"]);
  // What Focus tells counts instead of the shortened steps, also when it is nothing.
  assert.deepEqual(links({ links: [{ at: NOW, url: "https://end.example" }, { at: 1, url: "javascript:x" }, { url: "https://no.example" }, null] }).map((l) => l.url), ["https://end.example/"]);
  assert.deepEqual(links({ links: [] }), []);
  assert.deepEqual(resultLinks([{ at: 1, url: "http://localhost:3000" }, { at: 1, url: "https://u:p@x.example" }], []), []);
});

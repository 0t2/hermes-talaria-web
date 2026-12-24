// The Recent page's logic, with no page in it (tested in test/recent.test.ts): what is stuck, under
// way or done lately, one row per matter, and the course of a matter as steps.
//
// Two sources, both read through Hermes's own board routes:
//   - the cards of every board (`GET /board`), and `GET /tasks/{id}` for the ones whose course is needed;
//   - Multica issues, which the optional Focus plugin writes as a few data cards on a board of its own
//     (`talaria-focus`). Without that board the page is made of the cards alone.
// Event kinds and payloads are Hermes's (hermes_cli/kanban_db.py, table task_events, 1.0.0).
import type { BoardData, BoardMeta, Task, TaskDetail } from "./ops";
import { dayKey } from "./util";

/** The board that only carries Focus's data. It is not listed among the boards. */
export const FOCUS_BOARD = "talaria-focus";

const DAY = 86_400;
/** Finished matters stay this long; stuck ones and those under way always show. */
export const KEEP_DONE = 7 * DAY;
/** Focus's part is called old after this long. */
export const STALE_AFTER = 30 * 60;
const AT_ONCE = 4;

export type MatterState = "stuck" | "doing" | "done";
export type StepKind = "opened" | "started" | "said" | "handed" | "stuck" | "resumed" | "failed" | "done";

export interface Step {
  at: number;
  kind: StepKind;
  by: string;
  text: string;
  /** How a failed run ended, as Hermes names it (boardText.ts puts it into words). */
  outcome?: string;
}

export interface Issue {
  id: string;
  code: string;
  title: string;
  url: string;
  state: MatterState;
  at: number;
  card: string | null;
  chat: { profile: string; id: string } | null;
  steps: Step[];
  /** The addresses its agents wrote; null when Focus does not tell. */
  links: Found[] | null;
}

export interface Matter {
  key: string;
  title: string;
  state: MatterState;
  /** The last real step, epoch seconds. */
  at: number;
  /** What it waits for, or its last step. */
  line: Step;
  /** Oldest first. */
  steps: Step[];
  /** False while the card's own course has not been read: the steps are only what the board told. */
  full: boolean;
  card: { board: string; boardName: string; id: string } | null;
  /** Its Multica issues, for the badges. The address is empty when nothing tells where the issue is. */
  issues: { code: string; url: string }[];
  links: ResultLink[];
  /** The chat it was ordered in, when Focus is certain of it. */
  chat: { profile: string; id: string } | null;
  /** The chat Hermes stored with the card. It names no profile, only who made the card. */
  session: { id: string; by: string } | null;
}

export interface Snapshot {
  matters: Matter[];
  /** When Focus last read Multica; null without its data. */
  issuesAt: number | null;
  /** Something could not be read; what could is here. */
  partial: boolean;
}

// ---- Text ----------------------------------------------------------------------------------------

/**
 * Text a person can read: marks of Markdown are dropped, and a message made for programs gives the
 * reason inside it or nothing.
 */
export function readable(value: unknown): string {
  if (typeof value !== "string") return "";
  let text = value.trim();
  if (text.startsWith("[swarm:blackboard]")) return "";
  if (/^[{[]/.test(text)) {
    try {
      const raw = JSON.parse(text) as Record<string, unknown>;
      const inner = ["reason", "question", "summary", "text", "message"].map((key) => raw[key]).find((v) => typeof v === "string" && v.trim());
      text = typeof inner === "string" ? inner.trim() : "";
      if (/^[{[]/.test(text)) return "";
    } catch {
      // "[Draft] …" or "{x} …": ordinary words.
    }
  }
  return text
    // How Hermes's own command marks a reason it also keeps as a comment (`_commented` in hermes_cli/kanban.py).
    .replace(/^(?:BLOCKED|SCHEDULED|UNBLOCK|CHANGES REQUESTED): /, "")
    .replace(/\bSCHEDULED_UNTIL=\S+\s*/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(\S(?:[^*\n]*\S)?)\*\*/g, "$1")
    .trim();
}

/** The last question in a text, for the one line of a row; the text itself when it asks nothing. */
export function questionIn(text: string): string {
  const asked = text.slice(0, 4000).match(/[^。！？\n]*？|(?:[^.!?。！？\n]|[.!?](?=\S))*\?(?=\s|$)/g);
  const last = asked?.map((part) => part.trim()).filter((part) => part.length > 3).pop();
  return last ?? text;
}

export const oneLine = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 300);

/** Whether a step's text is folded to a few lines at first. */
export const isLong = (text: string) => text.length > 160 || text.split("\n").length > 3;

/** Links in the data come from agents: only an address a browser can open safely becomes one. */
export function safeLink(url: string | null | undefined): URL | null {
  try {
    const link = new URL(url ?? "");
    if (link.username || link.password) return null;
    return link.protocol === "https:" || (link.protocol === "http:" && link.hostname === "localhost") ? link : null;
  } catch {
    return null;
  }
}

/** An address in the work that may be its result: a page to look at, or a pull request. */
export interface ResultLink {
  url: string;
  label: string;
  pull: boolean;
}

type Found = { at: number; url: string };

/** One that the text cuts off is of no use. */
const ADDRESS = /https:\/\/[^\s<>"'`()[\]{}|*\\，。；：、！？（）【】「」《》…]+(?!…)(?=[\s<>"'`()[\]{}|*\\，。；：、！？（）【】「」《》]|$)/g;

const addressesIn = (steps: readonly Step[]): Found[] =>
  steps.flatMap(({ at, text }) => (text.match(ADDRESS) ?? []).map((url) => ({ at, url: url.replace(/[.,;:!?]+$/, "") })));

/** The newest first, each once. Issues, and what lies beside them in Multica, are no results. */
export function resultLinks(found: readonly Found[], issues: readonly { url: string }[]): ResultLink[] {
  const own = new Set(issues.map((issue) => safeLink(issue.url)?.host));
  const links = new Map<string, ResultLink>();
  for (const { url } of [...found].sort((a, b) => b.at - a.at)) {
    const link = safeLink(url);
    if (!link || link.protocol !== "https:" || own.has(link.host) || /\/issues\//.test(link.pathname)) continue;
    const pull = /^.*\/(?:pulls?|merge_requests)\/(\d+)(?=\/|$)/.exec(link.pathname);
    const to = pull ? link.origin + pull[0] : link.href;
    if (!links.has(to)) links.set(to, { url: to, label: pull ? `PR #${pull[1]}` : link.host.replace(/^www\./, ""), pull: !!pull });
  }
  return [...links.values()].slice(0, 5);
}

/** What a row has room for: the newest page and the newest pull request. */
export const rowLinks = (links: readonly ResultLink[]) =>
  [links.find((link) => !link.pull), links.find((link) => link.pull)].filter((link) => !!link);

// ---- Focus's data cards --------------------------------------------------------------------------

const STATES: readonly string[] = ["stuck", "doing", "done"];
const ISSUE_STEPS: readonly string[] = ["opened", "started", "said", "handed", "stuck", "failed", "done"];
const isTime = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0 && value < 1e11;
const str = (value: unknown) => (typeof value === "string" ? value : "");

function readIssue(raw: unknown): Issue | null {
  const row = raw as Record<string, unknown> | null;
  if (!row || typeof row !== "object" || !str(row.id) || !isTime(row.at) || !STATES.includes(str(row.state))) return null;
  const chat = row.chat as Record<string, unknown> | null | undefined;
  const steps = (Array.isArray(row.steps) ? row.steps : []).flatMap((raw: unknown): Step[] => {
    const step = raw as Record<string, unknown> | null;
    if (!step || !isTime(step.at) || !ISSUE_STEPS.includes(str(step.kind))) return [];
    return [{ at: step.at, kind: step.kind as StepKind, by: str(step.by), text: readable(step.text) }];
  });
  return {
    id: str(row.id),
    code: str(row.code),
    title: str(row.title) || str(row.code),
    url: str(row.url),
    state: row.state as MatterState,
    at: row.at,
    card: str(row.card) || null,
    chat: chat && str(chat.chat_id) ? { profile: str(chat.profile) || "default", id: str(chat.chat_id) } : null,
    steps,
    links: Array.isArray(row.links) ? row.links.filter((link): link is Found => isTime(link?.at) && typeof link.url === "string") : null,
  };
}

/** Focus's cards as issues. A version or a kind this app does not know is left out without a word. */
export function readIssues(tasks: readonly Task[]): { issues: Issue[]; at: number | null; broken: boolean } {
  const issues = new Map<string, Issue>();
  let at: number | null = null;
  let broken = false;
  for (const task of tasks) {
    const body = (task.body ?? "").trim();
    const ours = /^focus:recent:\d+$/.test(task.idempotency_key ?? "");
    if (!ours && !/^\{\s*"talaria"\s*:\s*"recent"/.test(body)) continue;
    let page: Record<string, unknown>;
    try {
      page = JSON.parse(body) as Record<string, unknown>;
    } catch {
      broken = true;
      continue;
    }
    if (page?.talaria !== "recent" || page.v !== 1) continue;
    if (page.page === 0 && isTime(page.at)) at = Math.max(at ?? 0, page.at);
    for (const raw of Array.isArray(page.items) ? page.items : []) {
      const issue = readIssue(raw);
      if (issue && !((issues.get(issue.id)?.at ?? 0) > issue.at)) issues.set(issue.id, issue);
    }
  }
  return { issues: [...issues.values()], at, broken };
}

// ---- A card's state and steps --------------------------------------------------------------------

const DOING: readonly string[] = ["running", "ready", "review", "scheduled"];
const FAILED: readonly string[] = ["gave_up", "crashed", "timed_out", "spawn_failed", "stale"];
/** Events that decide where a card stands; a comment or an edit after them changes nothing. */
const DECIDING: readonly string[] = [
  "blocked", "block_loop_detected", "gave_up", "unblocked", "promoted", "promoted_manual", "specified", "decomposed",
  "scheduled", "claimed", "completed", "review_requested", "review_reopened", "changes_requested", "status",
];
/** Notes Hermes writes beside these events name cards, not progress. */
const BOOKKEEPING: readonly string[] = ["specified", "decomposed", "reconciled"];

type Event = TaskDetail["events"][number];
const inOrder = (events: readonly Event[]) => [...events].sort((a, b) => a.id - b.id);

/** Null: the card is not begun, put away, or in triage for no trouble, and makes no row. */
export function cardState(task: Task, detail: TaskDetail | undefined): MatterState | null {
  if (task.status === "blocked") return "stuck";
  if (task.status === "done") return "done";
  if (DOING.includes(task.status)) return "doing";
  if (task.status !== "triage" || !detail) return null;
  const last = inOrder(detail.events).filter((event) => DECIDING.includes(event.kind)).pop();
  return last?.kind === "block_loop_detected" || last?.kind === "gave_up" ? "stuck" : null;
}

const WEIGHT: Record<StepKind, number> = { said: 0, opened: 1, started: 1, resumed: 1, handed: 2, failed: 3, stuck: 4, done: 5 };

/** Whether two steps tell the same thing twice: a note repeated as the reason, or one end told by two events. */
function repeats(a: Step, b: Step): boolean {
  const apart = Math.abs(a.at - b.at);
  const covers = a.text.includes(b.text) || b.text.includes(a.text);
  if (a.kind === b.kind) return apart <= 5 && (covers || a.kind === "failed");
  return apart <= 120 && !!a.text && !!b.text && covers && (a.kind === "said" || b.kind === "said");
}

/** Steps oldest first, repeats at the same moment told once. */
export function mergeSteps(steps: readonly Step[]): Step[] {
  const out: Step[] = [];
  // Within one second the order given stays, but nothing comes before the opening.
  for (const step of [...steps].sort((a, b) => a.at - b.at || Number(b.kind === "opened") - Number(a.kind === "opened"))) {
    let at = out.length - 1;
    while (at >= 0 && step.at - out[at].at <= 120 && !repeats(out[at], step)) at--;
    const same = at >= 0 && step.at - out[at].at <= 120 ? out[at] : null;
    if (!same) {
      out.push(step);
      continue;
    }
    const main = WEIGHT[step.kind] >= WEIGHT[same.kind] ? step : same;
    const other = main === step ? same : step;
    const text = main.kind === other.kind && other.text.length > main.text.length ? other.text : main.text || other.text;
    out.splice(at, 1);
    out.push({ ...main, at: step.at, by: main.by || other.by, text });
  }
  return out;
}

/** What the board alone tells of a card: enough for a finished row, and until its course is read. */
export function roughSteps(task: Task): Step[] {
  const by = task.assignee ?? "";
  const text = readable(task.latest_summary) || readable(task.result);
  const steps: Step[] = [{ at: task.created_at, kind: "opened", by: "", text: "" }];
  if (task.started_at) steps.push({ at: task.started_at, kind: "started", by, text: "" });
  if (task.status === "done") steps.push({ at: task.completed_at ?? task.started_at ?? task.created_at, kind: "done", by, text });
  if (task.status === "blocked") {
    steps.push({ at: task.started_at ?? task.created_at, kind: "stuck", by, text: text || readable(task.last_failure_error) });
  }
  return steps.filter((step) => isTime(step.at));
}

export function cardSteps(detail: TaskDetail): Step[] {
  const { task } = detail;
  const events = inOrder(detail.events);
  const runs = new Map(detail.runs.map((run) => [run.id, run]));
  const told = new Set<number>();
  const steps: Step[] = [];
  const add = (event: Event, kind: StepKind, text: unknown, more: Partial<Step> = {}) => {
    const run = event.run_id ? runs.get(event.run_id) : undefined;
    steps.push({ at: event.created_at, kind, by: kind === "opened" ? "" : run?.profile ?? "", text: readable(text), ...more });
    if (event.run_id && kind !== "started") told.add(event.run_id);
  };
  if (!events.some((event) => event.kind === "created")) steps.push({ at: task.created_at, kind: "opened", by: "", text: "" });
  for (const event of events) {
    const payload = event.payload ?? {};
    const run = event.run_id ? runs.get(event.run_id) : undefined;
    const stopped = ["stuck", "failed", "done"].includes(steps[steps.length - 1]?.kind);
    switch (event.kind) {
      case "created":
        add(event, "opened", "");
        break;
      case "claimed":
        add(event, "started", "");
        break;
      case "blocked":
      case "block_loop_detected":
        add(event, "stuck", payload.reason === "initial_status" ? "" : payload.reason || run?.summary);
        break;
      case "gave_up":
      case "crashed":
      case "timed_out":
      case "spawn_failed":
      case "stale":
        add(event, "failed", payload.error || run?.error, { outcome: event.kind });
        break;
      case "review_requested":
        add(event, "handed", run?.summary || payload.summary);
        break;
      case "changes_requested":
        add(event, "handed", payload.reason || run?.summary);
        break;
      case "scheduled":
        add(event, "said", payload.reason);
        break;
      case "completed":
        add(event, "done", run?.summary || payload.summary || task.result);
        break;
      case "unblocked":
      case "review_reopened":
        add(event, "resumed", "", { by: "" });
        break;
      case "promoted":
      case "promoted_manual":
        // Hermes also promotes a card that only waited its turn; that is no step.
        if (stopped) add(event, "resumed", payload.reason, { by: "" });
        break;
      case "status":
        if (stopped && (payload.status === "ready" || payload.status === "running")) add(event, "resumed", "", { by: "" });
        break;
      // Everything else (heartbeats, edits, links, a kind added later) is not a step.
    }
  }
  // Hermes clears old events and keeps the runs: how each ended is still a step.
  for (const run of detail.runs) {
    if (told.has(run.id) || !run.ended_at) continue;
    const outcome = run.outcome ?? run.status;
    const kind: StepKind | null = outcome === "completed" ? "done" : outcome === "blocked" ? "stuck"
      : outcome === "review_requested" || outcome === "changes_requested" ? "handed" : FAILED.includes(outcome) ? "failed" : null;
    if (kind) steps.push({ at: run.ended_at, kind, by: run.profile ?? "", text: readable(run.summary || run.error), ...(kind === "failed" ? { outcome } : {}) });
  }
  if (task.status === "done" && !steps.some((step) => step.kind === "done")) steps.push(...roughSteps(task).slice(-1));
  // A worker writes its note before the event it belongs to, so notes go first within a second.
  const notes: Step[] = [];
  const noted = events.filter((event) => BOOKKEEPING.includes(event.kind)).map((event) => event.created_at);
  for (const comment of detail.comments) {
    const text = readable(comment.body);
    if (!text || !comment.author || noted.some((at) => Math.abs(at - comment.created_at) <= 1)) continue;
    notes.push({ at: comment.created_at, kind: "said", by: comment.author, text });
  }
  return mergeSteps([...notes, ...steps].filter((step) => isTime(step.at) && (step.kind !== "said" || step.text)));
}

// ---- Issue numbers -------------------------------------------------------------------------------
//
// Cards name their issue in the title ("LAB-12 New login") or in a note (`MULTICA_ISSUE=LAB-12`). Much
// else looks the same (SHA-256, DNS-01), so a title counts only with the letters of a workspace that
// Focus's data or such a note has shown.

const CODE = /(?<![A-Za-z0-9_-])[A-Z][A-Z0-9]{0,9}-[1-9]\d*(?![A-Za-z0-9_-])/g;
const MARKED = /\bMULTICA_ISSUE\s*[=:]\s*([A-Z][A-Z0-9]{0,9}-[1-9]\d*)(?![A-Za-z0-9_-])/g;
const lettersOf = (code: string) => code.slice(0, code.lastIndexOf("-"));

/** The issues that the notes on a card mark it with. */
export function markedCodes(detail: TaskDetail | undefined): string[] {
  return [...new Set((detail?.comments ?? []).flatMap((comment) => [...comment.body.matchAll(MARKED)].map((match) => match[1])))];
}

export function titleCodes(title: string, letters: ReadonlySet<string>): string[] {
  return [...new Set(title.match(CODE) ?? [])].filter((code) => letters.has(lettersOf(code)));
}

/** The title without the numbers that stand beside it as badges: one at its start, or one in brackets. */
export function withoutCodes(title: string, codes: readonly string[]): string {
  let text = title;
  for (let before = ""; before !== text;) {
    before = text;
    for (const code of codes) {
      text = text.replace(new RegExp(`\\s*(?:\\(${code}\\)|（${code}）|\\[${code}\\]|【${code}】)\\s*`), " ").trim();
      if (text.startsWith(code) && !/^[\w-]/.test(text.slice(code.length))) text = text.slice(code.length).replace(/^[\s:：·|,，、/—–-]+/, "");
    }
  }
  return text || title;
}

// ---- Matters -------------------------------------------------------------------------------------

interface Card {
  key: string;
  board: string;
  boardName: string;
  task: Task;
}

interface Part {
  state: MatterState;
  at: number;
  line: Step;
}

export const cardKey = (board: string, id: string) => `${board}/${id}`;

/** What stops a matter: its newest question or failure. Otherwise the newest step. */
function lineOf(state: MatterState, steps: readonly Step[], fallback: Step): Step {
  const last = [...steps].reverse();
  const step = (state === "stuck" ? last.find((s) => s.kind === "stuck" || s.kind === "failed") : last[0]) ?? fallback;
  return { ...step, text: oneLine(state === "stuck" ? questionIn(step.text) : step.text) };
}

function cardPart({ task }: Card, detail: TaskDetail | undefined, steps: readonly Step[]): Part | null {
  const state = cardState(task, detail);
  if (!state) return null;
  if (state === "done") {
    // From the board alone, so that opening a finished row neither moves it nor changes its line.
    const done = roughSteps(task).pop();
    return done ? { state, at: done.at, line: { ...done, text: oneLine(done.text) } } : null;
  }
  const at = steps[steps.length - 1]?.at ?? task.created_at ?? 0;
  return { state, at, line: lineOf(state, steps, { at, kind: state === "stuck" ? "stuck" : "started", by: task.assignee ?? "", text: "" }) };
}

/**
 * Every matter from what has been read, newest first: each card is one, and an issue joins the card
 * that ordered it. Links between cards say what waits for what, not what belongs together, so they
 * play no part here.
 */
export function buildMatters(cards: readonly Card[], details: ReadonlyMap<string, { mark: string; detail: TaskDetail }>, issues: readonly Issue[], now: number): Matter[] {
  const groups = new Map<string, { card: Card | null; issues: Issue[] }>(cards.map((card) => [card.key, { card, issues: [] }]));
  const byId = new Map(cards.map((card) => [card.task.id, card.key]));
  const marked = new Map(cards.map((card) => [card.key, markedCodes(details.get(card.key)?.detail)]));
  const letters = new Set([...issues.map((issue) => issue.code), ...[...marked.values()].flat()].filter(Boolean).map(lettersOf));
  const codes = new Map(cards.map((card) => [card.key, [...new Set([...titleCodes(card.task.title ?? "", letters), ...marked.get(card.key)!])]]));
  // Issues of one workspace lie side by side, so a known address tells where another number is.
  const places = new Map<string, string>();
  for (const { code, url } of issues) if (code && url.endsWith(`/${code}`)) places.set(lettersOf(code), url.slice(0, -code.length));
  const placeOf = (code: string) => (places.has(lettersOf(code)) ? places.get(lettersOf(code))! + code : "");
  // An issue whose card Focus is not certain of joins the one open card that is about it alone, so that it is not told twice.
  const about = new Map<string, string[]>();
  for (const card of cards) {
    const own = codes.get(card.key)!;
    const state = own.length === 1 ? cardState(card.task, details.get(card.key)?.detail) : null;
    if (state && state !== "done") about.set(own[0], [...(about.get(own[0]) ?? []), card.key]);
  }
  for (const issue of issues) {
    const only = issue.card ? undefined : about.get(issue.code);
    const host = groups.get((issue.card && byId.get(issue.card)) || (only?.length === 1 ? only[0] : ""));
    if (host) host.issues.push(issue);
    else groups.set(`issue/${issue.id}`, { card: null, issues: [issue] });
  }

  const matters: Matter[] = [];
  for (const [key, { card, issues }] of groups) {
    const steps: Step[] = [];
    const found: Found[] = [];
    const parts: Part[] = [];
    if (card) {
      const detail = details.get(key)?.detail;
      steps.push(...(detail ? cardSteps(detail) : roughSteps(card.task)));
      found.push(...addressesIn(steps));
      const part = cardPart(card, detail, steps);
      if (part) parts.push(part);
    }
    for (const issue of issues) {
      steps.push(...issue.steps);
      found.push(...(issue.links ?? addressesIn(issue.steps)));
      parts.push({ state: issue.state, at: issue.at, line: lineOf(issue.state, issue.steps, { at: issue.at, kind: issue.state === "stuck" ? "stuck" : issue.state === "done" ? "done" : "started", by: "", text: "" }) });
    }
    if (!parts.length) continue;
    const state = (["stuck", "doing", "done"] as const).find((state) => parts.some((part) => part.state === state))!;
    const at = Math.max(...parts.map((part) => part.at));
    if (state === "done" && at < now - KEEP_DONE) continue;
    const line = parts.filter((part) => part.state === state).reduce((a, b) => (b.at > a.at ? b : a)).line;
    const task = card?.task;
    const known = new Set(issues.map((issue) => issue.code));
    const badges = [
      ...issues.map(({ code, url }) => ({ code, url })),
      ...(codes.get(key) ?? []).filter((code) => !known.has(code)).map((code) => ({ code, url: placeOf(code) })),
    ];
    matters.push({
      key,
      title: withoutCodes(task?.title || issues[0]?.title || "", badges.map((badge) => badge.code)),
      state,
      at,
      line,
      steps: mergeSteps(steps),
      full: !card || details.get(key)?.mark === markOf(card.task),
      card: card ? { board: card.board, boardName: card.boardName, id: card.task.id } : null,
      issues: badges,
      links: resultLinks(found, badges),
      chat: issues.find((issue) => issue.chat)?.chat ?? null,
      session: task?.session_id ? { id: task.session_id, by: task.created_by ?? "" } : null,
    });
  }
  return matters.sort((a, b) => b.at - a.at || (a.key < b.key ? -1 : 1));
}

// ---- The list ------------------------------------------------------------------------------------

export type Filter = "all" | MatterState;

/**
 * The message "Ask Hermes" puts in the composer: `words`, then what the assistant needs to find the work.
 * The number of an issue stands there twice, the second time in the command that looks it up: so Focus never takes the message for an answer to it.
 */
export function askText({ title, issues, card }: Pick<Matter, "title" | "issues" | "card">, words: string): string {
  const where = issues.map(({ code, url }) => ["Multica", code, url, `(multica issue get ${code})`].filter(Boolean).join(" "));
  if (card) where.push(`Kanban ${card.id} (hermes kanban --board ${card.board} show ${card.id})`);
  return `${words}\n\n${[title, ...where].join("\n")}\n`;
}

const ASK_ROWS = 15;
const ASK_DONE = 86400;

/** A number in passing, with a hyphen that Focus does not read as an issue's. */
const mention = (text: string) => text.replace(/([A-Za-z])-(?=\d)/g, "$1\u2011");

/**
 * The message "Sum up" puts in the composer: `ask`, then what is stuck, under way and finished in the last day.
 * As in askText, every issue on a row stands there twice.
 * Together with `mention` that keeps Focus from taking the message for an answer.
 */
export function askAllText(matters: readonly Matter[], words: { ask: string; more: string } & Record<MatterState, string>, line: (matter: Matter) => string, now: number): string {
  const parts = (["stuck", "doing", "done"] as const).flatMap((state) => {
    const rows = matters.filter((matter) => matter.state === state && (state !== "done" || matter.at > now - ASK_DONE));
    if (!rows.length) return [];
    const list = rows.slice(0, ASK_ROWS).map((matter) => {
      const { issues, card } = matter;
      const where = issues.filter((issue) => issue.code).map(({ code }) => `${code} (multica issue get ${code})`);
      if (card && !where.length) where.push(`${card.id} (hermes kanban --board ${card.board} show ${card.id})`);
      const said = [...mention(line(matter))];
      return `- ${[mention(matter.title), ...where, said.length > 120 ? `${said.slice(0, 119).join("")}…` : said.join("")].filter(Boolean).join(" · ")}`;
    });
    if (rows.length > ASK_ROWS) list.push(`- ${words.more.replace("{n}", String(rows.length - ASK_ROWS))}`);
    return [`${words[state]} (${rows.length})\n${list.join("\n")}`];
  });
  return `${[words.ask, ...parts].join("\n\n")}\n`;
}

// ---- What changed since the last visit ------------------------------------------------------------

/** Away for longer than this, the next look is a new visit. */
const AWAY = 5 * 60;

type Marks = Record<string, [state: MatterState, at: number]>;

/** What the reader saw: `last` by now, `base` when the visit before this one ended. */
export interface Seen {
  at: number;
  base: Marks;
  last: Marks;
}

/** Notes that the reader looks at `matters` now. The first look of all has nothing to compare with. */
export function look(seen: Seen | null, { matters, partial }: Pick<Snapshot, "matters" | "partial">, now: number): Seen | null {
  // What could not be read this time is not gone, and must not come back as news.
  if (partial && !seen) return null;
  const last: Marks = partial ? { ...seen!.last } : {};
  for (const { key, state, at } of matters) last[key] = [state, partial ? Math.max(at, last[key]?.[1] ?? 0) : at];
  if (!seen) return { at: now, base: last, last };
  return { at: now, base: now - seen.at > AWAY ? seen.last : seen.base, last };
}

export function isNews(seen: Seen | null, { key, state, at }: Pick<Matter, "key" | "state" | "at">): boolean {
  if (!seen) return false;
  const was = seen.base[key];
  return !was || was[0] !== state || at > was[1];
}

export function parseSeen(raw: string | null): Seen | null {
  try {
    const seen = JSON.parse(raw ?? "null");
    return seen && typeof seen.at === "number" && seen.base && seen.last ? seen : null;
  } catch {
    return null;
  }
}

export interface Day {
  key: string;
  at: number;
  rows: Matter[];
  /** The day's finished matters, told as one line under the rest. */
  finished: Matter[];
}

export const countOf = (matters: readonly Matter[], state: MatterState) => matters.filter((matter) => matter.state === state).length;

/** @param fold finished matters go under one line, unless they are what was asked for */
export function groupDays(matters: readonly Matter[], filter: Filter, fold = filter === "all"): Day[] {
  const days: Day[] = [];
  for (const matter of matters) {
    if (filter !== "all" && matter.state !== filter) continue;
    const key = dayKey(matter.at);
    if (days[days.length - 1]?.key !== key) days.push({ key, at: matter.at, rows: [], finished: [] });
    const day = days[days.length - 1];
    (fold && matter.state === "done" ? day.finished : day.rows).push(matter);
  }
  return days;
}

export const isStale = (at: number | null, now: number): at is number => at !== null && now - at > STALE_AFTER;

// ---- Reading -------------------------------------------------------------------------------------

export interface RecentApi {
  listBoards: () => Promise<{ boards: BoardMeta[] }>;
  getBoard: (board: string, archived: boolean) => Promise<BoardData>;
  getTask: (board: string, id: string) => Promise<TaskDetail>;
}

/** What a card's course depends on. Times that tick by themselves (heartbeat, claim, age) are not in it. */
export function markOf(task: Task): string {
  return JSON.stringify([
    task.status, task.title, task.assignee, task.started_at, task.completed_at, task.current_run_id, task.comment_count,
    task.latest_summary, task.last_failure_error, task.consecutive_failures, task.block_kind, task.block_recurrences,
  ]);
}

/** Runs `job` over `items`, a few at a time. A job reports its own failure. */
async function each<T>(items: readonly T[], job: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, items.length) }, async () => {
    while (next < items.length) await job(items[next++]);
  }));
}

const missing = (error: unknown) => (error as { status?: unknown } | null)?.status === 404;

/** Reads the boards, and a card's course only when it is needed and has changed since the last look. */
export class RecentReader {
  private boards = new Map<string, Card[]>();
  private issues: Issue[] = [];
  private issuesAt: number | null = null;
  private partial = false;
  private details = new Map<string, { mark: string; detail: TaskDetail }>();

  constructor(private api: RecentApi, private now: () => number = () => Date.now() / 1000) {}

  private cards(): Card[] {
    return [...this.boards.values()].flat();
  }

  snapshot(): Snapshot {
    return { matters: buildMatters(this.cards(), this.details, this.issues, this.now()), issuesAt: this.issuesAt, partial: this.partial };
  }

  private async course(card: Card): Promise<void> {
    const mark = markOf(card.task);
    if (this.details.get(card.key)?.mark === mark) return;
    this.details.set(card.key, { mark, detail: await this.api.getTask(card.board, card.task.id) });
  }

  async read(): Promise<Snapshot> {
    const listed = (await this.api.listBoards()).boards.filter((board) => !board.archived);
    const boards = new Map<string, Card[]>();
    const failures: unknown[] = [];
    let focus: ReturnType<typeof readIssues> = { issues: [], at: null, broken: false };
    await each(listed, async ({ slug, name }) => {
      try {
        const tasks = (await this.api.getBoard(slug, false)).columns.flatMap((column) => column.tasks);
        if (slug === FOCUS_BOARD) focus = readIssues(tasks);
        else boards.set(slug, tasks.map((task) => ({ key: cardKey(slug, task.id), board: slug, boardName: name || slug, task: { ...task, body: null } })));
      } catch (error) {
        failures.push(error);
        // What the last look saw is better than a gap.
        if (slug === FOCUS_BOARD) focus = { issues: this.issues, at: this.issuesAt, broken: false };
        else if (this.boards.has(slug)) boards.set(slug, this.boards.get(slug)!);
      }
    });
    if (failures.length && failures.length === listed.length) throw failures[0];

    this.boards = new Map(listed.flatMap(({ slug }) => (boards.has(slug) ? [[slug, boards.get(slug)!] as const] : [])));
    this.issues = focus.issues;
    this.issuesAt = focus.at;
    let partial = failures.length > 0 || focus.broken;

    const cards = this.cards();
    const known = new Set(cards.map((card) => card.key));
    for (const key of this.details.keys()) if (!known.has(key)) this.details.delete(key);
    await each(cards.filter(({ task }) =>
      task.status === "blocked" || task.status === "triage" || DOING.includes(task.status),
    ), async (card) => {
      try {
        await this.course(card);
      } catch (error) {
        // Deleted since the board was read: the next look will not have it.
        if (!missing(error)) partial = true;
      }
    });
    this.partial = partial;
    return this.snapshot();
  }

  /** The full course of one matter, for the row that was opened. */
  async open(key: string): Promise<Snapshot> {
    const card = this.cards().find((card) => card.key === key);
    if (card) await this.course(card);
    return this.snapshot();
  }
}

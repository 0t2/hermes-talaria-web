// The Recent page of the Boards tab: what is stuck, under way or done lately, one row per matter by
// day, and beside it the course of the one opened. What it shows is worked out in recent.ts.
import { getSession } from "./api";
import { runOutcomeLabel } from "./boardText";
import { useConnected, useOnRecovery } from "./connection";
import { useDialog } from "./dialog";
import { Icon, type IconName } from "./Icon";
import { pickedProfile } from "./noticeFeed";
import { getBoard, getTask, listBoards } from "./ops";
import { sameJson, usePoll } from "./poll";
import React, { useCallback, useEffect, useId, useRef, useState } from "./react";
import {
  askAllText,
  askText,
  countOf,
  groupDays,
  isNews,
  isLong,
  isStale,
  look,
  parseSeen,
  rowLinks,
  RecentReader,
  safeLink,
  type Filter,
  type Matter,
  type MatterState,
  type ResultLink,
  type Seen,
  type Snapshot,
  type Step,
  type StepKind,
} from "./recent";
import { Skeleton } from "./Skeleton";
import { t } from "./strings";
import { clockTime, dayKey, dayLabel, errorText, messageTime, shortDateTime } from "./util";

const EVERY = 30_000;
const SEEN_KEY = "talaria:recent-seen";
const FILTERS: Filter[] = ["all", "stuck", "doing", "done"];
const STATE_ICON: Record<MatterState, IconName> = { stuck: "hand-palm", doing: "play", done: "check" };
const STEP_ICON: Record<StepKind, IconName> = {
  opened: "plus",
  started: "play",
  said: "chat-circle",
  handed: "arrow-right",
  stuck: "hand-palm",
  resumed: "arrow-clockwise",
  failed: "x",
  done: "check",
};

const stateWord = (state: Filter) => t[`recent_${state}` as const];
const stepWord = (step: Step) => (step.outcome && step.outcome !== "stale" ? runOutcomeLabel(step.outcome, t) : t[`recent_step_${step.kind}` as const]);

/** A row's second line: the words of the step, or what it was when it has none. */
function lineText({ line }: Matter): string {
  const said = line.kind === "failed" && line.text ? `${stepWord(line)} · ${line.text}` : line.text;
  return said || [stepWord(line), line.by].filter(Boolean).join(" · ");
}

/** Notes the look for the next visit, and returns what this one is compared with. */
function noteLook(next: Snapshot, before: Seen | null): Seen | null {
  let stored = before;
  try {
    stored = parseSeen(localStorage.getItem(SEEN_KEY)) ?? before;
  } catch {
    // Without storage the marks last as long as the page.
  }
  const seen = look(stored, next, Date.now() / 1000);
  try {
    if (seen) localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    // As above.
  }
  return seen;
}

export function RecentView({ changes, onOpenCard, onOpenChat, onAsk }: {
  /** Goes up after a task was changed over this page. */
  changes: number;
  onOpenCard: (board: string, id: string) => void;
  onOpenChat: (id: string, profile?: string) => void;
  /** Starts a chat with this text in the composer. */
  onAsk: (text: string) => void;
}) {
  const [reader] = useState(() => new RecentReader({ listBoards, getBoard, getTask }));
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now() / 1000);
  const [filter, setFilter] = useState<Filter>("all");
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<Matter | null>(null);
  const [seen, setSeen] = useState<Seen | null>(null);
  const [onlyNews, setOnlyNews] = useState(false);
  const connected = useConnected();

  const show = useCallback((next: Snapshot) => setSnapshot((prev) => (sameJson(prev, next) ? prev : next)), []);
  const load = useCallback(() => reader.read(), [reader]);
  const refresh = usePoll(
    load,
    (next) => {
      show(next);
      // A hidden page is not being looked at.
      if (document.visibilityState === "visible") setSeen((before) => noteLook(next, before));
      setNow(Date.now() / 1000);
      setError(null);
    },
    (e) => setError(errorText(e)),
    EVERY,
    EVERY,
  );
  useOnRecovery(() => void refresh());
  useEffect(() => {
    if (changes) void refresh();
  }, [changes]);

  const matters = snapshot?.matters ?? [];
  const news = matters.filter((matter) => isNews(seen, matter));
  const narrowed = onlyNews && news.length > 0;
  const days = groupDays(narrowed ? news : matters, filter, filter === "all" && !narrowed);
  // A matter that left the list while it is being read stays open as it was.
  const shown = open && (matters.find((matter) => matter.key === open.key) ?? open);
  const toggleDay = (key: string) =>
    setUnfolded((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const row = (matter: Matter) => <Row key={matter.key} matter={matter} news={news.includes(matter)} open={shown?.key === matter.key} onOpen={() => setOpen(matter)} />;

  return (
    <>
      <div className="tl-recent">
        <div className="tl-recent-inner">
          <div className="tl-segments tl-recent-filter" role="group" aria-label={t.filter}>
            {FILTERS.map((key) => (
              <button key={key} className={filter === key ? "tl-segment-on" : ""} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {stateWord(key)}
                {key !== "all" && snapshot ? ` ${countOf(matters, key)}` : ""}
              </button>
            ))}
          </div>
          {matters.length > 0 && (
            <div className="tl-recent-tools">
              {news.length > 0 && (
                <button className={`tl-button tl-recent-news ${narrowed ? "tl-recent-news-on" : ""}`} aria-pressed={narrowed} title={t.recent_new} onClick={() => setOnlyNews(!narrowed)}>
                  <span className="tl-recent-new" aria-hidden="true" /> {t.recent_news.replace("{n}", String(news.length))}
                </button>
              )}
              <button className="tl-button tl-recent-chat" onClick={() => onAsk(askAllText(matters, {
                ask: t.recent_sum_text, more: t.recent_sum_more, stuck: t.recent_stuck, doing: t.recent_doing, done: t.recent_done,
              }, lineText, Date.now() / 1000))}>
                <Icon name="chat-plus" /> {t.recent_sum}
              </button>
            </div>
          )}
          {snapshot && (snapshot.partial || (connected && error)) && (
            <div className="tl-note" role="status">
              {t.recent_partial}
              <button className="tl-inline-action" onClick={() => void refresh()}>{t.retry}</button>
            </div>
          )}
          {snapshot && isStale(snapshot.issuesAt, now) && (
            <div className="tl-note">{t.recent_dated.replace("{time}", messageTime(snapshot.issuesAt!, new Date(now * 1000)))}</div>
          )}
          {!snapshot && connected && error && (
            <div className="tl-note tl-error" role="alert">
              {error}
              <button className="tl-inline-action" onClick={() => void refresh()}>{t.retry}</button>
            </div>
          )}
          {!snapshot && !error && <Skeleton kind="rows" />}
          {snapshot && days.length === 0 && (
            <div className="tl-empty">
              <Icon name="clock" className="tl-empty-icon" />
              <div className="tl-empty-title">{t.recent_empty}</div>
            </div>
          )}
          {days.map((day) => (
            <section key={day.key} className="tl-recent-day" aria-label={dayLabel(day.at)}>
              <div className="tl-group">{dayLabel(day.at)}</div>
              {day.rows.map(row)}
              {day.finished.length > 0 && (
                <button className="tl-recent-fold" aria-expanded={unfolded.has(day.key)} onClick={() => toggleDay(day.key)}>
                  <Icon name="check" />
                  <span>{t.recent_finished.replace("{n}", String(day.finished.length))}{day.finished.some((matter) => news.includes(matter)) && <NewDot />}</span>
                  <Icon name={unfolded.has(day.key) ? "caret-down" : "caret-right"} className="tl-recent-caret" />
                </button>
              )}
              {unfolded.has(day.key) && day.finished.map(row)}
            </section>
          ))}
        </div>
      </div>
      {shown && (
        <MatterPanel
          key={shown.key}
          matter={shown}
          read={async () => show(await reader.open(shown.key))}
          onClose={() => setOpen(null)}
          onOpenCard={onOpenCard}
          onOpenChat={onOpenChat}
          onAsk={onAsk}
        />
      )}
    </>
  );
}

const NewDot = () => <span className="tl-recent-new" role="img" aria-label={t.recent_new} title={t.recent_new} />;

/** The whole row opens the matter, through the button's area; a badge on top of it opens its issue. */
function Row({ matter, news, open, onOpen }: { matter: Matter; news: boolean; open: boolean; onOpen: () => void }) {
  const issues = matter.issues.filter((issue) => issue.code);
  const line = useId();
  const links = rowLinks(matter.links);
  return (
    <div className={`tl-recent-row ${open ? "tl-row-selected" : ""}`} data-state={matter.state}>
      <time dateTime={new Date(matter.at * 1000).toISOString()}>{clockTime(matter.at)}</time>
      <span className="tl-recent-dot"><Icon name={STATE_ICON[matter.state]} label={stateWord(matter.state)} /></span>
      <div className="tl-recent-text">
        <button className="tl-recent-title" aria-current={open ? "true" : undefined} aria-describedby={line} onClick={onOpen}>{news && <NewDot />}{matter.title}</button>
        <div className="tl-recent-line">
          {issues.length > 0 && <Badge {...issues[0]} />}
          {issues.length > 1 && <span className="tl-recent-more">+{issues.length - 1}</span>}
          <span id={line} className="tl-recent-now">{lineText(matter)}</span>
        </div>
        {links.length > 0 && <div className="tl-recent-links">{links.map((link) => <Result key={link.url} {...link} />)}</div>}
      </div>
    </div>
  );
}

/** @param whole the address instead of only where it is */
function Result({ url, label, pull, whole }: ResultLink & { whole?: boolean }) {
  return (
    <a className="tl-recent-code tl-recent-result" href={url} target="_blank" rel="noreferrer noopener" title={url} aria-label={t.recent_link.replace("{link}", label)}>
      <Icon name="arrow-square-out" />
      <span>{whole && !pull ? url.replace(/^https:\/\/|\/$/g, "") : label}</span>
    </a>
  );
}

/** An issue's number, which opens the issue in Multica when its address is known. */
function Badge({ code, url, icon }: { code: string; url: string; icon?: boolean }) {
  const link = safeLink(url);
  if (!link) return code ? <span className="tl-recent-code">{code}</span> : null;
  return (
    <a className="tl-recent-code" href={link.href} target="_blank" rel="noreferrer noopener" title={t.recent_issue.replace("{issue}", code || link.host)}>
      {code || link.host}{icon && <Icon name="arrow-square-out" />}
    </a>
  );
}

/** The profile that holds a stored chat. The card names only who made it, so each likely one is asked. */
async function findChat(session: { id: string; by: string }): Promise<{ id: string; profile: string } | null> {
  for (const profile of new Set([session.by, pickedProfile(), "default"])) {
    if (!profile) continue;
    try {
      await getSession(session.id, profile);
      return { id: session.id, profile };
    } catch {
      // Not in this one.
    }
  }
  return null;
}

function MatterPanel({ matter, read, onClose, onOpenCard, onOpenChat, onAsk }: {
  matter: Matter;
  /** Reads the matter's whole course, which then arrives with `matter`. */
  read: () => Promise<void>;
  onClose: () => void;
  onOpenCard: (board: string, id: string) => void;
  onOpenChat: (id: string, profile?: string) => void;
  /** Starts a chat with this text in the composer. */
  onAsk: (text: string) => void;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [found, setFound] = useState<{ id: string; profile: string } | null>(null);
  const panel = useDialog(onClose, { modal: false });
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  useEffect(() => {
    if (matter.full) return setFailed(null);
    setFailed(null);
    read().catch((e) => alive.current && setFailed(errorText(e)));
  }, [matter.full, attempt]);
  const session = matter.chat ? null : matter.session;
  useEffect(() => {
    setFound(null);
    if (session) void findChat(session).then((chat) => alive.current && setFound(chat));
  }, [session?.id, session?.by]);

  const chat = matter.chat ?? found;
  const steps = [...matter.steps].reverse();
  return (
    <div ref={panel} tabIndex={-1} className="tl-drawer tl-recent-panel" role="dialog" aria-label={matter.title}>
      <div className="tl-drawer-head">
        <span className="tl-recent-state" data-state={matter.state}>
          <Icon name={STATE_ICON[matter.state]} /> {stateWord(matter.state)}
        </span>
        <button className="tl-icon-button" aria-label={t.close} title={t.close} onClick={onClose}>
          <Icon name="x" />
        </button>
      </div>
      <div className="tl-drawer-body">
        <div className="tl-task-title">{matter.title}</div>
        {matter.issues.length > 0 && (
          <div className="tl-recent-codes">
            {matter.issues.map((issue, i) => <Badge key={i} {...issue} icon />)}
          </div>
        )}
        {matter.links.length > 0 && <div className="tl-recent-codes">{matter.links.map((link) => <Result key={link.url} {...link} whole />)}</div>}
        <div className="tl-recent-actions">
          <button className="tl-button tl-recent-chat" onClick={() => onAsk(askText(matter, t.recent_ask_text))}>
            <Icon name="chat-plus" /> {t.recent_ask}
          </button>
          {chat && (
            <button className="tl-button tl-recent-chat" onClick={() => onOpenChat(chat.id, chat.profile)}>
              <Icon name="chat-circle" /> {t.recent_chat}
            </button>
          )}
        </div>
        {failed && (
          <div className="tl-note tl-error" role="alert">
            {failed}
            <button className="tl-inline-action" onClick={() => setAttempt((n) => n + 1)}>{t.retry}</button>
          </div>
        )}
        <section className="tl-timeline">
          <div className="tl-popover-label">{t.recent_timeline}</div>
          {!matter.full && !failed ? (
            <Skeleton kind="text" />
          ) : (
            <ol>
              {steps.map((step, i) => (
                <TimelineStep key={`${step.at}/${step.kind}/${steps.length - i}`} step={step} day={i === 0 || dayKey(steps[i - 1].at) !== dayKey(step.at)} />
              ))}
            </ol>
          )}
        </section>
        {matter.card && (
          <div className="tl-recent-print">
            <button className="tl-inline-action" onClick={() => onOpenCard(matter.card!.board, matter.card!.id)}>
              {matter.card.boardName} · {matter.card.id}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function TimelineStep({ step, day }: { step: Step; day: boolean }) {
  const [more, setMore] = useState(false);
  const long = isLong(step.text);
  return (
    <li data-kind={step.kind}>
      {day && <div className="tl-timeline-day">{dayLabel(step.at)}</div>}
      <div className="tl-timeline-step">
        <time dateTime={new Date(step.at * 1000).toISOString()} title={shortDateTime(step.at)}>{clockTime(step.at)}</time>
        <span className="tl-recent-dot"><Icon name={STEP_ICON[step.kind]} /></span>
        <div className="tl-timeline-text">
          <div className="tl-timeline-title">
            {stepWord(step)}
            {step.by && <span> · {step.by}</span>}
          </div>
          {step.text && <div className={`tl-timeline-words ${long && !more ? "tl-timeline-clamped" : ""}`}>{step.text}</div>}
          {long && (
            <button className="tl-inline-action" aria-expanded={more} onClick={() => setMore(!more)}>
              {more ? t.less : t.loadMore}
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

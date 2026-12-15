// The bell beside the name in every list's header, and the panel it opens: what waits for the
// user now (requests and unread notices), and what this browser saw while the tab was open.
// noticeFeed.ts gathers both; App.tsx opens what is clicked. Android: ui/notifications/.
import React, { useEffect, useRef, useState } from "./react";
import { Icon, type IconName } from "./Icon";
import { botName, type Roster } from "./bots";
import { PrivateInbox } from "./PrivateInbox";
import type { NoticeItem } from "./noticeList";
import { clearNotices, targetKey, type NoticeEntry, type NoticeKind, type NoticeWhere } from "./noticeLog";
import { pickedProfile, type Notices } from "./noticeFeed";
import { t } from "./strings";
import { relativeTime } from "./util";

/** How many rows of a list show before "more". */
const SHOWN = 5;

// The bell is drawn inside every list header (BrandMark.tsx), wherever that header is built, so it
// reads its count from here and not from props.
let bell: { requests: boolean; count: number; open: boolean; toggle: () => void } = { requests: false, count: 0, open: false, toggle: () => {} };
const bellListeners = new Set<() => void>();

/** From an effect: it redraws the bells. */
export function setBell(count: number, open: boolean, requests: boolean) {
  if (bell.count === count && bell.open === open && bell.requests === requests) return;
  bell = { ...bell, count, open, requests };
  bellListeners.forEach((listener) => listener());
}

/** What a click on the bell does. Safe while rendering: nothing is redrawn. */
export function setBellToggle(toggle: () => void) {
  bell.toggle = toggle;
}

const countLabel = (count: number) => (count > 99 ? "99+" : String(count));

export function NoticeBell() {
  const [, bump] = useState(0);
  useEffect(() => {
    const listener = () => bump((n) => n + 1);
    bellListeners.add(listener);
    return () => void bellListeners.delete(listener);
  }, []);
  const { count, open } = bell;
  const label = count > 0 ? `${t.noticesTitle}: ${count} ${t.unread}` : t.noticesTitle;
  return (
    <button
      type="button"
      className={`tl-head-icon tl-bell ${open ? "tl-bell-on" : ""}`}
      title={t.noticesTitle}
      aria-label={label}
      aria-haspopup="dialog"
      aria-expanded={open}
      // Read when clicked: the header may have been drawn before App's latest render.
      onClick={() => bell.toggle()}
    >
      <Icon name="bell" />
      {count > 0 && (
        <span className={`tl-count tl-bell-count ${bell.requests ? "tl-bell-urgent" : ""}`} aria-hidden>
          {countLabel(count)}
        </span>
      )}
    </button>
  );
}

/** Where a row leads. */
export interface NoticeTarget {
  where: NoticeWhere;
  profile: string;
  id: string;
  title: string;
}

const ICONS: Record<NoticeKind, IconName> = { ask: "hand-palm", report: "clock", reply: "chat-circle", room: "users-three" };
const kindLabel = (kind: NoticeKind) =>
  kind === "ask" ? t.noticeAsk : kind === "report" ? t.noticeReport : kind === "reply" ? t.noticeReply : t.noticeRoom;

export function NoticePanel({
  insert,
  setup,
  shelf = false,
  notices,
  roster,
  onOpen,
  onClose,
}: {
  insert?: (text: string) => void;
  setup?: (profile: string, text: string) => boolean;
  shelf?: boolean;
  notices: Notices;
  roster: Roster;
  onOpen: (target: NoticeTarget) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement | null>(null);
  const [privateOpen, setPrivateOpen] = useState(false);
  const [allUnread, setAllUnread] = useState(false);
  const [allRecent, setAllRecent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(0);
  const [filter, setFilter] = useState<NoticeKind | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  // Opened by keyboard or pointer, the panel takes focus; Escape gives it back to the bell.
  useEffect(() => {
    if (shelf) return;
    panel.current?.focus();
    notices.refresh();
    const onDown = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (panel.current?.contains(target) || target?.closest?.(".tl-bell")) return;
      close.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close.current();
      // Whichever header is on screen now.
      Array.from(document.querySelectorAll<HTMLElement>(".tl-bell")).find((b) => b.offsetParent !== null)?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shelf]);

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setFailed(0);
    try {
      await work();
    } catch (error) {
      setFailed(error instanceof Error ? Number(error.message) || 1 : 1);
    } finally {
      setBusy(false);
    }
  };

  const nameOf = (where: NoticeWhere, profile: string, title: string) => {
    if (where === "bot") {
      const bot = roster.bots?.find((b) => b.name === profile);
      return bot ? botName(bot) : title || profile;
    }
    return title || t.untitled;
  };

  const filtered = filter && notices.unread.some(item => item.kind === filter)
    ? notices.unread.filter(item => item.kind === filter) : notices.unread;
  const counts = new Map<NoticeKind, number>();
  for (const item of notices.unread) counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1);
  const beyond = notices.total - notices.unread.length;
  if (beyond > 0) counts.set("report", (counts.get("report") ?? 0) + beyond);
  const items = shelf ? notices.unread.filter((item) => item.credential || item.where === "report" ||
    item.where === "room" || item.profile !== pickedProfile()) : filtered;
  const limit = shelf ? 3 : SHOWN;
  const groups = [true, false].map((ask) => items.filter((item) => (item.kind === "ask") === ask)).filter((group) => group.length);
  const recent = allRecent ? notices.recent : notices.recent.slice(0, SHOWN);
  const marks = notices.unread.some(notices.canMark);

  const row = (key: string, kind: NoticeKind, target: NoticeTarget, detail: string | undefined, at: number | null | undefined, item: NoticeItem | null) => (
    <NoticeRow key={key} kind={kind} target={target} detail={detail} at={at} item={item}
      busy={busy} onOpen={onOpen} mark={item && notices.canMark(item) ? () => run(() => notices.markRead(item)) : undefined} />
  );

  const unreadRow = (item: NoticeItem) => {
    const title = nameOf(item.where, item.profile, item.title);
    // What asks says so even when the row has a line of its own to show.
    const detail = item.credential ? t.credentialsPending : item.kind === "ask" ? [item.where === "chat" ? item.detail : undefined, t.noticeAsk].filter(Boolean).join(" · ") : item.detail;
    return row(`${item.kind}:${targetKey(item)}`, item.kind, { where: item.where, profile: item.profile, id: item.id, title }, detail, item.at, item);
  };
  const recentRow = (entry: NoticeEntry) => {
    const title = nameOf(entry.where, entry.profile, entry.title);
    return row(`${entry.kind}:${targetKey(entry)}`, entry.kind, { where: entry.where, profile: entry.profile, id: entry.id, title }, undefined, entry.at / 1000, null);
  };
  const more = (hidden: number, all: boolean, set: (all: boolean) => void) =>
    hidden > 0 && (
      <button type="button" className="tl-link tl-notices-more" aria-expanded={all} onClick={() => set(!all)}>
        {all ? t.noticesLess : t.noticesMore.replace("{count}", String(hidden))}
      </button>
    );

  const sections = groups.map((group) => {
    const ask = group[0].kind === "ask";
    const shown = allUnread && !shelf ? group : group.slice(0, limit);
    return (
      <section key={ask ? "requests" : "unread"}>
        <div className="tl-notices-section">{ask ? t.noticesWaiting : t.noticesUnread} · {group.length}</div>
        <ul className="tl-notices-list">{shown.map(unreadRow)}</ul>
      </section>
    );
  });
  const hidden = groups.reduce((n, group) => n + Math.max(0, group.length - limit), 0);
  if (shelf) return items.length ? (
    <div className="tl-notice-shelf">
      {sections}
      {hidden > 0 && <button type="button" className="tl-link tl-notices-more" onClick={onClose}>{t.noticesMore.replace("{count}", String(hidden))}</button>}
    </div>
  ) : null;

  return (
    <div ref={panel} className="tl-notices" role="dialog" aria-label={t.noticesTitle} tabIndex={-1}>
      <div className="tl-notices-head">
        {/* Narrow screens only: there the panel is a page of its own. */}
        <button type="button" className="tl-back tl-notices-back" title={t.close} aria-label={t.close} onClick={onClose}>
          <Icon name="caret-left" />
        </button>
        <span className="tl-notices-title">{t.noticesTitle}</span>
        {!privateOpen && marks && (
          <button type="button" className="tl-link" disabled={busy} onClick={() => run(notices.markAll)}>
            {t.noticesMarkAll}
          </button>
        )}
      </div>
      <div className="tl-notices-body">
        <button type="button" className="tl-link tl-private-toggle" aria-expanded={privateOpen} onClick={() => setPrivateOpen(!privateOpen)}>
          {privateOpen ? "‹ " + t.noticesTitle : "🔒 " + t.privateInbox + " ›"}
        </button>
        {privateOpen ? <PrivateInbox close={onClose} insert={insert} setup={setup && { roster, open: setup }} /> : <>
        <div className="tl-notice-kinds">
          {[...counts].map(([kind, count]) => <button key={kind} className="tl-link" aria-pressed={filter === kind}
            onClick={() => setFilter(filter === kind ? null : kind)}>{kindLabel(kind)} {count}</button>)}
        </div>
        {failed > 0 && <div role="alert" className="tl-note tl-error">{t.markFailed} ({failed})</div>}
        {!!notices.stale.length && <button className="tl-link" onClick={notices.refresh}>{t.retry} · {notices.stale.join(", ")}</button>}
        {sections}
        {!items.length && <div className="tl-notices-empty">{t.noticesEmpty}</div>}
        {more(hidden, allUnread, setAllUnread)}
        {notices.recent.length > 0 && (
          <>
            <div className="tl-notices-section tl-notices-recent" title={t.noticesRecentHint}>
              <span>{t.noticesRecent}</span>
              <button type="button" className="tl-link" onClick={clearNotices}>
                {t.noticesClear}
              </button>
            </div>
            <div className="tl-notices-hint">{t.noticesRecentHint}</div>
            <ul className="tl-notices-list">{recent.map(recentRow)}</ul>
            {more(notices.recent.length - SHOWN, allRecent, setAllRecent)}
          </>
        )}
        </>}
      </div>
    </div>
  );
}

function NoticeRow({ kind, target, detail, at, item, busy, onOpen, mark }: {
  kind: NoticeKind;
  target: NoticeTarget;
  detail?: string;
  at?: number | null;
  item: NoticeItem | null;
  busy: boolean;
  onOpen: (target: NoticeTarget) => void;
  mark?: () => void;
}) {
  const skip = useRef(false);
  const start = useRef<{ x: number; y: number; timer: number; id: number } | null>(null);
  const [held, setHeld] = useState(false);
  useEffect(() => () => clearTimeout(start.current?.timer), []);
  const finish = (event: React.PointerEvent<HTMLButtonElement>, cancel = false) => {
    const touch = start.current;
    if (!touch || event.pointerId !== touch.id) return;
    clearTimeout(touch.timer);
    start.current = null;
    const button = event.currentTarget;
    button.style.removeProperty("transition");
    button.style.removeProperty("transform");
    const dx = touch.x - event.clientX;
    if (!cancel && !held && mark && !busy && dx >= button.clientWidth * 0.4 && dx > Math.abs(touch.y - event.clientY)) {
      skip.current = true;
      navigator.vibrate?.(10);
      mark();
    }
  };
  const handlers = {
    onPointerDown(event: React.PointerEvent<HTMLButtonElement>) {
      skip.current = false;
      if (event.pointerType === "mouse" || !event.isPrimary) return;
      setHeld(false);
      const timer = window.setTimeout(() => {
        if (mark && !busy) {
          skip.current = true;
          setHeld(true);
        }
      }, 550);
      start.current = { x: event.clientX, y: event.clientY, timer, id: event.pointerId };
    },
    onPointerMove(event: React.PointerEvent<HTMLButtonElement>) {
      const touch = start.current;
      if (!touch || touch.id !== event.pointerId) return;
      const dx = touch.x - event.clientX, dy = Math.abs(touch.y - event.clientY);
      if (Math.abs(dx) + dy < 8 && !skip.current) return;
      clearTimeout(touch.timer);
      skip.current = true;
      if (!mark || held || busy) return;
      event.currentTarget.style.transition = "none";
      event.currentTarget.style.transform = `translateX(${dx > dy ? -dx : 0}px)`;
    },
    onPointerUp: (event: React.PointerEvent<HTMLButtonElement>) => finish(event),
    onPointerCancel: (event: React.PointerEvent<HTMLButtonElement>) => finish(event, true),
    onContextMenu: (event: React.MouseEvent) => { if (mark && start.current) event.preventDefault(); },
  };
  return (
    <li className={`tl-nitem ${item ? "" : "tl-nitem-past"}`}>
      {mark && <span className="tl-nitem-swipe" aria-hidden><Icon name="check" /></span>}
      <button type="button" className="tl-nitem-open" {...handlers}
        onClick={(event) => {
          if (!skip.current || event.detail === 0) onOpen(target);
          skip.current = false;
        }}>
        <span className={`tl-nitem-icon tl-nitem-${kind}`} aria-hidden>
          <Icon name={ICONS[kind]} />
        </span>
        <span className="tl-nitem-text">
          <span className="tl-nitem-title">{target.title}</span>
          <span className="tl-nitem-detail">{detail || kindLabel(kind)}</span>
        </span>
        {item?.kind === "ask" && <span className="tl-nitem-review">{t.noticesReview} ›</span>}
        <span className="tl-nitem-time">{relativeTime(at)}</span>
      </button>
      {mark && (
        <button
          type="button"
          className={held ? "tl-nitem-mark tl-nitem-held" : "tl-head-icon tl-nitem-mark"}
          title={t.markRead}
          aria-label={`${t.markRead}: ${target.title}`}
          disabled={busy}
          onClick={() => { setHeld(false); mark(); }}
        >
          {held ? t.markRead : <Icon name="check" />}
        </button>
      )}
    </li>
  );
}

// The inbox combines live requests, unread conversations and reports with device-local history.
import { ActionMenu, rowAnchor } from "./RowMenu";
import { askConfirm } from "./question";
import React, { useEffect, useRef, useState } from "./react";
import { Icon, type IconName } from "./Icon";
import { botName, type Roster } from "./bots";
import { PrivateInbox } from "./PrivateInbox";
import type { NoticeItem } from "./noticeList";
import { clearNotices, targetKey, type NoticeEntry, type NoticeKind, type NoticeWhere } from "./noticeLog";
import type { Notices } from "./noticeFeed";
import { t } from "./strings";
import { relativeTime } from "./util";

export interface NoticeTarget {
  where: NoticeWhere;
  profile: string;
  id: string;
  title: string;
}

const ICONS: Record<NoticeKind, IconName> = { ask: "hand-palm", report: "clock", reply: "chat-circle", room: "users-three" };
const kindLabel = (kind: NoticeKind) =>
  kind === "ask" ? t.noticeAsk : kind === "report" ? t.noticeReport : kind === "reply" ? t.noticeReply : t.noticeRoom;

export type InboxTab = "overview" | "reports" | "recent";

export function inboxDay(seconds?: number | null) {
  const today = new Date();
  const day = seconds && new Date(seconds * 1000).toDateString();
  if (day === today.toDateString()) return t.today;
  today.setDate(today.getDate() - 1);
  return day === today.toDateString() ? t.yesterday : t.inbox_earlier;
}

export interface InboxControls {
  tab: InboxTab;
  switchTab: (tab: InboxTab) => void;
  onOpen: (target: NoticeTarget) => void;
  setup: (profile: string, text: string) => boolean;
  insert?: (text: string) => void;
}

export function NoticePanel({ controls, notices, roster, reportFilter, children }: {
  reportFilter: string;
  controls: InboxControls;
  notices: Notices;
  roster: Roster;
  children: React.ReactNode;
}) {
  const { tab, switchTab, onOpen, setup, insert } = controls;
  const [privateOpen, setPrivateOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");
  const owner = tab === "reports" ? reportFilter : filter;
  // Late results belong to the tab and bot that started the write.
  const scope = tab + ":" + owner;
  const [failure, setFailure] = useState<{ scope: string; items: NoticeItem[] }>();
  const failed = failure?.scope === scope ? failure.items : [];
  const write = async (items: NoticeItem[]) => {
    const remaining = await notices.markAll(items);
    setFailure(remaining.length ? { scope, items: remaining } : undefined);
  };
  const mark = async (items: NoticeItem[]) => {
    if (busy) return;
    setBusy(true);
    try { await write(items); }
    finally { setBusy(false); }
  };

  const nameOf = (where: NoticeWhere, profile: string, title: string) => {
    if (where === "bot") {
      const bot = roster.bots?.find((b) => b.name === profile);
      return bot ? botName(bot) : title || profile;
    }
    return title || t.untitled;
  };

  const items = notices.unread.filter(item => !filter || item.profile === filter);
  const requests = items.filter(item => item.kind === "ask");
  const unread = items.filter(item => item.kind === "reply" || item.kind === "report")
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  const groups = items.filter(item => item.kind === "room");
  const [menu, setMenu] = useState<ReturnType<typeof rowAnchor> | null>(null);
  const [status, setStatus] = useState<{ scope: string; text: string }>();
  const message = status?.scope === scope ? status.text : "";
  const setMessage = (text: string) => setStatus({ scope, text });
  useEffect(() => setStatus(undefined), [scope]);
  const label = owner ? t.inbox_bot_read.replace("{bot}", "@" + owner) : t.inbox_batch;
  const prepare = async () => {
    setBusy(true);
    setMessage(t.loading);
    try {
      const batch = await notices.collect(owner, tab === "reports");
      if (!batch.length) { setMessage(t.inbox_none); return; }
      setMessage("");
      if (await askConfirm(label + "\n" + t.inbox_batch_confirm.replace("{count}", String(batch.length)))) {
        setMessage(t.loading);
        await write(batch);
        setMessage("");
      }
    } catch {
      setMessage(t.markFailed);
    } finally { setBusy(false); }
  };
  const names = [...new Set([...notices.profiles, filter].filter(Boolean))];
  const sections = [[t.noticesWaiting, requests], [t.unread, unread], [t.groupChats, groups]] as const;
  const row = (key: string, kind: NoticeKind, target: NoticeTarget, detail: string | undefined, at: number | null | undefined, item: NoticeItem | null) => (
    <NoticeRow key={key} kind={kind} target={target} detail={detail} at={at} item={item}
      busy={busy} onOpen={onOpen} mark={item && notices.canMark(item) ? () => item.kind === "room" ? notices.markRead(item) : mark([item]) : undefined} />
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
  return (
    <div className="tl-notices" aria-label={t.inbox}>
      <div className="tl-notices-head">
        <strong className="tl-notices-title">{t.inbox}</strong>
        <button type="button" className="tl-link tl-private-toggle" aria-expanded={privateOpen} title={t.privateInbox}
          onClick={() => setPrivateOpen(!privateOpen)}>{privateOpen ? "‹ " + t.inbox : "🔒 " + t.inbox_private}</button>
        {!privateOpen && <button className="tl-icon-button tl-inbox-more" title={t.more} aria-label={t.more}
          aria-haspopup="menu" aria-expanded={!!menu} disabled={busy} onClick={e => setMenu(rowAnchor(e))}><Icon name="dots-three" /></button>}
        {menu && <ActionMenu anchor={menu} close={() => setMenu(null)}>
          {tab !== "recent" && <>
            <button role="menuitem" onClick={() => {
              const select = menu.trigger.closest(".tl-notices")?.querySelector("select");
              setMenu(null);
              select?.focus();
              if (select?.checkVisibility?.()) select.showPicker?.();
            }}><Icon name="caret-down" />{t.filter}</button>
            <hr />
            <button role="menuitem" className="tl-inbox-batch" onClick={() => {
              setMenu(null); menu.trigger.focus(); void prepare();
            }}><Icon name="checks" />{label}</button>
          </>}
          {tab === "recent" && <button role="menuitem" onClick={async () => {
            setMenu(null); menu.trigger.focus();
            if (notices.recent.length && await askConfirm(t.inbox_clear_confirm)) clearNotices();
          }}><Icon name="trash" />{t.noticesClear}</button>}
        </ActionMenu>}
      </div>
      {privateOpen ? <div className="tl-notices-body"><PrivateInbox close={() => setPrivateOpen(false)}
        insert={insert} setup={{ roster, open: setup }} /></div> : <>
        <div className="tl-inbox-tabs">
          {(["overview", "reports", "recent"] as const).map(id =>
            <button key={id} aria-pressed={tab === id} onClick={() => switchTab(id)}>{id === "overview" ? t.inbox_overview : id === "reports" ? t.inbox_reports : t.feed_recent}</button>)}
        </div>
        {message && <div role="status" className="tl-note">{message}</div>}
        {!!failed.length && <button className="tl-link" disabled={busy} onClick={() => mark(failed)}>{t.markFailed} ({failed.length}) · {t.retry}</button>}
        {tab === "reports" ? children : tab === "overview" ? <>
          <div className="tl-section-bar">
            <select className="tl-field" aria-label={t.switchBot} value={filter} onChange={e => setFilter(e.currentTarget.value)}>
              <option value="">{t.allBots}</option>
              {names.map(name => <option key={name} value={name}>@{name}</option>)}
            </select>
          </div>
          <div className="tl-notices-body">
            {!!notices.stale.length && <button className="tl-link" onClick={notices.refresh}>{t.retry} · {notices.stale.join(", ")}</button>}
            {!items.length && <div className="tl-notices-empty">{t.noticesEmpty}</div>}
            {sections.map(([heading, rows]) => rows.length > 0 && <section key={heading}>
              <div className="tl-notices-section">{heading} · {rows.length}</div>
              <ul className="tl-notices-list">{rows.map(unreadRow)}</ul>
            </section>)}
          </div>
        </> : <div className="tl-notices-body">
          <div className="tl-notices-section">
            <span>{t.inbox_retention}</span>
          </div>
          {!notices.recent.length && <div className="tl-notices-empty">{t.noticesEmpty}</div>}
          {[t.today, t.yesterday, t.inbox_earlier].map(day => {
            const rows = notices.recent.filter(row => inboxDay(row.at / 1000) === day);
            return rows.length > 0 && <section key={day}><div className="tl-notices-section">{day}</div>
              <ul className="tl-notices-list">{rows.map(recentRow)}</ul></section>;
          })}
        </div>}
      </>}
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
          <span className="tl-nitem-detail">
            {target.profile && target.where !== "room" && <><bdi>@{target.profile}</bdi> · </>}{detail || kindLabel(kind)}
          </span>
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
